import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';

export default function LoginPage() {
  const { user, isAuthenticated, login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState(location.state?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={user?.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setUnverifiedEmail('');

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login({ email: email.trim(), password });
      showToast('Signed in successfully.', 'success');
      const destination =
        location.state?.from?.pathname ||
        (loggedInUser?.role === 'ADMIN' ? '/admin' : '/dashboard');
      navigate(destination, { replace: true });
    } catch (err) {
      const data = err?.response?.data;
      if (data?.code === 'EMAIL_NOT_VERIFIED') {
        const targetEmail = data.email || email.trim().toLowerCase();
        setUnverifiedEmail(targetEmail);
        setError('Please verify your email address before signing in.');
      } else {
        setError(getErrorMessage(err, 'Invalid email or password.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-ink-muted">
            <span className="w-2 h-2 rounded-full bg-accent" />
            <span>Workspace access</span>
          </div>
          <h1 className="font-heading text-3xl text-ink">Sign in.</h1>
          <p className="text-sm text-ink-muted">
            Access your monitored endpoints, uptime history, and incidents.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-xs space-y-2.5"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>

            {unverifiedEmail && (
              <button
                type="button"
                onClick={() =>
                  navigate('/verify-email', {
                    state: { email: unverifiedEmail, resendCooldownSeconds: 0 },
                  })
                }
                className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-accent underline pl-6"
              >
                Verify {unverifiedEmail} now
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-xs font-medium text-ink-muted pl-1"
            >
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="syb-input px-4 py-3 text-sm placeholder-ink-muted/70"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-ink-muted"
              >
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-ink-muted hover:text-accent transition-colors"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="syb-input px-4 py-3 pr-11 text-sm placeholder-ink-muted/70"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
            Sign In to WebWatch
          </Button>
        </form>

        <p className="text-center text-xs text-ink-muted pt-4 border-t border-black/10">
          New to WebWatch?{' '}
          <Link to="/register" className="text-ink font-semibold hover:text-accent transition-colors">
            Create an account
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
