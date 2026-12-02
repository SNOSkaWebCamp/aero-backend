import { useEffect, useState, type ReactNode } from 'react';
import { authClient } from '../../api/client';
import type { Session } from '../../api/types';
import { AuthContext, type AuthContextValue } from '../../hooks/useAuth';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionStatus, setSessionStatus] = useState<AuthContextValue['sessionStatus']>('checking');

  useEffect(() => {
    if (sessionStatus !== 'checking') return;
    let active = true;
    void authClient.getSession().then(
      (restored) => {
        if (active) {
          setSession(restored);
          setSessionStatus('ready');
        }
      },
      () => {
        if (active) setSessionStatus('unavailable');
      },
    );
    return () => { active = false; };
  }, [sessionStatus]);

  return (
    <AuthContext.Provider
      value={{
        sessionStatus,
        retrySession: () => setSessionStatus('checking'),
        session,
        async login(input) {
          setSession(await authClient.login(input));
        },
        async register(input) {
          setSession(await authClient.register(input));
        },
        async logout() {
          await authClient.logout();
          setSession(null);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
