import { describe, expect, it } from 'vitest';
import {
  AUTH_STORAGE_KEY,
  clearSession,
  getAccessToken,
  isSessionExpired,
  loadSession,
  saveSession,
  sessionFromLogin,
  type AuthSession,
} from './storage';

function futureIso(ms = 600_000): string {
  return new Date(Date.now() + ms).toISOString();
}

function makeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    token: 'jwt-token',
    tokenType: 'Bearer',
    expiresAt: futureIso(),
    user: { id: 1, username: 'admin' },
    ...overrides,
  };
}

describe('auth session storage', () => {
  it('saves, loads, and clears a valid session', () => {
    const session = makeSession();
    saveSession(session);

    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBe(JSON.stringify(session));
    expect(loadSession()).toEqual(session);
    expect(getAccessToken()).toBe('jwt-token');

    clearSession();
    expect(loadSession()).toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it('returns null when there is no stored session', () => {
    expect(loadSession()).toBeNull();
  });

  it('clears malformed JSON instead of throwing', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, '{not-json');
    expect(loadSession()).toBeNull();
    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });

  it('rejects payloads with missing or invalid fields', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: 'abc' }));
    expect(loadSession()).toBeNull();

    sessionStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ ...makeSession(), expiresAt: 'not-a-date' }),
    );
    expect(loadSession()).toBeNull();

    sessionStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ ...makeSession(), user: { id: '1', username: 'admin' } }),
    );
    expect(loadSession()).toBeNull();

    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify([makeSession()]));
    expect(loadSession()).toBeNull();
  });

  it('defaults a missing tokenType to Bearer and drops extra user fields', () => {
    const stored = {
      token: 'jwt-token',
      expiresAt: futureIso(),
      user: { id: 5, username: 'operator', role: 'ADMIN' },
    };
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(stored));

    expect(loadSession()).toEqual({
      token: 'jwt-token',
      tokenType: 'Bearer',
      expiresAt: stored.expiresAt,
      user: { id: 5, username: 'operator' },
    });
  });

  it('clears and rejects an expired session', () => {
    const expired = makeSession({ expiresAt: new Date(Date.now() - 1_000).toISOString() });
    saveSession(expired);

    expect(loadSession()).toBeNull();
    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });

  it('evaluates expiry against an injected clock', () => {
    const session = makeSession({ expiresAt: '2026-12-23T12:00:00.000Z' });
    expect(isSessionExpired(session, Date.parse('2026-12-23T11:59:59.000Z'))).toBe(false);
    expect(isSessionExpired(session, Date.parse('2026-12-23T12:00:00.000Z'))).toBe(true);
    expect(isSessionExpired(session, Date.parse('2026-12-23T12:00:01.000Z'))).toBe(true);
  });

  it('builds a session from a login response and rejects incomplete responses', () => {
    const response = {
      token: 'jwt-token',
      tokenType: 'Bearer',
      expiresAt: futureIso(),
      user: { id: 1, username: 'admin' },
    };
    expect(sessionFromLogin(response)).toEqual(response);

    expect(() =>
      sessionFromLogin({
        token: '',
        tokenType: 'Bearer',
        expiresAt: futureIso(),
        user: { id: 1, username: 'admin' },
      }),
    ).toThrow(/missing session details/i);
  });
});
