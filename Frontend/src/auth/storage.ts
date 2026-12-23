import type { LoginResponse, UserSummary } from '../api/types';

export const AUTH_STORAGE_KEY = 'eyerov.auth.session';
export const AUTH_UNAUTHORIZED_EVENT = 'eyerov:auth-unauthorized';

export interface AuthSession {
  token: string;
  tokenType: string;
  expiresAt: string;
  user: UserSummary;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSession(raw: unknown): AuthSession | null {
  if (!isRecord(raw)) {
    return null;
  }
  const { token, tokenType, expiresAt, user } = raw;
  if (typeof token !== 'string' || token.length === 0) {
    return null;
  }
  if (typeof expiresAt !== 'string' || Number.isNaN(Date.parse(expiresAt))) {
    return null;
  }
  if (
    !isRecord(user) ||
    typeof user.id !== 'number' ||
    !Number.isFinite(user.id) ||
    typeof user.username !== 'string' ||
    user.username.length === 0
  ) {
    return null;
  }
  return {
    token,
    tokenType: typeof tokenType === 'string' && tokenType.length > 0 ? tokenType : 'Bearer',
    expiresAt,
    user: { id: user.id, username: user.username },
  };
}

export function isSessionExpired(session: AuthSession, now: number = Date.now()): boolean {
  const expiresAt = Date.parse(session.expiresAt);
  return Number.isNaN(expiresAt) || expiresAt <= now;
}

export function sessionFromLogin(response: LoginResponse): AuthSession {
  const session = parseSession(response);
  if (!session) {
    throw new Error('The login response was missing session details.');
  }
  return session;
}

export function saveSession(session: AuthSession): void {
  try {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage can be unavailable (private mode or quota); the in-memory session still works.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore storage failures while signing out.
  }
}

export function loadSession(now: number = Date.now()): AuthSession | null {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    clearSession();
    return null;
  }
  const session = parseSession(parsed);
  if (!session || isSessionExpired(session, now)) {
    clearSession();
    return null;
  }
  return session;
}

export function getAccessToken(): string | null {
  return loadSession()?.token ?? null;
}
