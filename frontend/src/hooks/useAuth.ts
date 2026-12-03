import { createContext, useContext } from 'react';
import type { AuthClient, Session } from '../api/types';

export interface AuthContextValue extends Pick<AuthClient, 'login' | 'register' | 'verify' | 'resend'> {
  sessionStatus: 'checking' | 'ready' | 'unavailable';
  retrySession(): void;
  session: Session | null;
  logout(onSuccess: () => void | Promise<void>): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return auth;
}
