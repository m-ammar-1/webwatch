import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/**
 * Protects /admin routes on the frontend:
 * - Unauthenticated visitors -> redirected to /login
 * - Authenticated non-ADMIN users -> redirected to /dashboard
 * - Backend still enforces JwtAuthGuard + RolesGuard on every /admin/* API.
 */
export default function AdminRoute({ children }) {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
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

  if (user?.role !== 'ADMIN') {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
