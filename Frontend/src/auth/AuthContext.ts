import { createContext } from 'react';
import type { LoginResponse } from '../api/types';
import type { AuthSession } from './storage';

export type LogoutReason = 'expired' | 'manual' | null;

export interface AuthContextValue {
  session: AuthSession | null;
  lastLogoutReason: LogoutReason;
  login: (username: string, password: string) => Promise<LoginResponse>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
