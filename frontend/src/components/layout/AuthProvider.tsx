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
        login: authClient.login,
        register: authClient.register,
        resend: authClient.resend,
        async verify(challengeId, code) {
          await authClient.verify(challengeId, code);
          setSessionStatus('checking');
        },
        async logout(onSuccess) {
          await authClient.logout();
          await onSuccess();
          setSession(null);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
