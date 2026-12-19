import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { LoginInput, UserDto } from '@shop/shared';
import * as authApi from '../api/auth';
import { setUnauthenticatedHandler } from '../api/http';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';
export type AuthNotice = 'session-expired' | null;

interface AuthValue {
  status: AuthStatus;
  user: UserDto | null;
  /** Set only when a session that existed has expired or been revoked (not at first load, not after Logout). */
  notice: AuthNotice;
  login(input: LoginInput): Promise<void>;
  logout(): Promise<void>;
  clearNotice(): void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<UserDto | null>(null);
  const [notice, setNotice] = useState<AuthNotice>(null);
  const hadSession = useRef(false);

  useEffect(() => {
    let active = true;
    authApi
      .me()
      .then((r) => {
        if (!active) return;
        hadSession.current = true;
        setUser(r.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (!active) return;
        setStatus('anonymous');
      });
    return () => {
      active = false;
    };
  }, []);

  // A 401 UNAUTHENTICATED from any later API call means the session expired (FR-035).
  useEffect(() => {
    setUnauthenticatedHandler(() => {
      setUser(null);
      setStatus('anonymous');
      if (hadSession.current) setNotice('session-expired');
      hadSession.current = false;
    });
    return () => setUnauthenticatedHandler(null);
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const r = await authApi.login(input);
    hadSession.current = true;
    setNotice(null);
    setUser(r.user);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      // Always leave the logged-in state, with no expiry message (FR-021).
      hadSession.current = false;
      setNotice(null);
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo(
    () => ({ status, user, notice, login, logout, clearNotice }),
    [status, user, notice, login, logout, clearNotice],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
