import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_STORAGE_KEY,
  AUTH_UNAUTHORIZED_EVENT,
  saveSession,
} from '../auth/storage';
import { login } from './auth';
import { apiRequest } from './client';
import { ApiError } from './problem';

function mockResponse(status: number, body?: unknown): Response {
  let text = '';
  if (body !== undefined) {
    text = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => text,
  } as Response;
}

function storeSession(): void {
  saveSession({
    token: 'secret-token',
    tokenType: 'Bearer',
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    user: { id: 1, username: 'admin' },
  });
}

describe('apiRequest', () => {
  beforeEach(() => {
    storeSession();
  });

  it('attaches the bearer token and Accept header for authenticated requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest<{ ok: boolean }>('/api/equipment')).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/equipment');
    expect(init.method).toBe('GET');
    expect(init.headers).toMatchObject({
      Accept: 'application/json',
      Authorization: 'Bearer secret-token',
    });
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it('serializes JSON bodies and sets Content-Type for writes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(201, { id: 9 }));
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/api/equipment', { method: 'POST', body: { name: 'Falcon', typeId: 4 } });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ name: 'Falcon', typeId: 4 }));
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer secret-token',
    });
  });

  it('does not send a bearer token when auth is disabled', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(200, { token: 'new-token' }));
    vi.stubGlobal('fetch', fetchMock);

    await login({ username: 'admin', password: 'correct-horse' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/auth/login');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ username: 'admin', password: 'correct-horse' }));
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('parses ProblemDetail payloads and validation errors into ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockResponse(400, {
          type: 'urn:eyerov:problem:validation',
          title: 'Bad Request',
          status: 400,
          detail: 'Request validation failed.',
          instance: '/api/equipment',
          errors: [{ field: 'name', message: 'Name is required.' }],
        }),
      ),
    );

    await expect(
      apiRequest('/api/equipment', { method: 'POST', body: {} }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      type: 'urn:eyerov:problem:validation',
      title: 'Bad Request',
      detail: 'Request validation failed.',
      errors: [{ field: 'name', message: 'Name is required.' }],
    });
  });

  it('falls back to a generic ApiError when an error response is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse(502, '<html>Bad gateway</html>')));

    await expect(apiRequest('/api/equipment')).rejects.toMatchObject({
      status: 502,
      type: 'about:blank',
      detail: 'The request failed (HTTP 502).',
    });
  });

  it('returns undefined for 204 No Content responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(204));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/api/equipment/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('throws an unexpected-response error when a successful response has no JSON body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse(200, 'not-json')));

    await expect(apiRequest('/api/equipment')).rejects.toMatchObject({
      status: 200,
      title: 'Unexpected response',
    });
  });

  it('wraps network failures in a network ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(apiRequest('/api/equipment')).rejects.toMatchObject({
      status: 0,
      type: 'urn:eyerov:problem:network',
      detail: 'Unable to reach the server. Check your connection and try again.',
    });
  });

  it('rethrows abort errors unchanged', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError')),
    );

    try {
      await apiRequest('/api/equipment', { signal: new AbortController().signal });
      expect.unreachable('expected apiRequest to reject');
    } catch (error) {
      expect(error).not.toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ name: 'AbortError' });
    }
  });

  it('clears the session and emits an event on 401 for authenticated requests', async () => {
    const listener = vi.fn();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockResponse(401, {
          type: 'urn:eyerov:problem:unauthorized',
          title: 'Unauthorized',
          status: 401,
          detail: 'Authentication is required or the access token is invalid or expired.',
        }),
      ),
    );

    await expect(apiRequest('/api/equipment')).rejects.toMatchObject({ status: 401 });

    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
  });

  it('does not clear an existing session or emit an event for a failed login', async () => {
    const listener = vi.fn();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockResponse(401, {
          type: 'urn:eyerov:problem:unauthorized',
          title: 'Unauthorized',
          status: 401,
          detail: 'Invalid username or password.',
        }),
      ),
    );

    await expect(login({ username: 'admin', password: 'wrong-password' })).rejects.toMatchObject({
      status: 401,
      detail: 'Invalid username or password.',
    });

    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).not.toBeNull();
    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
  });
});
