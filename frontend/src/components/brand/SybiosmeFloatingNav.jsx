import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, LayoutGrid, LogIn, Plus, User, X } from 'lucide-react';
import WebWatchLogo from './WebWatchLogo';

const MENU_ITEMS = [
  { index: '01', label: 'Overview', href: '#top' },
  { index: '02', label: 'Architecture', href: '#approach' },
  { index: '03', label: 'Monitoring cycle', href: '#process' },
  { index: '04', label: 'Capabilities', href: '#capabilities' },
  { index: '05', label: 'FAQ', href: '#faq' },
];

/**
 * Sybiosme fixed corner floating chrome:
 * - Top-left hexagonal WebWatch monogram (adaptive blend over dark/light sections)
 * - Top-right circular glass controls with International Orange primary CTA & 4-dot menu overlay
 */
export default function SybiosmeFloatingNav({ isAuthenticated }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const handleAnchor = (href) => {
    setMenuOpen(false);
    const el = document.querySelector(href);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <>
      <header className="fixed top-5 sm:top-7 left-5 sm:left-8 right-5 sm:right-8 z-50 flex items-center justify-between pointer-events-none">
        {/* Top-Left Monogram */}
        <a
          href="#top"
          aria-label="WebWatch home"
          className="pointer-events-auto inline-flex items-center justify-center h-12 px-3 rounded-full bg-black/45 backdrop-blur-md shadow-glass hover:bg-black/65 transition-colors"
        >
          <WebWatchLogo size={26} showWordmark={false} inverted />
        </a>

        {/* Top-Right Circular Action Cluster */}
        <div className="pointer-events-auto flex items-center gap-2">
          {/* Primary International Orange Circle -> expands on hover */}
          <button
            type="button"
            onClick={() => navigate(isAuthenticated ? '/dashboard' : '/register')}
            aria-label={isAuthenticated ? 'Open dashboard' : 'Start monitoring'}
            className="group h-12 min-w-12 px-3.5 rounded-full bg-accent hover:bg-accent-deep text-white inline-flex items-center justify-center gap-0 hover:gap-2.5 transition-all duration-200 active:scale-95"
          >
            <Plus className="w-5 h-5 shrink-0 stroke-[2.2]" />
            <span className="max-w-0 overflow-hidden group-hover:max-w-[140px] whitespace-nowrap text-sm font-medium tracking-[-0.02em] transition-all duration-200">
              {isAuthenticated ? 'Dashboard' : 'Start free'}
            </span>
          </button>

          {/* Frosted Glass Account / Sign In Circle */}
          <Link
            to={isAuthenticated ? '/settings' : '/login'}
            aria-label={isAuthenticated ? 'Account settings' : 'Sign in'}
            className="group h-12 min-w-12 px-3.5 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md shadow-glass text-white inline-flex items-center justify-center gap-0 hover:gap-2.5 transition-all duration-200 active:scale-95"
          >
            {isAuthenticated ? (
              <User className="w-[18px] h-[18px] shrink-0" />
            ) : (
              <LogIn className="w-[18px] h-[18px] shrink-0" />
            )}
            <span className="max-w-0 overflow-hidden group-hover:max-w-[110px] whitespace-nowrap text-sm font-medium tracking-[-0.02em] transition-all duration-200">
              {isAuthenticated ? 'Account' : 'Sign in'}
            </span>
          </Link>

          {/* Frosted Glass 4-Dot Menu Trigger */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            className="h-12 w-12 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md shadow-glass text-white inline-flex items-center justify-center transition-all duration-200 active:scale-95"
          >
            {menuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <LayoutGrid className="w-[18px] h-[18px]" />
            )}
          </button>
        </div>
      </header>

      {/* Signature Frosted Dark Floating Menu Dialog */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex justify-end items-start p-5 sm:p-8"
          onClick={() => setMenuOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="w-full max-w-[316px] rounded-[24px] bg-[#1c1c1c]/90 backdrop-blur-xl text-white p-2 shadow-float border border-white/20"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="text-sm text-white/70 font-medium">Menu</span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="w-10 h-10 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/80 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="space-y-0.5 pb-1">
              {MENU_ITEMS.map((item) => (
                <button
                  key={item.index}
                  type="button"
                  onClick={() => handleAnchor(item.href)}
                  className="w-full min-h-[46px] px-4 rounded-2xl flex items-center gap-4 text-left hover:bg-white/10 transition-colors"
                >
                  <span className="font-mono text-xs text-white/50">{item.index}</span>
                  <span className="text-[16px] font-medium tracking-[-0.02em] text-white">
                    {item.label}
                  </span>
                </button>
              ))}

              <div className="my-2 border-t border-white/10" />

              <Link
                to={isAuthenticated ? '/dashboard' : '/register'}
                onClick={() => setMenuOpen(false)}
                className="w-full min-h-[46px] px-4 rounded-2xl flex items-center justify-between bg-accent hover:bg-accent-deep text-white transition-colors"
              >
                <span className="text-[15px] font-medium">
                  {isAuthenticated ? 'Open Dashboard' : 'Create Free Account'}
                </span>
                <ArrowUpRight className="w-4 h-4" />
              </Link>

              {!isAuthenticated && (
                <Link
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="w-full min-h-[44px] px-4 rounded-2xl flex items-center justify-between text-white/80 hover:text-white hover:bg-white/10 transition-colors text-sm"
                >
                  <span>Sign in to existing workspace</span>
                  <ArrowUpRight className="w-4 h-4 opacity-70" />
                </Link>
              )}
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
