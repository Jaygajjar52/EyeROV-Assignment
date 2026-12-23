import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { login as requestLogin } from '../api/auth';
import { AuthContext, type AuthContextValue, type LogoutReason } from './AuthContext';
import {
  AUTH_UNAUTHORIZED_EVENT,
  clearSession,
  loadSession,
  saveSession,
  sessionFromLogin,
  type AuthSession,
} from './storage';

const MAX_TIMEOUT_MS = 2_147_483_647;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => loadSession());
  const [lastLogoutReason, setLastLogoutReason] = useState<LogoutReason>(null);

  const logout = useCallback(() => {
    clearSession();
    setSession(null);
    setLastLogoutReason('manual');
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const response = await requestLogin({ username, password });
    const nextSession = sessionFromLogin(response);
    saveSession(nextSession);
    setSession(nextSession);
    setLastLogoutReason(null);
    return response;
  }, []);

  // Clear the session automatically when the access token expires.
  useEffect(() => {
    if (!session) {
      return undefined;
    }
    let timerId = 0;
    const checkExpiry = () => {
      const remaining = Date.parse(session.expiresAt) - Date.now();
      if (Number.isNaN(remaining) || remaining <= 0) {
        clearSession();
        setSession(null);
        setLastLogoutReason('expired');
        return;
      }
      timerId = window.setTimeout(checkExpiry, Math.min(remaining, MAX_TIMEOUT_MS));
    };
    const initialDelay = Math.max(Date.parse(session.expiresAt) - Date.now(), 0);
    timerId = window.setTimeout(checkExpiry, Math.min(initialDelay, MAX_TIMEOUT_MS));
    return () => window.clearTimeout(timerId);
  }, [session]);

  // Any authenticated request that returns 401 clears the local session.
  useEffect(() => {
    if (!session) {
      return undefined;
    }
    const handleUnauthorized = () => {
      clearSession();
      setSession(null);
      setLastLogoutReason('expired');
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [session]);

  const value = useMemo<AuthContextValue>(
    () => ({ session, lastLogoutReason, login, logout }),
    [session, lastLogoutReason, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
