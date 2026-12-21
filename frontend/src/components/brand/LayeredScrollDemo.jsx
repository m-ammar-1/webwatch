import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Illustrative demonstration endpoints (clearly labelled as an illustrative product demo)
const DEMO_ENDPOINTS = [
  { label: 'example.com', code: '200 OK', ms: 118, up: true, rx: 0.22, ry: 0.30 },
  { label: 'api.portal.edu', code: '200 OK', ms: 142, up: true, rx: 0.78, ry: 0.28 },
  { label: 'docs.demo.dev', code: '200 OK', ms: 94, up: true, rx: 0.79, ry: 0.72 },
  { label: 'shop.demo.dev', code: '502', ms: 412, up: false, rx: 0.22, ry: 0.74 },
  { label: 'auth.demo.dev', code: '200 OK', ms: 156, up: true, rx: 0.50, ry: 0.16 },
];

const DEMO_WAVE = [126, 134, 118, 142, 129, 115, 138, 122, 186, 131, 124, 118];

function getStageNarrative(p) {
  if (p < 0.25) {
    return {
      chip: '01 / 04 · ENDPOINT REGISTERED',
      phase: 'PHASE 01 · 0% – 25%',
      heading: 'REGISTER YOUR TARGETS',
      copy: 'Add any public HTTP or HTTPS endpoint. WebWatch validates syntax, verifies DNS against SSRF rules, and queues it into the five-minute scheduler.',
      mode: 'QUEUED',
      signals: '0 / 5',
      latency: '—',
      health: 'STANDBY',
    };
  }
  if (p < 0.55) {
    const activeN = Math.min(5, Math.floor(((p - 0.25) / 0.3) * 5) + 1);
    return {
      chip: '02 / 04 · SIGNALS TRAVELLING',
      phase: 'PHASE 02 · 25% – 55%',
      heading: 'NETWORK SIGNALS DEPLOY',
      copy: 'Every five minutes, the NestJS backend dispatches lightweight HEAD probes (with GET fallback) across isolated batches under a hard 10-second deadline.',
      mode: 'PROBING',
      signals: `${activeN} / 5`,
      latency: 'MEASURING...',
      health: 'IN PROGRESS',
    };
  }
  if (p < 0.8) {
    return {
      chip: '03 / 04 · RESPONSES & INCIDENTS',
      phase: 'PHASE 03 · 55% – 80%',
      heading: 'LATENCY & STATUS RECORDED',
      copy: 'Operational endpoints confirm with HTTP 200 and millisecond latency. Failing services automatically open one deduplicated incident in PostgreSQL.',
      mode: 'RECORDED UTC',
      signals: '5 / 5',
      latency: '128 ms',
      health: '4 UP · 1 DOWN',
    };
  }
  return {
    chip: '04 / 04 · LIVE SYSTEM HEALTH',
    phase: 'PHASE 04 · 80% – 100%',
    heading: 'UPTIME & HEALTH CLARITY',
    copy: 'Stored monitoring checks synthesize into real 24h, 7d, and 30d uptime percentages and response-time waveforms. Scroll up to reverse smoothly.',
    mode: 'SYNCHRONIZED',
    signals: '5 / 5',
    latency: '128 ms AVG',
    health: '99.94% HEALTHY',
  };
}

/**
 * Centerpiece GSAP ScrollTrigger reversible product demonstration.
 * Strictly deterministic: scrolling down advances 0% -> 100%, scrolling up
 * reverses 100% -> 0% frame-for-frame with zero autonomous drift.
 * Automatically switches to a lightweight 4-step static layout on mobile or reduced-motion.
 */
export default function LayeredScrollDemo() {
  const sectionRef = useRef(null);
  const canvasRef = useRef(null);
  const probeCardRef = useRef(null);
  const incidentCardRef = useRef(null);
  const healthCardRef = useRef(null);
  const triggerRef = useRef(null);
  const progressRef = useRef(0);

  const [hud, setHud] = useState(() => ({
    progress: 0,
    direction: 0,
    ...getStageNarrative(0),
  }));

  useEffect(() => {
    const drawFrame = (p) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle architectural dot grid
      ctx.fillStyle = '#D2DCDF';
      for (let gx = 28; gx < w; gx += 32) {
        for (let gy = 28; gy < h; gy += 32) {
          ctx.fillRect(gx, gy, 1.4, 1.4);
        }
      }

      const activateT = smoothstep(0.18, 0.34, p);
      const travelT = smoothstep(0.25, 0.56, p);
      const verifyT = smoothstep(0.54, 0.74, p);
      const morphT = smoothstep(0.76, 0.96, p);

      const cx = lerp(w * 0.5, w * 0.14, morphT);
      const cy = lerp(h * 0.5, h * 0.22, morphT);

      // Concentric calibration rings
      const ringAlpha = (0.55 + activateT * 0.35) * (1 - morphT * 0.9);
      if (ringAlpha > 0.02) {
        [60, 120, 180].forEach((r, idx) => {
          ctx.beginPath();
          ctx.arc(cx, cy, r * (0.88 + activateT * 0.12), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(165, 188, 191, ${ringAlpha * (1 - idx * 0.2)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        });

        // Deterministic scroll-controlled sweep arm
        const angle = -Math.PI / 2 + p * Math.PI * 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle) * 180, cy + Math.sin(angle) * 180);
        ctx.strokeStyle = `rgba(62, 111, 103, ${activateT * 0.55 * (1 - morphT)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Endpoints morph cleanly from Radial Constellation -> Horizontal Health Rows
      DEMO_ENDPOINTS.forEach((ep, i) => {
        const netX = w * ep.rx;
        const netY = h * ep.ry;
        const rowX = w * 0.08;
        const rowY = h * (0.42 + i * 0.105);

        const nx = lerp(netX, rowX, morphT);
        const ny = lerp(netY, rowY, morphT);

        if (morphT < 0.9) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(nx, ny);
          ctx.strokeStyle = `rgba(145, 168, 172, ${(0.45 + travelT * 0.4) * (1 - morphT)})`;
          ctx.lineWidth = 1.25;
          ctx.stroke();

          const stagger = i * 0.05;
          const pktT = clamp((travelT - stagger) / (1 - stagger * 0.6), 0, 1);
          if (pktT > 0.01 && pktT < 0.99 && morphT < 0.45) {
            const px = lerp(cx, nx, pktT);
            const py = lerp(cy, ny, pktT);
            ctx.beginPath();
            ctx.arc(px, py, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#3E6F67';
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }

        const nodeColor =
          verifyT > 0.12 ? (ep.up ? '#1F7A5C' : '#C93B4B') : '#92A8AC';
        ctx.beginPath();
        ctx.arc(nx, ny, lerp(7, 5, morphT), 0, Math.PI * 2);
        ctx.fillStyle = nodeColor;
        ctx.fill();

        if (verifyT > 0.08 && morphT < 0.72) {
          ctx.beginPath();
          ctx.arc(nx, ny, 7 + verifyT * 8, 0, Math.PI * 2);
          ctx.strokeStyle = ep.up
            ? `rgba(31, 122, 92, ${0.35 * verifyT * (1 - morphT)})`
            : `rgba(201, 59, 75, ${0.42 * verifyT * (1 - morphT)})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        const lx = lerp(nx + (ep.rx > 0.5 ? -108 : 14), nx + 14, morphT);
        const ly = lerp(ny - 8, ny + 4, morphT);
        ctx.font = '600 12px "IBM Plex Mono", Consolas, monospace';
        ctx.fillStyle = '#121D1F';
        ctx.fillText(ep.label, lx, ly);

        if (verifyT > 0.15) {
          ctx.fillStyle = ep.up
            ? `rgba(21, 89, 67, ${verifyT})`
            : `rgba(143, 33, 47, ${verifyT})`;
          ctx.fillText(
            `${ep.code} · ${ep.ms}ms`,
            lerp(lx, w * 0.28, morphT),
            lerp(ly + 16, ny + 4, morphT),
          );
        }
      });

      // Central Core Hub
      const coreR = lerp(24, 14, morphT);
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = activateT > 0.2 ? '#3E6F67' : '#B4C4C7';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, lerp(6.5, 4.5, morphT), 0, Math.PI * 2);
      ctx.fillStyle = activateT > 0.2 ? '#121D1F' : '#92A8AC';
      ctx.fill();

      // Act IV Health & Waveform Instrument inside Stage
      if (morphT > 0.04) {
        ctx.save();
        ctx.globalAlpha = morphT;

        ctx.font = '900 15px "Arial Black", Arial, sans-serif';
        ctx.fillStyle = '#121D1F';
        ctx.fillText('SYSTEM HEALTH OVERVIEW', w * 0.19, h * 0.24);

        const chX = w * 0.48;
        const chY = h * 0.38;
        const chW = w * 0.46;
        const chH = h * 0.48;

        ctx.fillStyle = '#F2F5F6';
        ctx.strokeStyle = '#D2DCDF';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(chX, chY, chW, chH, 10);
        ctx.fill();
        ctx.stroke();

        ctx.font = '600 11px "IBM Plex Mono", Consolas, monospace';
        ctx.fillStyle = '#4A5F63';
        ctx.fillText('RESPONSE TIME (MS)', chX + 16, chY + 24);
        ctx.fillStyle = '#1F7A5C';
        ctx.fillText('24H LIVE', chX + chW - 72, chY + 24);

        [0.36, 0.62, 0.85].forEach((f) => {
          const gy = chY + chH * f;
          ctx.beginPath();
          ctx.setLineDash([3, 4]);
          ctx.moveTo(chX + 16, gy);
          ctx.lineTo(chX + chW - 16, gy);
          ctx.strokeStyle = '#D2DCDF';
          ctx.stroke();
          ctx.setLineDash([]);
        });

        const padX = 18;
        const innerW = chW - padX * 2;
        const baseY = chY + chH - 22;
        const maxIdx = Math.max(1, Math.floor(morphT * (DEMO_WAVE.length - 1)));

        ctx.beginPath();
        for (let i = 0; i <= maxIdx; i++) {
          const px = chX + padX + (i / (DEMO_WAVE.length - 1)) * innerW;
          const py = baseY - ((DEMO_WAVE[i] - 90) / 115) * (chH - 64);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = '#3E6F67';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        const lx = chX + padX + (maxIdx / (DEMO_WAVE.length - 1)) * innerW;
        const ly = baseY - ((DEMO_WAVE[maxIdx] - 90) / 115) * (chH - 64);
        ctx.beginPath();
        ctx.arc(lx, ly, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#121D1F';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.restore();
      }
    };

    const updateLayeredCards = (p) => {
      if (probeCardRef.current) {
        const probeIn = smoothstep(0.24, 0.34, p);
        const probeOut = 1 - smoothstep(0.72, 0.82, p);
        probeCardRef.current.style.opacity = (probeIn * probeOut).toFixed(3);
        probeCardRef.current.style.transform = `translateY(${lerp(14, 0, probeIn) - (1 - probeOut) * 10}px)`;
      }
      if (incidentCardRef.current) {
        const incIn = smoothstep(0.58, 0.68, p);
        const incOut = 1 - smoothstep(0.84, 0.92, p);
        incidentCardRef.current.style.opacity = (incIn * incOut).toFixed(3);
        incidentCardRef.current.style.transform = `translateY(${lerp(16, 0, incIn)}px)`;
      }
      if (healthCardRef.current) {
        const healthIn = smoothstep(0.8, 0.92, p);
        healthCardRef.current.style.opacity = healthIn.toFixed(3);
        healthCardRef.current.style.transform = `translateY(${lerp(-10, 0, healthIn)}px)`;
      }
    };

    const mm = gsap.matchMedia();

    mm.add('(min-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
      drawFrame(0);
      updateLayeredCards(0);

      const st = ScrollTrigger.create({
        trigger: sectionRef.current,
        start: 'top 64px',
        end: '+=2200',
        pin: true,
        scrub: 0.35,
        anticipatePin: 1,
        onUpdate: (self) => {
          const p = self.progress;
          progressRef.current = p;
          drawFrame(p);
          updateLayeredCards(p);
          setHud({
            progress: p,
            direction: self.direction,
            ...getStageNarrative(p),
          });
        },
      });
      triggerRef.current = st;

      const onResize = () => {
        drawFrame(progressRef.current);
        ScrollTrigger.refresh();
      };
      window.addEventListener('resize', onResize);

      return () => {
        window.removeEventListener('resize', onResize);
        st.kill();
        triggerRef.current = null;
      };
    });

    return () => mm.revert();
  }, []);

  const jumpToProgress = (targetProgress) => {
    const st = triggerRef.current;
    if (!st) return;
    const y = st.start + targetProgress * (st.end - st.start);
    window.scrollTo({ top: y, behavior: 'smooth' });
  };

  return (
    <section id="product-demo" ref={sectionRef} className="bg-cloud border-b border-mist">
      {/* Desktop & Tablet Pinned GSAP ScrollTrigger Stage */}
      <div className="hidden md:flex flex-col justify-between min-h-[calc(100vh-64px)] max-h-[820px]">
        {/* Top Scrub Telemetry Strip */}
        <div className="max-w-7xl mx-auto w-full px-6 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3 border-b border-mist">
          <div className="flex items-center gap-3 font-mono text-xs">
            <span className="px-2.5 py-1 rounded bg-white border border-mist text-sage-deep font-semibold uppercase">
              {hud.chip}
            </span>
            <span className="text-ink-secondary font-medium">
              {hud.direction === 1
                ? '↓ ADVANCING FORWARD'
                : hud.direction === -1
                  ? '↑ REVERSING SMOOTHLY'
                  : 'SCROLL DOWN OR UP TO SCRUB'}
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs text-ink-secondary">
            <span>
              SEQUENCE <strong className="text-ink">{Math.round(hud.progress * 100)}%</strong>
            </span>
            <div className="w-28 h-1.5 bg-mist rounded-full overflow-hidden">
              <div
                className="h-full bg-sage"
                style={{ width: `${Math.round(hud.progress * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Center Split Demonstration Area */}
        <div className="max-w-7xl mx-auto w-full px-6 py-4 flex-1 grid grid-cols-12 gap-6 items-center min-h-0">
          <div className="col-span-4 space-y-5">
            <div className="font-mono text-xs uppercase tracking-widest text-sage">{hud.phase}</div>
            <h2 className="font-heading text-3xl xl:text-[34px] leading-[1.02] tracking-[-0.03em] uppercase text-ink">
              {hud.heading}
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">{hud.copy}</p>

            <div className="bg-white rounded-xl border border-mist p-4 space-y-2.5 font-mono text-xs">
              <div className="flex items-center justify-between text-ink-muted pb-2 border-b border-cloud">
                <span>ILLUSTRATIVE DEMO</span>
                <span className="text-sage-deep font-semibold">{hud.mode}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">NETWORK SIGNALS</span>
                <span className="text-ink font-semibold">{hud.signals}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-secondary">AVG LATENCY</span>
                <span className="text-sage-deep font-semibold text-right">{hud.latency}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-secondary">SYSTEM HEALTH</span>
                <span className="text-ink font-semibold text-right">{hud.health}</span>
              </div>
            </div>
          </div>

          {/* Large Framed White Demonstration Viewport */}
          <div className="col-span-8 h-[460px] bg-white rounded-2xl border border-mist shadow-stage relative overflow-hidden flex flex-col">
            <div className="h-10 px-4 bg-canvas border-b border-mist flex items-center justify-between font-mono text-xs text-ink-muted shrink-0">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-mist" />
                <span className="w-2.5 h-2.5 rounded-full bg-mist" />
                <span className="w-2.5 h-2.5 rounded-full bg-mist" />
                <span className="ml-2 text-ink font-medium">webwatch / monitoring-sequence</span>
              </div>
              <span>GSAP SCROLLTRIGGER · ILLUSTRATIVE</span>
            </div>

            <div className="relative flex-1 min-h-0">
              <canvas ref={canvasRef} className="w-full h-full block" />

              <div
                ref={probeCardRef}
                className="absolute top-4 left-4 bg-white border border-mist rounded-lg px-3.5 py-2.5 shadow-float font-mono text-xs pointer-events-none"
                style={{ opacity: 0 }}
              >
                <div className="text-ink-muted text-[11px] uppercase">Active HTTP Probe</div>
                <div className="text-ink font-semibold mt-0.5">HEAD https://example.com</div>
                <div className="text-sage-deep mt-0.5">DNS Pinned · 10s Hard Deadline</div>
              </div>

              <div
                ref={incidentCardRef}
                className="absolute bottom-4 right-4 bg-white border border-statusDown-border border-l-4 border-l-statusDown-dot rounded-lg px-3.5 py-2.5 shadow-float font-mono text-xs pointer-events-none"
                style={{ opacity: 0 }}
              >
                <div className="text-statusDown-ink font-semibold">
                  ● INCIDENT OPENED AUTOMATICALLY
                </div>
                <div className="text-ink mt-0.5">shop.demo.dev · HTTP 502 · 412ms</div>
                <div className="text-ink-muted mt-0.5">Deduplicated in PostgreSQL</div>
              </div>

              <div
                ref={healthCardRef}
                className="hidden lg:block absolute top-4 right-4 bg-ink text-white rounded-lg px-4 py-2.5 shadow-float font-mono text-xs pointer-events-none"
                style={{ opacity: 0 }}
              >
                <div className="text-[#A8C4BE] text-[11px] uppercase">24h Sampled Uptime</div>
                <div className="flex items-baseline gap-2.5 mt-0.5">
                  <span className="font-heading text-xl text-white">99.94%</span>
                  <span className="text-[#9ED4C2]">128 ms avg</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Scrub Checkpoints */}
        <div className="max-w-7xl mx-auto w-full px-6 pb-4 pt-2 border-t border-mist flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
          <span className="text-ink-secondary">
            Scroll smoothly down or up, or jump to inspect any checkpoint:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {[
              ['0% · Registered', 0.02],
              ['40% · Probing', 0.4],
              ['68% · Verified', 0.68],
              ['100% · Health', 0.98],
            ].map(([label, val]) => (
              <button
                key={label}
                type="button"
                onClick={() => jumpToProgress(val)}
                className="px-2.5 py-1 rounded-full bg-white border border-mist text-ink hover:border-sage transition-colors"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile & Reduced-Motion Lightweight Static Sequence */}
      <div className="md:hidden max-w-3xl mx-auto px-6 py-12 space-y-5">
        <div className="font-mono text-xs uppercase tracking-widest text-sage-deep">
          How WebWatch Monitors Every 5 Minutes
        </div>
        <h2 className="font-heading text-3xl uppercase text-ink">
          FROM REGISTRATION TO LIVE HEALTH.
        </h2>
        <div className="space-y-3">
          {[
            ['01 · REGISTER', 'URL syntax and DNS resolution are verified against SSRF rules before saving.'],
            ['02 · PROBE', 'NestJS cron runs HEAD (with GET fallback) every 5 minutes under a hard 10s deadline.'],
            ['03 · RECORD', 'Saves HTTP status, millisecond latency, and UTC timestamp while managing incidents.'],
            ['04 · VISUALIZE', 'Calculates 24h, 7d, and 30d uptime and response-time curves from PostgreSQL.'],
          ].map(([title, desc]) => (
            <div key={title} className="p-4 rounded-xl bg-white border border-mist">
              <div className="font-mono text-xs font-semibold text-sage-deep">{title}</div>
              <p className="text-sm text-ink-secondary mt-1">{desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
