// The homeowner of the current session, as last confirmed by the server, and the check that
// every protected screen makes before it is shown (also when the Back button brings it back).
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { appController, type SessionInfo } from '../api/appController';
import { ServerUnreachableError } from '../api/http';
import { MSG } from '../messages';
import { ServerNotice } from './Notice';

export interface SessionContextValue {
  session: SessionInfo | null;
  setSession: (session: SessionInfo | null) => void;
}

export const SessionContext = createContext<SessionContextValue>({ session: null, setSession: () => undefined });

export function useSession(): SessionContextValue {
  return useContext(SessionContext);
}

/** Shows its children only after the server has confirmed the session for this screen. */
export function Protected({ children }: { children: ReactNode }) {
  const { setSession } = useSession();
  const location = useLocation();
  const [state, setState] = useState<'checking' | 'ok' | 'down'>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState('checking');
    appController
      .getSessionOwner()
      .then((info) => {
        if (cancelled) return;
        if (info) {
          setSession(info);
          setState('ok');
        }
        // Without a session the 401 listener (App) has already sent the homeowner to Login.
      })
      .catch((error) => {
        if (!cancelled && error instanceof ServerUnreachableError) setState('down');
      });
    return () => {
      cancelled = true;
    };
  }, [location.key, attempt, setSession]);

  if (state === 'down') return <ServerNotice onRetry={() => setAttempt((n) => n + 1)} />;
  if (state === 'checking') return <p className="loading" aria-live="polite">{MSG.app.loading}</p>;
  return <>{children}</>;
}
