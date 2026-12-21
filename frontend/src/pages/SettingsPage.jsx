import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Clock, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authService } from '../services/endpoints';
import { getErrorMessage } from '../services/api';
import Button from '../components/ui/Button';
import { formatLocalDateTime, getInitials } from '../utils/formatters';

export default function SettingsPage() {
  const { user, logout, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [savingNotif, setSavingNotif] = useState(false);

  const handleLogout = async () => {
    await logout();
    showToast('Signed out cleanly.', 'info');
    navigate('/login');
  };

  const handleToggleNotifications = async () => {
    const nextValue = !(user?.emailNotificationsEnabled ?? true);
    setSavingNotif(true);
    try {
      const res = await authService.updateNotifications(nextValue);
      await refreshProfile();
      showToast(res.message || 'Notification preference updated.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update notification settings.'), 'error');
    } finally {
      setSavingNotif(false);
    }
  };

  const notificationsEnabled = user?.emailNotificationsEnabled ?? true;

  return (
    <div className="flex-1 flex flex-col">
      <header className="min-h-16 px-6 py-3.5 bg-white/85 backdrop-blur-md border-b border-black/10 flex items-center sticky top-0 z-10">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-accent" />
          <h1 className="font-heading text-2xl text-ink">Profile &amp; settings.</h1>
        </div>
      </header>

      <div className="p-6 max-w-2xl w-full space-y-6">
        {/* Account Information Sheet */}
        <section className="syb-panel p-6 sm:p-7 space-y-6">
          <div className="flex items-center gap-4 pb-5 border-b border-black/10">
            <div className="w-14 h-14 rounded-2xl bg-ink text-white font-mono text-lg font-semibold flex items-center justify-center shrink-0">
              {getInitials(user?.name)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-heading text-xl text-ink">{user?.name}</h2>
                {user?.role === 'ADMIN' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-accent-soft border border-accent-border font-mono text-[11px] font-medium text-accent-deep">
                    ADMIN
                  </span>
                )}
              </div>
              <p className="font-mono text-xs text-ink-muted mt-0.5">{user?.email}</p>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="font-mono text-xs uppercase text-ink-muted">Full Name</dt>
              <dd className="font-medium text-ink mt-1">{user?.name || '—'}</dd>
            </div>
            <div>
              <dt className="font-mono text-xs uppercase text-ink-muted">Email Address</dt>
              <dd className="font-mono text-xs text-ink mt-1">{user?.email || '—'}</dd>
            </div>
            <div>
              <dt className="font-mono text-xs uppercase text-ink-muted">Member Since</dt>
              <dd className="font-mono text-xs text-ink mt-1">
                {formatLocalDateTime(user?.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-xs uppercase text-ink-muted">Session Security</dt>
              <dd className="flex flex-wrap items-center gap-2 font-mono text-xs text-statusUp-ink mt-1">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-statusUp-dot" />
                  HttpOnly JWT Cookie Active
                </span>
                {user?.emailVerified && (
                  <span className="px-2 py-0.5 rounded-full bg-statusUp-soft border border-statusUp-border text-[11px]">
                    Email Verified
                  </span>
                )}
              </dd>
            </div>
          </dl>

          <div className="pt-4 border-t border-black/10 flex justify-end">
            <Button variant="dangerOutline" size="sm" onClick={handleLogout}>
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </Button>
          </div>
        </section>

        {/* Email Incident Notification Preferences */}
        <section className="syb-panel p-6 sm:p-7 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-medium text-ink">
                <Bell className="w-4 h-4 text-accent" />
                <span>Email Incident Notifications</span>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed max-w-md">
                Receive one alert email when a monitored target transitions from <strong>UP</strong>{' '}
                to <strong>DOWN</strong>, and one recovery email when it comes back{' '}
                <strong>UP</strong>. Repeated checks during the same outage will not send duplicate
                emails.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={notificationsEnabled}
              aria-label="Toggle email incident notifications"
              disabled={savingNotif}
              onClick={handleToggleNotifications}
              className={`syb-switch shrink-0 disabled:opacity-50 ${
                notificationsEnabled ? 'bg-ink' : 'bg-[#E0E0E0]'
              }`}
            >
              <span
                className="syb-switch-thumb"
                style={{
                  transform: notificationsEnabled ? 'translateX(28px)' : 'translateX(0px)',
                }}
              />
            </button>
          </div>

          <div className="pt-3 border-t border-black/10 flex items-center justify-between font-mono text-xs text-ink-muted">
            <span>Delivery address</span>
            <span className="text-ink">{user?.email}</span>
          </div>
        </section>

        {/* Monitoring Schedule Information */}
        <section className="syb-panel p-6 space-y-2.5 bg-cloud/70">
          <div className="flex items-center gap-2 font-mono text-xs uppercase text-accent-deep font-semibold">
            <Clock className="w-4 h-4" />
            Automated Monitoring Schedule
          </div>
          <p className="text-sm text-ink-secondary leading-relaxed">
            Active targets are checked automatically every <strong>1 minute</strong> by the NestJS
            backend scheduler with a hard 10-second timeout, DNS-pinned SSRF protection, and
            automatic incident tracking. You can pause/resume individual targets or run an immediate{' '}
            <strong>Check Now</strong> anytime from your dashboard.
          </p>
        </section>
      </div>
    </div>
  );
}
