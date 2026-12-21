import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail, RefreshCw, ArrowLeft } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';

const OTP_LENGTH = 6;
const PENDING_EMAIL_KEY = 'webwatch_pending_verify_email';

export default function VerifyEmailPage() {
  const { isAuthenticated, verifyEmail, resendOtp } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const initialEmail =
    location.state?.email ||
    searchParams.get('email') ||
    sessionStorage.getItem(PENDING_EMAIL_KEY) ||
    '';

  const initialCooldown =
    typeof location.state?.resendCooldownSeconds === 'number'
      ? location.state.resendCooldownSeconds
      : location.state?.email
        ? 60
        : 0;

  const [email, setEmail] = useState(initialEmail);
  const [editingEmail, setEditingEmail] = useState(!initialEmail);
  const [digits, setDigits] = useState(() => Array(OTP_LENGTH).fill(''));
  const [cooldown, setCooldown] = useState(initialCooldown);

  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [verified, setVerified] = useState(false);

  const inputRefs = useRef([]);

  useEffect(() => {
    if (email) {
      sessionStorage.setItem(PENDING_EMAIL_KEY, email);
    }
  }, [email]);

  // Live 1-second resend cooldown countdown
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

  const handleDigitChange = (index, rawValue) => {
    const cleaned = rawValue.replace(/\D/g, '');
    setError('');
    setErrorCode('');

    // Handle paste or autofill of multiple digits into one box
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
    setErrorCode('');
    const focusIdx = Math.min(OTP_LENGTH - 1, pasted.length);
    inputRefs.current[focusIdx]?.focus();
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setErrorCode('');
    setInfoMessage('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Please enter the email address you registered with.');
      setEditingEmail(true);
      return;
    }

    if (!/^\d{6}$/.test(otpValue)) {
      setError('Please enter all 6 numeric digits from your verification email.');
      return;
    }

    setVerifying(true);
    try {
      await verifyEmail({ email: normalizedEmail, otp: otpValue });
      sessionStorage.removeItem(PENDING_EMAIL_KEY);
      setVerified(true);
      showToast('Email verified! You can now sign in.', 'success');
    } catch (err) {
      const data = err?.response?.data;
      const code = data?.code || '';
      setErrorCode(code);

      if (code === 'OTP_EXPIRED') {
        setError('This verification code has expired. Request a new 6-digit code below.');
      } else if (code === 'OTP_MAX_ATTEMPTS') {
        setError('Too many incorrect attempts. Please request a fresh verification code.');
        setDigits(Array(OTP_LENGTH).fill(''));
      } else if (code === 'OTP_INVALID' && typeof data?.remainingAttempts === 'number') {
        setError(
          `Invalid verification code. ${data.remainingAttempts} ${
            data.remainingAttempts === 1 ? 'attempt' : 'attempts'
          } remaining.`,
        );
      } else {
        setError(getErrorMessage(err, 'Invalid or expired verification code.'));
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setErrorCode('');
    setInfoMessage('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Please enter your email address first.');
      setEditingEmail(true);
      return;
    }

    setResending(true);
    try {
      const res = await resendOtp({ email: normalizedEmail });
      setDigits(Array(OTP_LENGTH).fill(''));
      setCooldown(res?.resendCooldownSeconds ?? 60);
      setInfoMessage('A fresh 6-digit verification code has been sent. Previous codes are now invalid.');
      showToast('New verification code sent.', 'success');
      inputRefs.current[0]?.focus();
    } catch (err) {
      const data = err?.response?.data;
      if (typeof data?.retryAfterSeconds === 'number') {
        setCooldown(data.retryAfterSeconds);
      }
      setError(getErrorMessage(err, 'Could not resend verification code right now.'));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout>
      {verified ? (
        <div className="space-y-6 text-center py-2">
          <div className="w-14 h-14 rounded-2xl bg-statusUp-soft border border-statusUp-border text-statusUp-ink flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="font-heading text-3xl text-ink">Email verified.</h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Your account <span className="font-mono text-ink">{email}</span> is now verified and
              ready to monitor your websites and APIs.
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
      ) : (
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-ink-muted">
              <span className="w-2 h-2 rounded-full bg-accent" />
              <span>Email security check</span>
            </div>
            <h1 className="font-heading text-3xl text-ink">Verify your email.</h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Enter the 6-digit verification code sent to your inbox. The code expires in 10 minutes.
            </p>
          </div>

          {/* Registered Email Banner / Editable Fallback */}
          {!editingEmail && email ? (
            <div className="p-3.5 rounded-2xl bg-cloud border border-black/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-white border border-black/10 flex items-center justify-center text-ink shrink-0">
                  <Mail className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] text-ink-muted leading-none">Sent to</div>
                  <div className="font-mono text-xs font-medium text-ink truncate mt-1">
                    {email}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingEmail(true)}
                className="text-xs font-medium text-ink-muted hover:text-ink underline shrink-0"
              >
                Change
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="verify-email" className="block text-xs font-medium text-ink-muted pl-1">
                Registered email address
              </label>
              <input
                id="verify-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="syb-input px-4 py-3 text-sm placeholder-ink-muted/70"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span>{error}</span>
                {(errorCode === 'OTP_EXPIRED' || errorCode === 'OTP_MAX_ATTEMPTS') && (
                  <p className="text-[11px] opacity-85">
                    Click &ldquo;Resend verification code&rdquo; below to receive a fresh 6-digit OTP.
                  </p>
                )}
              </div>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-statusUp-soft border border-statusUp-border text-statusUp-ink text-xs flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          <form onSubmit={handleVerify} className="space-y-5">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-ink-muted pl-1">
                6-digit verification code
              </label>
              <div
                className="grid grid-cols-6 gap-2 sm:gap-2.5"
                onPaste={handlePaste}
              >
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
                    aria-label={`Verification digit ${index + 1}`}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(index, e)}
                    className="syb-input h-13 sm:h-14 py-3 text-center font-mono text-xl font-semibold tracking-wider text-ink"
                  />
                ))}
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={verifying}
              disabled={otpValue.length !== OTP_LENGTH}
              className="w-full"
            >
              Verify Email
            </Button>
          </form>

          {/* Resend OTP + Cooldown Countdown */}
          <div className="pt-4 border-t border-black/10 flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleResend}
              disabled={cooldown > 0 || resending}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:text-accent disabled:text-ink-muted disabled:cursor-not-allowed transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
              {resending
                ? 'Sending new code...'
                : cooldown > 0
                  ? `Resend code in ${cooldown}s`
                  : 'Resend verification code'}
            </button>

            <Link
              to="/login"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to sign in
            </Link>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
