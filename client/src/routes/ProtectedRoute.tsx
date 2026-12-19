import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../state/AuthContext';

/** Only internal absolute paths are accepted as a return-to target (prevents open redirects). */
export function safeReturnPath(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return undefined;
  if (value === '/login' || value === '/signup') return undefined;
  return value;
}

export function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <p role="status">Loading…</p>;
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}
