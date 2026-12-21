import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Globe,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import WebWatchLogo from '../components/brand/WebWatchLogo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getInitials } from '../utils/formatters';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: Activity },
  { to: '/targets', label: 'Targets', icon: Globe },
  { to: '/incidents', label: 'Incidents', icon: AlertTriangle },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Subtle clock showing time until next 1-minute aligned cron mark (:00)
  const [countdown, setCountdown] = useState(() => getNextOneMinCountdown());

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(getNextOneMinCountdown());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleLogout = async () => {
    await logout();
    showToast('Signed out cleanly.', 'info');
    navigate('/login');
  };

  const navItems =
    user?.role === 'ADMIN'
      ? [...NAV_ITEMS, { to: '/admin', label: 'Admin Portal', icon: ShieldCheck }]
      : NAV_ITEMS;

  const renderNavLinks = (onClickLink) =>
    navItems.map(({ to, label, icon: Icon }) => (
      <NavLink
        key={to}
        to={to}
        onClick={onClickLink}
        className={({ isActive }) =>
          `flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm transition-all ${
            isActive
              ? 'bg-ink text-white font-medium'
              : 'text-ink-secondary hover:bg-cloud hover:text-ink font-medium'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <span className="flex items-center gap-2.5">
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </span>
            {isActive && <span className="w-2 h-2 rounded-full bg-accent" />}
          </>
        )}
      </NavLink>
    ));

  return (
    <div className="min-h-screen halftone-paper-surface text-ink flex flex-col lg:flex-row">
      {/* Desktop Slim White Left Rail */}
      <aside className="hidden lg:flex lg:w-[244px] shrink-0 bg-white border-r border-black/10 flex-col justify-between sticky top-0 h-screen">
        <div>
          <div className="h-16 px-5 flex items-center border-b border-black/10">
            <NavLink to="/dashboard">
              <WebWatchLogo size={25} />
            </NavLink>
          </div>

          <nav className="p-3.5 space-y-1.5">{renderNavLinks()}</nav>
        </div>

        <div className="p-3.5 border-t border-black/10 space-y-3">
          {/* Dark Void 1-Minute Cron Rhythm Indicator */}
          <div className="px-3.5 py-3 rounded-2xl bg-void text-white space-y-2">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="flex items-center gap-1.5 text-white/85 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#4ADE80]" />
                1m Scheduler
              </span>
              <span className="text-white tabular-nums">{countdown.label}</span>
            </div>
            <div className="w-full h-1 bg-white/15 rounded-full overflow-hidden">
              <div
                className="h-full bg-accent transition-all duration-700"
                style={{ width: `${countdown.percent}%` }}
              />
            </div>
          </div>

          {/* User Profile & Logout */}
          <div className="px-2 py-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-accent text-white font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                {getInitials(user?.name)}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink truncate">{user?.name}</div>
                <div className="font-mono text-[11px] text-ink-muted truncate">{user?.email}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="p-2 rounded-full text-ink-muted hover:text-statusDown-dot hover:bg-statusDown-soft transition-colors"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header + Slide-over Drawer */}
      <div className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 backdrop-blur-md border-b border-black/10 flex items-center justify-between">
        <NavLink to="/dashboard">
          <WebWatchLogo size={23} />
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="p-2 rounded-full text-ink hover:bg-cloud transition-colors"
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-68 max-w-[82vw] bg-white h-full border-r border-black/10 flex flex-col justify-between p-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-black/10">
                <WebWatchLogo size={23} />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="p-1.5 rounded-full text-ink-muted hover:text-ink hover:bg-cloud"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1.5">{renderNavLinks(() => setMobileOpen(false))}</nav>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                handleLogout();
              }}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-statusDown-border text-sm font-medium text-statusDown-ink hover:bg-statusDown-soft"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <Outlet />
      </div>
    </div>
  );
}

function getNextOneMinCountdown() {
  const now = new Date();
  const elapsedSec = now.getSeconds();
  const remaining = Math.max(0, 60 - elapsedSec);
  const mins = String(Math.floor(remaining / 60)).padStart(2, '0');
  const secs = String(remaining % 60).padStart(2, '0');
  return {
    label: `${mins}:${secs}`,
    percent: Math.round((elapsedSec / 60) * 100),
  };
}
