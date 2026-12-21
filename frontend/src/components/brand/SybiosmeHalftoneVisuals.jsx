import { useEffect, useRef } from 'react';

/**
 * 1) Full-bleed animated halftone dot-matrix 3D sphere / signal crescent
 * rendered over the Sybiosme #6A6A6A graphite hero background.
 */
export function HalftoneHeroSphere() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (timeSec) => {
      ctx.clearRect(0, 0, width, height);
      if (width < 20 || height < 20) return;

      const spacing = width < 768 ? 10 : 9.5;
      const cx = width * 0.42;
      const cy = height * 0.43;
      const radius = Math.min(width, height) * (width < 768 ? 0.34 : 0.36);

      // Gentle orbiting directional light vector creating Sybiosme's signature bright halftone crescent
      const angle = reducedMotion ? 0.55 : 0.55 + Math.sin(timeSec * 0.45) * 0.32;
      const lx = Math.cos(angle) * 0.72;
      const ly = -0.42 + Math.sin(timeSec * 0.35) * (reducedMotion ? 0 : 0.14);
      const lz = 0.56;

      // Secondary counter-rim arc for depth
      const r2x = -0.68;
      const r2y = 0.48;
      const r2z = 0.38;

      const startX = Math.max(0, Math.floor((cx - radius * 1.15) / spacing) * spacing);
      const endX = Math.min(width, cx + radius * 1.15);
      const startY = Math.max(0, Math.floor((cy - radius * 1.15) / spacing) * spacing);
      const endY = Math.min(height, cy + radius * 1.15);

      for (let y = startY; y <= endY; y += spacing) {
        for (let x = startX; x <= endX; x += spacing) {
          const dx = (x - cx) / radius;
          const dy = (y - cy) / radius;
          const distSq = dx * dx + dy * dy;
          if (distSq > 1.0) continue;

          const dz = Math.sqrt(Math.max(0, 1.0 - distSq));

          // Crescent specular & edge-lit bands mimicking the Sybiosme 3D glass torus/sphere
          const ndotl = dx * lx + dy * ly + dz * lz;
          const rim = Math.pow(1 - dz, 1.5);
          const wave = Math.sin(dx * 3.8 - dy * 2.6 + (reducedMotion ? 0.4 : timeSec * 0.65));

          let intensity = 0;
          // Bright sweeping upper-right crescent
          if (ndotl > 0.22 && rim > 0.12) {
            intensity += Math.pow((ndotl - 0.22) / 0.78, 1.55) * (0.45 + rim * 1.15);
          }
          // Subtle inner caustic streak
          if (wave > 0.55 && ndotl > 0.05) {
            intensity += Math.pow((wave - 0.55) / 0.45, 1.8) * 0.62;
          }
          // Soft lower-left secondary reflection
          const ndot2 = dx * r2x + dy * r2y + dz * r2z;
          if (ndot2 > 0.48 && rim > 0.28) {
            intensity += Math.pow((ndot2 - 0.48) / 0.52, 2.0) * 0.48;
          }

          if (intensity < 0.06) continue;
          const clamped = Math.min(1, intensity);
          const dotR = 0.9 + clamped * (spacing * 0.34);

          ctx.fillStyle = `rgba(255, 255, 255, ${(0.18 + clamped * 0.82).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    resize();
    window.addEventListener('resize', resize);

    if (reducedMotion) {
      draw(0);
    } else {
      const start = performance.now();
      const tick = (now) => {
        draw((now - start) / 1000);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none"
    />
  );
}

/**
 * 2) Animated dot-matrix chart wells inside the dark #141414 Bento Grid cards.
 * Variants: 'bars' | 'matrix' | 'equalizer' | 'arrow'
 */
export function HalftoneBentoCanvas({ variant = 'bars' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;

    const draw = (t) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = rect.width;
      const h = rect.height;
      if (w < 10 || h < 10) return;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cols = 18;
      const rows = 11;
      const padX = w * 0.12;
      const padY = h * 0.16;
      const stepX = (w - padX * 2) / (cols - 1);
      const stepY = (h - padY * 2) / (rows - 1);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = padX + c * stepX;
          const y = padY + r * stepY;
          let level = 0.08; // faint background grid dot

          if (variant === 'bars') {
            // Rising latency histogram bars (every 2nd column)
            if (c % 2 === 1 && c >= 1 && c <= 15) {
              const barIdx = (c - 1) / 2;
              const baseH = 0.25 + (barIdx / 7) * 0.62;
              const pulse = reducedMotion ? 0 : Math.sin(t * 2.1 + barIdx * 0.7) * 0.1;
              const rowFromBottom = (rows - 1 - r) / (rows - 1);
              if (rowFromBottom <= baseH + pulse) {
                level = 0.55 + (rowFromBottom / Math.max(0.1, baseH + pulse)) * 0.45;
              }
            }
          } else if (variant === 'matrix') {
            // Scheduled 5-minute periodic falling probe pulses
            if (c % 3 === 1) {
              const phase = reducedMotion ? 0.5 : (t * 0.65 + c * 0.17) % 1;
              const headRow = phase * (rows + 2);
              const dist = headRow - r;
              if (dist >= 0 && dist < 4.5) {
                level = 1 - dist / 4.5;
              } else if (r >= rows - 2) {
                level = 0.7;
              }
            }
          } else if (variant === 'equalizer') {
            // Incident heartbeat blocks pulsing cleanly across 3 horizontal tracks
            const track = r === 2 || r === 5 || r === 8;
            if (track) {
              const wavePos = reducedMotion ? 9 : ((t * 5.2 + r * 2.4) % (cols + 4)) - 2;
              const d = Math.abs(c - wavePos);
              level = d < 2.2 ? 1.0 - d * 0.22 : 0.28;
            }
          } else if (variant === 'arrow') {
            // Progressive pinned-DNS shield gate bars + vertical target barrier
            const centerR = (rows - 1) / 2;
            const inBar = Math.abs(r - centerR) <= 2.2 && c >= 2 && c <= 12 && c % 2 === 0;
            const inBarrier = c === 14 && Math.abs(r - centerR) <= 4;
            if (inBar) {
              const sweep = reducedMotion ? 1 : 0.55 + 0.45 * Math.sin(t * 2.8 - c * 0.45);
              level = sweep;
            } else if (inBarrier) {
              level = 0.95;
            }
          }

          const radius = level > 0.2 ? 1.1 + level * 1.9 : 0.85;
          const isOrangeAccent = variant === 'equalizer' && level > 0.88 && r === 5;
          ctx.fillStyle = isOrangeAccent
            ? `rgba(254, 71, 1, ${Math.min(1, level).toFixed(2)})`
            : `rgba(255, 255, 255, ${Math.min(1, level).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    if (reducedMotion) {
      draw(0);
    } else {
      const start = performance.now();
      const tick = (now) => {
        draw((now - start) / 1000);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [variant]);

  return <canvas ref={canvasRef} aria-hidden="true" className="w-full h-full block" />;
}

/**
 * 3) Vertical halftone waveform ruler driven strictly by scroll progress [0..1].
 * 100% deterministic & reversible scrolling down and up.
 */
export function HalftoneTimelineCanvas({ progress = 0 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = rect.width;
    const h = rect.height;
    if (w < 10 || h < 10) return;

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const rows = 36;
    const maxCols = 22;
    const topPad = 24;
    const bottomPad = 24;
    const rowStep = (h - topPad - bottomPad) / (rows - 1);
    const colStep = Math.min(9.5, (w - 32) / maxCols);
    const startX = 16;

    // Active focus row slides vertically in exact sync with scroll progress [0..1]
    const focusRow = 4 + progress * (rows - 9);

    for (let r = 0; r < rows; r++) {
      const y = topPad + r * rowStep;
      const dist = Math.abs(r - focusRow);
      const envelope = Math.exp(-(dist * dist) / 36);
      const isMilestone = r === 5 || r === 14 || r === 23 || r === 31;

      const activeDots = isMilestone
        ? Math.round(11 + envelope * 10)
        : Math.round(4 + envelope * 11 + Math.sin(r * 0.7 + progress * 4) * 1.5);

      for (let c = 0; c < activeDots; c++) {
        const x = startX + c * colStep;
        const fade = 1 - (c / Math.max(1, activeDots)) * 0.35;
        const alpha = Math.max(0.18, Math.min(1, (0.28 + envelope * 0.72) * fade));
        const dotR = isMilestone
          ? 1.5 + envelope * 1.2
          : 1.0 + envelope * 1.65;

        const highlightOrange = dist < 1.2 && c < 3;
        ctx.fillStyle = highlightOrange
          ? `rgba(254, 71, 1, ${alpha.toFixed(2)})`
          : `rgba(255, 255, 255, ${alpha.toFixed(2)})`;

        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [progress]);

  return <canvas ref={canvasRef} aria-hidden="true" className="w-full h-full block" />;
}
