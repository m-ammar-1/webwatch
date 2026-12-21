import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Check, ChevronDown, Globe, ShieldCheck, Activity } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import SybiosmeFloatingNav from '../components/brand/SybiosmeFloatingNav';
import WebWatchLogo from '../components/brand/WebWatchLogo';
import ActionPill from '../components/ui/ActionPill';
import {
  HalftoneBentoCanvas,
  HalftoneHeroSphere,
  HalftoneTimelineCanvas,
} from '../components/brand/SybiosmeHalftoneVisuals';

gsap.registerPlugin(ScrollTrigger);

const BENTO_CARDS = [
  {
    index: '01.',
    title: 'Latency',
    copy: 'Every HTTP probe records exact millisecond response times in PostgreSQL.',
    variant: 'bars',
  },
  {
    index: '02.',
    title: '1-Min Cron',
    copy: 'NestJS runs automated checks every 1 minute with zero overlapping runs.',
    variant: 'matrix',
  },
  {
    index: '03.',
    title: 'Incidents',
    copy: 'Outages open automatically on DOWN and resolve the moment recovery lands.',
    variant: 'equalizer',
  },
  {
    index: '04.',
    title: 'SSRF Shield',
    copy: 'DNS-pinned sockets block private IPs, localhost, and unsafe redirect hops.',
    variant: 'arrow',
  },
];

const TIMELINE_FRAMES = [
  {
    step: 'Overview',
    utc: '00:00 UTC · SERVER-SIDE',
    title: 'Monitoring that runs silently on the server.',
    body: 'Close your laptop and walk away. NestJS executes every scheduled check independently of the browser and writes real records directly to PostgreSQL.',
  },
  {
    step: 'Step 01',
    utc: '00:01 UTC · REGISTER',
    title: 'You add your live endpoints.',
    body: 'Submit any public HTTP or HTTPS URL. WebWatch validates the protocol, checks ownership under your HttpOnly JWT session, and queues it immediately.',
  },
  {
    step: 'Step 02',
    utc: '00:02 UTC · PROBE',
    title: 'DNS-pinned probes deploy every 1 minute.',
    body: 'Lightweight HEAD requests with automatic GET fallback verify availability under a strict 10-second hard wall-clock deadline and 5-hop redirect guard.',
  },
  {
    step: 'Step 03',
    utc: '00:03 UTC · INCIDENT',
    title: 'Downtime opens one deduplicated incident.',
    body: 'Consecutive failed checks update the ongoing incident cleanly via a PostgreSQL partial unique index. The first 2xx/3xx response marks it RESOLVED.',
  },
  {
    step: 'Outcome',
    utc: '24H · 7D · 30D ROLLUP',
    title: 'Going live is just step one. Every check builds real clarity.',
    body: 'Inspect response-time trends, uptime percentages computed strictly from recorded checks, and share a private-safe public status page anytime.',
    highlightWord: 'clarity.',
  },
];

const CAPABILITY_TIERS = [
  {
    id: 'scheduler',
    name: 'Automated Scheduler',
    description: 'Fixed 1-minute NestJS cron engine with per-target isolation and overlap protection.',
    stat: '1 min',
    unit: '/interval',
    badge: null,
    tileClass: 'syb-tile-graphite',
    included: [
      'NestJS Schedule running every 1 minute',
      'Lightweight HEAD with GET fallback',
      'Strict 10-second hard timeout deadline',
      'Per-target in-memory lock prevents overlaps',
      'One failing endpoint never blocks others',
    ],
  },
  {
    id: 'security',
    name: 'SSRF-Safe Probe Engine',
    description: 'Defense-in-depth HTTP validation built directly into every outgoing monitor check.',
    stat: '10s',
    unit: '/deadline',
    badge: 'Core',
    tileClass: 'syb-tile-orange',
    included: [
      'HTTP and HTTPS protocols exclusively',
      'Blocks localhost, loopback & private IPv4/IPv6',
      'DNS resolution pinned directly to TCP socket',
      'Manual 5-hop redirect SSRF re-validation',
      'Explicit proxy bypass & zero-byte body drain',
    ],
  },
  {
    id: 'analytics',
    name: 'Analytics & Public Status',
    description: 'Real PostgreSQL aggregations, Recharts curves, and shareable status slugs.',
    stat: '30d',
    unit: '/history',
    badge: null,
    tileClass: 'syb-tile-void',
    included: [
      '24-hour, 7-day & 30-day uptime estimates',
      'SQL full-period average, min & max latency',
      'Paginated check history with date/status filters',
      'One-click manual Check Now verification',
      'Unauthenticated /status/:slug with zero PII',
    ],
  },
];

const ARCHITECTURE_MODULES = [
  {
    id: 'publicStatus',
    title: 'Public Status Pages',
    description: 'Enable a unique /status/:slug URL showing operational status, uptime bars, and recent incidents with zero private user data.',
    tag: 'GET /public/status/:slug',
    icon: Globe,
    defaultOn: true,
  },
  {
    id: 'incidentDedup',
    title: 'Automatic Incident Deduplication',
    description: 'Backed by a PostgreSQL partial unique index so repeated failures never spam duplicate ongoing incident records.',
    tag: 'PostgreSQL 18 + TypeORM',
    icon: ShieldCheck,
    defaultOn: true,
  },
  {
    id: 'manualChecks',
    title: 'Instant Check Now Verification',
    description: 'Trigger an immediate backend check from the dashboard or target details page with concurrent-click protection.',
    tag: 'POST /targets/:id/check',
    icon: Activity,
    defaultOn: true,
  },
];

const FAQ_GROUPS = [
  {
    category: 'How monitoring works',
    items: [
      {
        q: 'How often does WebWatch check my websites and APIs?',
        a: 'WebWatch runs a backend NestJS Scheduler job automatically every 1 minute for all active targets. You can also trigger an immediate on-demand check anytime using the Check Now button.',
      },
      {
        q: 'Which HTTP status codes count as UP vs DOWN?',
        a: 'HTTP status codes from 200 through 399 are recorded as UP. Status codes 400 and above, DNS failures, connection errors, and timeouts exceeding the 10-second hard deadline are recorded as DOWN.',
      },
      {
        q: 'Does monitoring continue when I close my browser?',
        a: 'Yes. All scheduled checks execute on the NestJS server and store results directly in PostgreSQL, completely independent of browser sessions.',
      },
    ],
  },
  {
    category: 'Security & SSRF protection',
    items: [
      {
        q: 'How does WebWatch prevent Server-Side Request Forgery (SSRF)?',
        a: 'Before connecting, WebWatch rejects non-HTTP(S) URLs, blocks localhost and private/reserved IPv4 and IPv6 ranges, pins the validated DNS result onto the outgoing socket, disables environment proxies, and re-validates every redirect destination up to 5 hops.',
      },
      {
        q: 'How is user authentication and data isolation handled?',
        a: 'Passwords are hashed with bcrypt, sessions use signed HttpOnly JWT cookies, and every target, check, and incident endpoint strictly verifies that the authenticated user owns the requested resource.',
      },
    ],
  },
  {
    category: 'Uptime & public status pages',
    items: [
      {
        q: 'How is uptime percentage calculated?',
        a: 'Uptime is calculated directly from real PostgreSQL check records within the selected 24h, 7d, or 30d window using (Successful Checks / Total Checks) × 100. Because checks run periodically, uptime is an accurate estimate based on recorded checks rather than continuous 1-second telemetry.',
      },
      {
        q: 'What is exposed on a public status page?',
        a: 'Only explicitly public fields: target name, description, current operational status, uptime percentages, latest response time, recent availability history, and public-safe incident summaries. User emails, credentials, and internal URLs are never exposed.',
      },
    ],
  },
];

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  // GSAP refs for pinned reversible timeline & hero wordmark scroll-out
  const heroWordmarkRef = useRef(null);
  const timelineTriggerRef = useRef(null);
  const [timelineProgress, setTimelineProgress] = useState(0);
  const [scrollDir, setScrollDir] = useState(1);

  // Interactive Capability Configurator (Section 5)
  const [selectedTierId, setSelectedTierId] = useState('security');
  const [moduleToggles, setModuleToggles] = useState({
    publicStatus: true,
    incidentDedup: true,
    manualChecks: true,
  });

  // FAQ accordion state (Section 6)
  const [openFaq, setOpenFaq] = useState('How monitoring works-0');

  // Live UTC clock for Sybiosme orange footer ticker band
  const [utcTime, setUtcTime] = useState(() => formatUtcClock());

  useEffect(() => {
    const timer = setInterval(() => setUtcTime(formatUtcClock()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const mm = gsap.matchMedia();

    // Subtle scroll-linked hero wordmark drift + pinned reversible halftone timeline on desktop
    mm.add('(min-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
      if (heroWordmarkRef.current) {
        gsap.to(heroWordmarkRef.current, {
          yPercent: 22,
          opacity: 0.35,
          ease: 'none',
          scrollTrigger: {
            trigger: '#top',
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        });
      }

      if (timelineTriggerRef.current) {
        ScrollTrigger.create({
          trigger: timelineTriggerRef.current,
          start: 'top top',
          end: '+=2400',
          pin: true,
          scrub: 0.35,
          anticipatePin: 1,
          onUpdate: (self) => {
            setTimelineProgress(self.progress);
            setScrollDir(self.direction);
          },
        });
      }
    });

    return () => mm.revert();
  }, []);

  const activeTier =
    CAPABILITY_TIERS.find((t) => t.id === selectedTierId) || CAPABILITY_TIERS[1];

  const activeFrameIdx = Math.min(
    TIMELINE_FRAMES.length - 1,
    Math.floor(timelineProgress * TIMELINE_FRAMES.length),
  );
  const activeFrame = TIMELINE_FRAMES[activeFrameIdx];

  const toggleModule = (id) => {
    setModuleToggles((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeModuleCount = Object.values(moduleToggles).filter(Boolean).length;

  return (
    <div className="min-h-screen bg-canvas text-ink selection:bg-accent selection:text-white">
      {/* Fixed Sybiosme Floating Corner Chrome */}
      <SybiosmeFloatingNav isAuthenticated={isAuthenticated} />

      {/* ================================================================= */}
      {/* SECTION 1: GRAPHITE HERO (#6A6A6A -> #4A4A4A) + HALFTONE SPHERE   */}
      {/* ================================================================= */}
      <section
        id="top"
        className="halftone-hero-surface min-h-[100svh] text-white flex flex-col justify-between overflow-hidden pt-24 sm:pt-28"
      >
        <HalftoneHeroSphere />

        {/* Upper-Mid 12-Col Grid */}
        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-5 sm:px-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center py-6">
          {/* Bottom-Left Offer / Metric + Dual Expanding-Disc Pill CTAs */}
          <div className="lg:col-span-7 order-2 lg:order-1 lg:self-end lg:pb-6 space-y-5">
            <div>
              <p className="text-[15px] text-white/80 font-medium tracking-[-0.02em] mb-1">
                Automated monitoring interval
              </p>
              <div className="flex items-baseline gap-2.5">
                <span className="font-heading text-6xl sm:text-[81px] leading-none tracking-[-0.05em] text-white tabular-nums">
                  1 min
                </span>
                <span className="text-xl sm:text-2xl text-white/60 font-medium tracking-[-0.03em]">
                  /every active target
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <ActionPill
                variant="orange"
                subtitle="Free · Real PostgreSQL backend"
                onClick={() => navigate(isAuthenticated ? '/dashboard' : '/register')}
              >
                {isAuthenticated ? 'Open Dashboard' : 'Start monitoring'}
              </ActionPill>

              <ActionPill
                variant="darkOutline"
                onClick={() => {
                  const el = document.querySelector('#capabilities');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                Explore capabilities
              </ActionPill>
            </div>
          </div>

          {/* Right-Aligned Headline */}
          <div className="lg:col-span-5 order-1 lg:order-2 lg:self-center">
            <h1 className="font-heading text-4xl sm:text-[48px] leading-[1.02] tracking-[-0.05em] text-white">
              Your endpoints monitored, every 1 minute.{' '}
              <span className="syb-sheen-text">Every second accounted for.</span>
            </h1>
          </div>
        </div>

        {/* Full-Bleed Edge-to-Edge Giant Wordmark (Sybiosme signature anchor) */}
        <div className="relative z-10 w-full px-3 sm:px-6 pt-4 overflow-hidden select-none">
          <div
            ref={heroWordmarkRef}
            aria-hidden="true"
            className="w-full text-center font-heading font-normal text-white uppercase leading-[0.82] tracking-[-0.055em] whitespace-nowrap"
            style={{ fontSize: 'clamp(3.6rem, 15.6vw, 15.5rem)' }}
          >
            WEBWATCH
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 2: VOID DARK BENTO GRID (#141414 + HALFTONE CHARTS)       */}
      {/* ================================================================= */}
      <section id="approach" className="halftone-void-surface text-white py-16 sm:py-24">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Tall Left Lead Panel (spans 2 rows on desktop) */}
            <div className="lg:row-span-2 rounded-[32px] bg-black/45 border border-white/10 p-8 sm:p-10 flex flex-col justify-between gap-10">
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-full bg-white/10 border border-white/20 inline-flex items-center justify-center">
                    <WebWatchLogo size={22} showWordmark={false} inverted />
                  </span>
                  <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/15 font-mono text-[11px] uppercase tracking-wider text-white/75">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#4ADE80]" />
                    NestJS + PostgreSQL 18
                  </span>
                </div>

                <h2 className="font-heading text-2xl sm:text-[28px] leading-[1.08] tracking-[-0.04em]">
                  <span className="text-white">Real telemetry built for your stack.</span>{' '}
                  <span className="text-white/55">Not static dashboard numbers.</span>
                </h2>

                <p className="text-[15px] leading-relaxed text-[#AAAAAA]">
                  Register any website or REST API endpoint. WebWatch executes SSRF-protected
                  probes every 1 minute, calculates real uptime from PostgreSQL records, tracks
                  outage lifecycles, and serves clean public status pages.
                </p>
              </div>

              <div className="flex justify-end">
                <ActionPill
                  variant="darkOutline"
                  onClick={() => navigate(isAuthenticated ? '/dashboard' : '/register')}
                >
                  {isAuthenticated ? 'Go to dashboard' : 'Get started'}
                </ActionPill>
              </div>
            </div>

            {/* 4 Numbered Halftone Chart Cards (01. - 04.) */}
            {BENTO_CARDS.map((card) => (
              <div
                key={card.index}
                className="rounded-[32px] bg-black/45 border border-white/10 p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-12 gap-5 items-stretch min-h-[196px]"
              >
                <div className="sm:col-span-6 flex flex-col justify-between gap-4 pl-1 py-1">
                  <div className="space-y-1.5">
                    <h3 className="text-[17px] font-medium tracking-[-0.02em] text-white">
                      {card.title}
                    </h3>
                    <p className="text-[14px] leading-snug text-[#AAAAAA]">{card.copy}</p>
                  </div>
                  <span className="font-mono text-xs text-white/50 tabular-nums">{card.index}</span>
                </div>

                <div className="sm:col-span-6 min-h-[132px] rounded-[20px] border border-white/15 bg-white/[0.04] overflow-hidden">
                  <HalftoneBentoCanvas variant={card.variant} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 3: PINNED REVERSIBLE HALFTONE TIMELINE (#141414)          */}
      {/* ================================================================= */}
      <section id="process" className="halftone-void-surface text-white relative">
        {/* Desktop Pinned Scrubbed Stage (100% Reversible Forward & Backward) */}
        <div
          ref={timelineTriggerRef}
          className="hidden md:flex min-h-[100svh] items-center py-20"
        >
          <div className="max-w-[1440px] w-full mx-auto px-10 grid grid-cols-12 gap-8 items-center">
            {/* Left Vertical Halftone Waveform Ruler + UTC Markers */}
            <div className="col-span-5 flex items-center gap-6 h-[520px]">
              <div className="flex flex-col justify-between h-full py-6 font-mono text-[11px] uppercase tracking-wider text-white/45 text-right w-36 shrink-0">
                <span className={activeFrameIdx === 0 ? 'text-white' : ''}>00:00 · SERVER</span>
                <span className={activeFrameIdx === 1 ? 'text-white' : ''}>00:01 · REGISTER</span>
                <span className={activeFrameIdx === 2 ? 'text-white' : ''}>00:02 · PROBE</span>
                <span className={activeFrameIdx === 3 ? 'text-white' : ''}>00:03 · INCIDENT</span>
                <span className={activeFrameIdx === 4 ? 'text-accent' : ''}>24H · CLARITY</span>
              </div>

              <div className="flex-1 h-full">
                <HalftoneTimelineCanvas progress={timelineProgress} />
              </div>
            </div>

            {/* Right Active Narrative Frame */}
            <div className="col-span-7 space-y-6 pl-4">
              <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div className="inline-flex items-center gap-2.5 text-sm font-medium text-white">
                  <span className="w-2 h-2 rounded-full bg-accent" />
                  <span>{activeFrame.step}</span>
                  <span className="text-white/35">·</span>
                  <span className="font-mono text-xs uppercase text-white/55">
                    {activeFrame.utc}
                  </span>
                </div>

                <span className="font-mono text-xs text-white/50 tabular-nums">
                  {scrollDir < 0 ? '↑ REVERSING' : '↓ SCROLLING'} ·{' '}
                  {Math.round(timelineProgress * 100)}%
                </span>
              </div>

              <h2 className="font-heading text-4xl lg:text-[50px] leading-[1.06] tracking-[-0.05em] text-white">
                {activeFrame.highlightWord ? (
                  <>
                    {activeFrame.title.replace(activeFrame.highlightWord, '')}
                    <span className="text-accent">{activeFrame.highlightWord}</span>
                  </>
                ) : (
                  activeFrame.title
                )}
              </h2>

              <p className="text-lg lg:text-[21px] leading-[1.4] text-[#AAAAAA] max-w-2xl">
                {activeFrame.body}
              </p>

              {/* Progress scrub indicator bar */}
              <div className="pt-4 flex items-center gap-3">
                <div className="flex-1 h-[2px] bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-accent transition-[width] duration-75"
                    style={{ width: `${Math.max(4, Math.round(timelineProgress * 100))}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] text-white/50 tabular-nums">
                  0{activeFrameIdx + 1} / 0{TIMELINE_FRAMES.length}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Clean Stacked Timeline (zero overflow, accessible) */}
        <div className="md:hidden px-5 py-16 space-y-6">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-white/60">
            <span className="w-2 h-2 rounded-full bg-accent" />
            Monitoring Lifecycle
          </div>
          <div className="space-y-4">
            {TIMELINE_FRAMES.map((frame, i) => (
              <div
                key={frame.step}
                className="rounded-[24px] bg-black/45 border border-white/10 p-6 space-y-2.5"
              >
                <div className="flex items-center justify-between font-mono text-[11px] uppercase text-white/50">
                  <span className="inline-flex items-center gap-2 text-white">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                    {frame.step}
                  </span>
                  <span>0{i + 1} / 05</span>
                </div>
                <h3 className="font-heading text-2xl leading-tight text-white">{frame.title}</h3>
                <p className="text-sm text-[#AAAAAA] leading-relaxed">{frame.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 4: LIGHT-BEAM POLARITY BRIDGE (VOID #141414 -> PAPER)     */}
      {/* ================================================================= */}
      <div
        aria-hidden="true"
        className="h-44 sm:h-64 w-full relative overflow-hidden"
        style={{
          background:
            'linear-gradient(180deg, #141414 0%, #2b2b2b 26%, #7d7d7d 54%, #dcdcdc 78%, #f5f5f5 100%)',
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 90% at 62% 52%, rgba(255,255,255,0.65) 0%, rgba(255,255,255,0) 68%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-35"
          style={{
            backgroundImage: 'radial-gradient(rgba(0,0,0,0.22) 1px, transparent 1px)',
            backgroundSize: '10px 10px',
          }}
        />
      </div>

      {/* ================================================================= */}
      {/* SECTION 5: LIGHT PAPER CAPABILITIES + STICKY SUMMARY (#F5F5F5)    */}
      {/* ================================================================= */}
      <section id="capabilities" className="halftone-paper-surface py-16 sm:py-24">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-10">
          {/* Asymmetric 1072fr : 512fr (~8 : 4) Sybiosme Commerce Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* LEFT MAIN COLUMN (8 cols) */}
            <div className="lg:col-span-8 space-y-16">
              {/* Block 01/03 — Core Engine Cards */}
              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                    <span className="w-2 h-2 rounded-full bg-accent" />
                    <span>Capabilities</span>
                    <span className="text-ink-muted">01/03</span>
                  </div>
                  <h2 className="font-heading text-4xl sm:text-[48px] leading-[1.02] tracking-[-0.05em]">
                    <span className="text-ink">Built in.</span>{' '}
                    <span className="text-ink-muted">Out of the box.</span>
                  </h2>
                </div>

                <div className="space-y-4">
                  {CAPABILITY_TIERS.map((tier) => {
                    const isSelected = tier.id === selectedTierId;
                    return (
                      <div
                        key={tier.id}
                        role="radio"
                        aria-checked={isSelected}
                        tabIndex={0}
                        onClick={() => setSelectedTierId(tier.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedTierId(tier.id);
                          }
                        }}
                        className={`syb-panel p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch cursor-pointer transition-all duration-150 active:scale-[0.99] ${
                          isSelected ? 'ring-2 ring-ink/20' : 'hover:border-black/20'
                        }`}
                      >
                        {/* Colored Halftone Mesh Tile (left 7 cols) */}
                        <div
                          className={`md:col-span-7 rounded-[22px] p-6 sm:p-7 text-white flex flex-col justify-between min-h-[236px] overflow-hidden syb-tile-dots ${tier.tileClass}`}
                        >
                          <div className="relative z-10 flex items-start justify-between gap-3">
                            <div className="space-y-1.5 max-w-[80%]">
                              <h3 className="font-heading text-2xl leading-tight text-white">
                                {tier.name}
                              </h3>
                              <p className="text-sm text-white/80 leading-snug">
                                {tier.description}
                              </p>
                            </div>
                            {tier.badge && (
                              <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm text-xs font-medium text-white shrink-0">
                                {tier.badge}
                              </span>
                            )}
                          </div>

                          <div className="relative z-10 flex items-baseline justify-end gap-1.5 pt-8">
                            <span className="font-heading text-4xl sm:text-[44px] leading-none text-white tabular-nums">
                              {tier.stat}
                            </span>
                            <span className="text-sm text-white/75">{tier.unit}</span>
                          </div>
                        </div>

                        {/* Checklist + Radio Indicator (right 5 cols) */}
                        <div className="md:col-span-5 p-4 sm:p-5 flex flex-col justify-between gap-5">
                          <div className="space-y-3">
                            <p className="text-sm text-ink-muted font-medium">Included:</p>
                            <ul className="space-y-2.5">
                              {tier.included.map((line) => (
                                <li
                                  key={line}
                                  className="flex items-start gap-2.5 text-[14px] leading-snug text-ink"
                                >
                                  <Check className="w-4 h-4 text-ink shrink-0 mt-0.5 stroke-[2.2]" />
                                  <span>{line}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="flex justify-end">
                            <span
                              className={`w-5 h-5 rounded-full border-2 inline-flex items-center justify-center transition-colors ${
                                isSelected ? 'border-ink bg-ink' : 'border-black/25 bg-white'
                              }`}
                            >
                              {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Block 02/03 — Modular Feature Switches */}
              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                    <span className="w-2 h-2 rounded-full bg-accent" />
                    <span>Workflow modules</span>
                    <span className="text-ink-muted">02/03</span>
                  </div>
                  <h2 className="font-heading text-4xl sm:text-[48px] leading-[1.02] tracking-[-0.05em]">
                    <span className="text-ink">Ready on day one.</span>{' '}
                    <span className="text-ink-muted">Zero mock data.</span>
                  </h2>
                </div>

                <div className="space-y-4">
                  {ARCHITECTURE_MODULES.map((mod) => {
                    const Icon = mod.icon;
                    const enabled = moduleToggles[mod.id];
                    return (
                      <div
                        key={mod.id}
                        className="syb-panel p-4 grid grid-cols-1 sm:grid-cols-12 gap-5 items-stretch"
                      >
                        <div className="sm:col-span-4 rounded-[22px] syb-tile-graphite syb-tile-dots min-h-[168px] flex items-center justify-center text-white overflow-hidden">
                          <div className="relative z-10 w-16 h-16 rounded-2xl bg-black/30 border border-white/20 flex items-center justify-center">
                            <Icon className="w-8 h-8 stroke-[1.7]" />
                          </div>
                        </div>

                        <div className="sm:col-span-8 p-3 sm:p-4 flex flex-col justify-between gap-5">
                          <div className="space-y-1.5">
                            <h3 className="font-heading text-2xl text-ink">{mod.title}</h3>
                            <p className="text-[15px] text-ink-muted leading-relaxed">
                              {mod.description}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-4 pt-2 border-t border-black/10">
                            <span className="font-mono text-xs text-ink-secondary">{mod.tag}</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabled}
                              aria-label={`Toggle ${mod.title}`}
                              onClick={() => toggleModule(mod.id)}
                              className={`syb-switch ${enabled ? 'bg-ink' : 'bg-[#E5E5E5]'}`}
                            >
                              <span
                                className="syb-switch-thumb"
                                style={{
                                  transform: enabled ? 'translateX(28px)' : 'translateX(0px)',
                                }}
                              />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT STICKY SUMMARY SIDEBAR (4 cols) */}
            <aside className="lg:col-span-4 lg:sticky lg:top-24">
              <div className="syb-panel p-6 space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-2xl text-ink">Summary</h3>
                  <span className="font-mono text-xs text-ink-muted">03/03</span>
                </div>

                {/* Dynamic Mini Mesh Tile mirroring active capability */}
                <div
                  className={`rounded-[20px] p-5 text-white overflow-hidden syb-tile-dots ${activeTier.tileClass}`}
                >
                  <div className="relative z-10 space-y-4">
                    <div>
                      <div className="font-heading text-xl text-white">{activeTier.name}</div>
                      <p className="text-xs text-white/80 mt-1 line-clamp-2">
                        {activeTier.description}
                      </p>
                    </div>
                    <div className="flex items-baseline justify-end gap-1">
                      <span className="font-heading text-2xl tabular-nums">{activeTier.stat}</span>
                      <span className="text-xs text-white/75">{activeTier.unit}</span>
                    </div>
                  </div>
                </div>

                {/* Itemized Spec Rows */}
                <div className="divide-y divide-black/10 text-sm">
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-ink-muted">+ Database engine</span>
                    <span className="font-medium text-ink">PostgreSQL 18</span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-ink-muted">+ Authentication</span>
                    <span className="font-medium text-ink">HttpOnly JWT</span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-ink-muted">+ Active modules</span>
                    <span className="font-medium text-ink tabular-nums">
                      {activeModuleCount} / {ARCHITECTURE_MODULES.length} enabled
                    </span>
                  </div>
                </div>

                <div className="pt-2 space-y-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-ink-muted">Live monitoring cost</span>
                    <span className="font-heading text-3xl text-ink tabular-nums">Free</span>
                  </div>

                  <ActionPill
                    variant="orange"
                    className="w-full justify-start"
                    onClick={() => navigate(isAuthenticated ? '/dashboard' : '/register')}
                  >
                    {isAuthenticated ? 'Open workspace' : 'Create free account'}
                  </ActionPill>

                  <p className="text-xs text-ink-muted leading-relaxed">
                    Runs directly on your NestJS backend and local PostgreSQL instance. No third-party
                    SaaS keys required.
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 6: FAQ ACCORDIONS + STICKY QUICK-START ASIDE (#F5F5F5)    */}
      {/* ================================================================= */}
      <section id="faq" className="halftone-paper-surface py-12 sm:py-20">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Grouped FAQ Panels (8 cols) */}
          <div className="lg:col-span-8 space-y-5">
            {FAQ_GROUPS.map((group) => (
              <div key={group.category} className="syb-panel py-7 px-6 sm:px-10">
                <p className="text-sm text-ink-muted font-medium mb-4">{group.category}</p>
                <div className="divide-y divide-black/15">
                  {group.items.map((item, idx) => {
                    const key = `${group.category}-${idx}`;
                    const isOpen = openFaq === key;
                    return (
                      <div key={key} className="py-4 first:pt-2 last:pb-1">
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isOpen ? '' : key)}
                          aria-expanded={isOpen}
                          className="w-full flex items-center justify-between gap-4 text-left text-[16px] sm:text-[17px] font-medium tracking-[-0.02em] text-ink hover:text-accent transition-colors"
                        >
                          <span>{item.q}</span>
                          <ChevronDown
                            className={`w-5 h-5 shrink-0 text-ink transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-accent' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <p className="pt-3 pr-8 text-[15px] leading-relaxed text-ink-muted">
                            {item.a}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Right Sticky Quick-Start Aside (4 cols) */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24">
            <div className="syb-panel p-7 sm:p-8 space-y-6">
              <div className="flex items-center -space-x-2">
                <span className="w-11 h-11 rounded-full bg-accent text-white inline-flex items-center justify-center ring-2 ring-white font-heading text-sm">
                  WW
                </span>
                <span className="w-11 h-11 rounded-full bg-ink text-white inline-flex items-center justify-center ring-2 ring-white font-mono text-xs">
                  1m
                </span>
              </div>

              <h3 className="font-heading text-3xl sm:text-[38px] leading-[1.04] tracking-[-0.05em]">
                <span className="text-ink">Ready to monitor?</span>{' '}
                <span className="text-ink-muted">Go live now.</span>
              </h3>

              <ActionPill
                variant="orange"
                subtitle="Takes less than 30 seconds"
                onClick={() => navigate(isAuthenticated ? '/dashboard' : '/register')}
              >
                {isAuthenticated ? 'Open dashboard' : 'Create account'}
              </ActionPill>

              <div className="pt-4 border-t border-black/15 space-y-3">
                <p className="text-sm font-medium text-ink">Already have an account?</p>
                <ActionPill
                  variant="lightOutline"
                  onClick={() => navigate(isAuthenticated ? '/targets' : '/login')}
                >
                  {isAuthenticated ? 'Manage targets' : 'Sign in'}
                </ActionPill>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 7: EDITORIAL FOOTER + INTERNATIONAL ORANGE TICKER BAND    */}
      {/* ================================================================= */}
      <footer className="halftone-paper-surface pt-16 sm:pt-24">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-10 pb-16 sm:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-end">
          {/* Left Pitch + Dual Pill CTAs */}
          <div className="lg:col-span-7 space-y-7">
            <h2 className="font-heading text-4xl sm:text-[48px] leading-[1.03] tracking-[-0.05em]">
              <span className="text-ink-muted">This is only the end of the page.</span>{' '}
              <span className="text-ink block">Watch every endpoint live.</span>
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <ActionPill
                variant="orange"
                subtitle="PostgreSQL + NestJS"
                onClick={() => navigate(isAuthenticated ? '/dashboard' : '/register')}
              >
                {isAuthenticated ? 'Open dashboard' : 'Start monitoring'}
              </ActionPill>
              <ActionPill
                variant="lightOutline"
                onClick={() => navigate(isAuthenticated ? '/incidents' : '/login')}
              >
                {isAuthenticated ? 'View incidents' : 'Sign in'}
              </ActionPill>
            </div>
          </div>

          {/* Right Links + Dark Glass Stack Pill */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-10">
            <div className="grid grid-cols-2 gap-8 text-[15px]">
              <div className="space-y-2.5">
                <p className="text-ink-muted font-medium">Explore</p>
                <ul className="space-y-1.5 text-ink">
                  <li>
                    <a href="#approach" className="hover:text-accent transition-colors">
                      Architecture
                    </a>
                  </li>
                  <li>
                    <a href="#process" className="hover:text-accent transition-colors">
                      1-Min Cycle
                    </a>
                  </li>
                  <li>
                    <a href="#capabilities" className="hover:text-accent transition-colors">
                      Capabilities
                    </a>
                  </li>
                  <li>
                    <a href="#faq" className="hover:text-accent transition-colors">
                      FAQ
                    </a>
                  </li>
                </ul>
              </div>
              <div className="space-y-2.5 text-right">
                <p className="text-ink-muted font-medium">Workspace</p>
                <ul className="space-y-1.5 text-ink">
                  <li>
                    <Link to="/dashboard" className="hover:text-accent transition-colors">
                      Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link to="/targets" className="hover:text-accent transition-colors">
                      Targets
                    </Link>
                  </li>
                  <li>
                    <Link to="/incidents" className="hover:text-accent transition-colors">
                      Incidents
                    </Link>
                  </li>
                  <li>
                    <Link to="/login" className="hover:text-accent transition-colors">
                      Sign In
                    </Link>
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="h-11 px-5 rounded-full bg-black/60 backdrop-blur-md text-white font-mono text-xs inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#4ADE80]" />
                REACT · NESTJS · POSTGRESQL
              </span>
              <span className="w-11 h-11 rounded-full bg-ink text-white inline-flex items-center justify-center">
                <WebWatchLogo size={20} showWordmark={false} inverted />
              </span>
            </div>
          </div>
        </div>

        {/* Full-Width International Orange Footer Band (Sybiosme signature) */}
        <div className="bg-accent text-white py-3">
          <div className="max-w-[1440px] mx-auto px-5 sm:px-10 flex flex-col sm:flex-row items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider">
            <span>© WEBWATCH 2026 | WEBSITE &amp; API MONITORING SYSTEM</span>
            <span>UTC {utcTime} · 1-MIN SCHEDULER READY</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function formatUtcClock() {
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
