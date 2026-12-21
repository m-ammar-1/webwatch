import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  RefreshCw,
} from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authService } from '../services/endpoints';
import { getErrorMessage } from '../services/api';

const OTP_LENGTH = 6;

export default function ForgotPasswordPage() {
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState('request'); // 'request' | 'reset' | 'done'
  const [email, setEmail] = useState('');
  const [digits, setDigits] = useState(() => Array(OTP_LENGTH).fill(''));
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const inputRefs = useRef([]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const otpValue = digits.join('');

  const handleRequestCode = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Please enter your registered email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authService.forgotPassword({ email: normalizedEmail });
      setEmail(normalizedEmail);
      setCooldown(res?.resendCooldownSeconds ?? 60);
      setInfoMessage(
        res?.message ||
          'If an account with that email exists, a 6-digit password reset code has been sent.',
      );
      setStep('reset');
    } catch (err) {
      const data = err?.response?.data;
      if (typeof data?.retryAfterSeconds === 'number') {
        setCooldown(data.retryAfterSeconds);
      }
      setError(getErrorMessage(err, 'Unable to request a password reset code right now.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setInfoMessage('');
    setResending(true);
    try {
      const res = await authService.forgotPassword({ email: email.trim().toLowerCase() });
      setDigits(Array(OTP_LENGTH).fill(''));
      setCooldown(res?.resendCooldownSeconds ?? 60);
      setInfoMessage(
        'If an account exists, a fresh 6-digit reset code has been sent. Previous codes are invalidated.',
      );
      showToast('Reset code requested.', 'info');
      inputRefs.current[0]?.focus();
    } catch (err) {
      const data = err?.response?.data;
      if (typeof data?.retryAfterSeconds === 'number') {
        setCooldown(data.retryAfterSeconds);
      }
      setError(getErrorMessage(err, 'Please wait before requesting another reset code.'));
    } finally {
      setResending(false);
    }
  };

  const handleDigitChange = (index, rawValue) => {
    const cleaned = rawValue.replace(/\D/g, '');
    setError('');

    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < cleaned.length && index + i < OTP_LENGTH; i++) {
        next[index + i] = cleaned[i];
      }
      setDigits(next);
      const focusIdx = Math.min(OTP_LENGTH - 1, index + cleaned.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    if (cleaned && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(OTP_LENGTH).fill('');
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    setError('');
    inputRefs.current[Math.min(OTP_LENGTH - 1, pasted.length)]?.focus();
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (!/^\d{6}$/.test(otpValue)) {
      setError('Please enter the 6-digit numeric reset code from your email.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await authService.resetPassword({
        email: email.trim().toLowerCase(),
        otp: otpValue,
        newPassword,
        confirmPassword,
      });
      setStep('done');
      showToast('Password reset successful. Please sign in.', 'success');
    } catch (err) {
      const data = err?.response?.data;
      if (data?.code === 'RESET_OTP_INVALID' && typeof data?.remainingAttempts === 'number') {
        setError(
          `Invalid reset code. ${data.remainingAttempts} ${
            data.remainingAttempts === 1 ? 'attempt' : 'attempts'
          } remaining.`,
        );
      } else {
        setError(getErrorMessage(err, 'Invalid or expired password reset code.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      {step === 'done' ? (
        <div className="space-y-6 text-center py-2">
          <div className="w-14 h-14 rounded-2xl bg-statusUp-soft border border-statusUp-border text-statusUp-ink flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="font-heading text-3xl text-ink">Password updated.</h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Your password has been reset and all previous active sessions have been signed out for
              security. Sign in with your new password to continue.
            </p>
          </div>
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => navigate('/login', { state: { email } })}
          >
            Continue to Sign In
          </Button>
        </div>
      ) : step === 'request' ? (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-ink-muted">
              <span className="w-2 h-2 rounded-full bg-accent" />
              <span>Account recovery</span>
            </div>
            <h1 className="font-heading text-3xl text-ink">Forgot password.</h1>
            <p className="text-sm text-ink-muted">
              Enter your registered email address and we will send a 6-digit password reset code.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleRequestCode} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="fp-email" className="block text-xs font-medium text-ink-muted pl-1">
                Email address
              </label>
              <input
                id="fp-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="syb-input px-4 py-3 text-sm placeholder-ink-muted/70"
              />
            </div>

            <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
              Send Reset Code
            </Button>
          </form>

          <div className="pt-4 border-t border-black/10 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to sign in
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-ink-muted">
              <span className="w-2 h-2 rounded-full bg-accent" />
              <span>Reset verification</span>
            </div>
            <h1 className="font-heading text-3xl text-ink">Set a new password.</h1>
            <p className="text-sm text-ink-muted">
              Enter the 6-digit code sent to your inbox (valid for 10 minutes) and choose a new password.
            </p>
          </div>

          <div className="p-3 rounded-2xl bg-cloud border border-black/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Mail className="w-4 h-4 text-ink shrink-0" />
              <span className="font-mono text-xs text-ink truncate">{email}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setStep('request');
                setError('');
                setInfoMessage('');
              }}
              className="text-xs font-medium text-ink-muted hover:text-ink underline shrink-0"
            >
              Change
            </button>
          </div>

          {infoMessage && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-statusUp-soft border border-statusUp-border text-statusUp-ink text-xs flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-muted pl-1">
                6-digit reset code
              </label>
              <div className="grid grid-cols-6 gap-2" onPaste={handlePaste}>
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      inputRefs.current[index] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    maxLength={6}
                    value={digit}
                    aria-label={`Reset digit ${index + 1}`}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(index, e)}
                    className="syb-input h-12 py-2.5 text-center font-mono text-lg font-semibold text-ink"
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="reset-new-pw" className="block text-xs font-medium text-ink-muted pl-1">
                  New password
                </label>
                <div className="relative">
                  <input
                    id="reset-new-pw"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars"
                    className="syb-input px-3.5 py-2.5 pr-9 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-confirm-pw"
                  className="block text-xs font-medium text-ink-muted pl-1"
                >
                  Confirm password
                </label>
                <input
                  id="reset-confirm-pw"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  className="syb-input px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={otpValue.length !== OTP_LENGTH}
              className="w-full"
            >
              Reset Password
            </Button>
          </form>

          <div className="pt-3 border-t border-black/10 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleResend}
              disabled={cooldown > 0 || resending}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:text-accent disabled:text-ink-muted disabled:cursor-not-allowed transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
              {resending
                ? 'Sending...'
                : cooldown > 0
                  ? `Resend in ${cooldown}s`
                  : 'Resend reset code'}
            </button>

            <Link
              to="/login"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to sign in
            </Link>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
