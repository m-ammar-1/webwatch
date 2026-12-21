import { Link } from 'react-router-dom';
import { ShieldCheck, Clock, Activity } from 'lucide-react';
import WebWatchLogo from '../components/brand/WebWatchLogo';

export default function AuthLayout({ children }) {
  return (
    <div className="min-h-screen halftone-paper-surface text-ink flex flex-col">
      <header className="h-16 px-6 sm:px-8 bg-white/85 backdrop-blur-md border-b border-black/10 flex items-center justify-between sticky top-0 z-20">
        <Link to="/">
          <WebWatchLogo size={26} />
        </Link>
        <Link
          to="/"
          className="px-4 py-1.5 rounded-full border border-black/15 bg-white text-xs font-medium text-ink hover:border-ink transition-colors"
        >
          ← Back to Home
        </Link>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Void Dark Halftone Brand Column */}
        <section className="hidden lg:flex lg:col-span-5 halftone-void-surface text-white p-12 flex-col justify-between">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/15 font-mono text-[11px] uppercase tracking-wider text-white/80">
              <span className="w-2 h-2 rounded-full bg-accent" />
              HttpOnly JWT · bcrypt security
            </span>
            <h2 className="font-heading text-4xl xl:text-[46px] leading-[1.02] tracking-[-0.05em] text-white">
              Every endpoint watched.{' '}
              <span className="text-white/50">Every 1 minute, automatically.</span>
            </h2>
            <p className="text-[15px] text-[#AAAAAA] leading-relaxed max-w-sm">
              Track website availability, response latency, and downtime incidents automatically
              every 1 minute backed by PostgreSQL.
            </p>
          </div>

          <div className="rounded-[28px] bg-black/50 border border-white/10 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-accent mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium text-white">1-Minute Automated Checks</div>
                <div className="text-xs text-[#AAAAAA] mt-0.5">
                  Server-side NestJS scheduler runs continuously even when you log out.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 pt-3.5 border-t border-white/10">
              <ShieldCheck className="w-4 h-4 text-accent mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium text-white">SSRF &amp; Ownership Guards</div>
                <div className="text-xs text-[#AAAAAA] mt-0.5">
                  DNS-pinned sockets and strict per-user target isolation.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 pt-3.5 border-t border-white/10">
              <Activity className="w-4 h-4 text-accent mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium text-white">Shareable Public Status</div>
                <div className="text-xs text-[#AAAAAA] mt-0.5">
                  Publish clean availability pages at /status/:slug with zero private leaks.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right Paper Squircle Form Surface */}
        <section className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
          <div className="w-full max-w-[460px] syb-panel p-8 sm:p-10">{children}</div>
        </section>
      </main>

      <div className="bg-accent text-white py-2.5 px-6 text-center font-mono text-[11px] uppercase tracking-wider">
        WEBWATCH · REAL-TIME AVAILABILITY &amp; LATENCY TELEMETRY
      </div>
    </div>
  );
}
