import { createContext, useContext } from 'react';
import type { Credentials, Registration, Session } from '../api/types';

export interface AuthContextValue {
  sessionStatus: 'checking' | 'ready' | 'unavailable';
  retrySession(): void;
  session: Session | null;
  login(input: Credentials): Promise<void>;
  register(input: Registration): Promise<void>;
  logout(): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return auth;
}
