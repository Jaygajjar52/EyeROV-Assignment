import { act, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { login as loginRequest } from '../api/auth';
import * as equipmentApi from '../api/equipment';
import { ApiError } from '../api/problem';
import { AUTH_STORAGE_KEY, AUTH_UNAUTHORIZED_EVENT, loadSession } from '../auth/storage';
import { makeEquipment, makePage, TYPES } from '../test/fixtures';
import { createSession, renderApp } from '../test/renderApp';

vi.mock('../api/auth', () => ({ login: vi.fn() }));
vi.mock('../api/equipment', () => ({
  listEquipmentTypes: vi.fn(),
  listEquipment: vi.fn(),
  getEquipment: vi.fn(),
  createEquipment: vi.fn(),
  updateEquipment: vi.fn(),
  deleteEquipment: vi.fn(),
  listEquipmentHistory: vi.fn(),
}));

const loginMock = vi.mocked(loginRequest);
const equipmentMock = vi.mocked(equipmentApi);

describe('LoginPage', () => {
  beforeEach(() => {
    equipmentMock.listEquipmentTypes.mockResolvedValue(TYPES);
    equipmentMock.listEquipment.mockResolvedValue(makePage([makeEquipment()]));
  });

  it('validates required fields before calling the API', async () => {
    const { user } = renderApp({ initialEntries: ['/login'], session: null });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Username is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('toggles password visibility', async () => {
    const { user } = renderApp({ initialEntries: ['/login'], session: null });
    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('shows the server error for invalid credentials and keeps the form usable', async () => {
    loginMock.mockRejectedValue(
      new ApiError({
        status: 401,
        type: 'urn:eyerov:problem:unauthorized',
        title: 'Unauthorized',
        detail: 'Invalid username or password.',
      }),
    );
    const { user } = renderApp({ initialEntries: ['/login'], session: null });

    await user.type(screen.getByLabelText('Username'), 'admin');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password.');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });

  it('maps backend validation violations onto the matching fields', async () => {
    loginMock.mockRejectedValue(
      new ApiError({
        status: 400,
        type: 'urn:eyerov:problem:validation',
        title: 'Bad Request',
        detail: 'Request validation failed.',
        errors: [{ field: 'username', message: 'Username must not be blank.' }],
      }),
    );
    const { user } = renderApp({ initialEntries: ['/login'], session: null });

    await user.type(screen.getByLabelText('Username'), 'admin');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Username must not be blank.')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true');
  });

  it('signs in, saves the session, and returns to the protected page that was requested', async () => {
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    loginMock.mockResolvedValue({
      token: 'fresh-jwt',
      tokenType: 'Bearer',
      expiresAt,
      user: { id: 1, username: 'admin' },
    });
    const { user } = renderApp({
      initialEntries: ['/equipment?status=IN_USE'],
      session: null,
    });

    // ProtectedRoute redirects unauthenticated visitors to /login first.
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Username'), ' admin ');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Equipment', level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Falcon ROV' })).toBeInTheDocument();
    expect(loginMock).toHaveBeenCalledWith({ username: 'admin', password: 'secret' });
    expect(loadSession()).toEqual({
      token: 'fresh-jwt',
      tokenType: 'Bearer',
      expiresAt,
      user: { id: 1, username: 'admin' },
    });
    expect(equipmentMock.listEquipment).toHaveBeenCalledWith(
      expect.objectContaining({ page: 0, status: 'IN_USE' }),
      expect.anything(),
    );
  });

  it('redirects an already authenticated visitor away from /login', async () => {
    renderApp({ initialEntries: ['/login'], session: createSession() });

    expect(await screen.findByRole('heading', { name: 'Equipment', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('shows the expired-session notice when an active session is cleared as unauthorized', async () => {
    renderApp({ initialEntries: ['/equipment'], session: createSession() });
    expect(await screen.findByRole('link', { name: 'Falcon ROV' })).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(
      screen.getByText('Your session has expired. Sign in again to continue.'),
    ).toBeInTheDocument();
    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });
});
