import { useCallback, useEffect, useState } from 'react';
import type { Session } from '../types/session';
import { api, SIGNED_OUT } from './api';

/** Who is looking at the page. The server decides again on every request. */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    api.getSession().then(setSession, () => setFailed(true));
  }, []);

  useEffect(load, [load]);
  useEffect(() => {
    const leave = () => setSession({ access: 'signed-out' });
    window.addEventListener(SIGNED_OUT, leave);
    return () => window.removeEventListener(SIGNED_OUT, leave);
  }, []);

  return {
    ...session, failed, retry: load,
    isTeacher: session?.access === 'open' || session?.access === 'signed-in',
    signIn: async (password: string) => setSession(await api.signIn(password)),
  };
}

export type SessionState = ReturnType<typeof useSession>;
