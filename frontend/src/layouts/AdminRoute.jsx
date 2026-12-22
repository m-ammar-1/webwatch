import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/**
 * Protects /admin routes on the frontend:
 * - Unauthenticated visitors -> redirected to /login
 * - If authenticated user's in-memory role is not ADMIN yet (e.g. just promoted in DB),
 *   performs one fresh GET /auth/profile check before redirecting to /dashboard.
 * - Backend still strictly enforces JwtAuthGuard + RolesGuard on every /admin/* API.
 */
export default function AdminRoute({ children }) {
  const { user, isAuthenticated, loading, refreshProfile } = useAuth();
  const location = useLocation();
  const [rechecked, setRechecked] = useState(false);

  const isAdmin = String(user?.role || '').toUpperCase() === 'ADMIN';

  useEffect(() => {
    if (!loading && isAuthenticated && !isAdmin && !rechecked) {
      let active = true;
      refreshProfile().finally(() => {
        if (active) setRechecked(true);
      });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [loading, isAuthenticated, isAdmin, rechecked, refreshProfile]);

  if (loading || (isAuthenticated && !isAdmin && !rechecked)) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-accent animate-spin" />
        <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
          Verifying administrator access...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
