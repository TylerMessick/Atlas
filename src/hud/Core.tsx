import { useEffect, useRef, useState } from 'react';

export type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';
export interface Signals {
  mic(): number;
  voice(): number;
}

// Where the globe sits inside the figure artwork, as fractions of the image box.
const GLOBE = { cx: 0.5, cy: 0.2764, r: 0.3947 };
// Width over height of the artwork file.
const ART_RATIO = 380 / 615;
const TONE: Record<Phase, [number, number, number]> = {
  idle: [96, 160, 225],
  listening: [120, 222, 255],
  thinking: [255, 190, 100],
  speaking: [226, 246, 255],
};
const LABEL: Record<Phase, string> = {
  idle: 'Standing by',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
};

/**
 * The centrepiece: Atlas holding the globe. The globe is the assistant.
 * Tap it to start or stop; its rim, rings and core move with whoever is talking.
 */
export function Core(props: {
  phase: Phase;
  signals: Signals;
  onToggle(): void;
  partial: string;
  caption: string;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;
  const [hit, setHit] = useState({ left: 0, top: 0, size: 0 });

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext('2d');
    const st = stage.current;
    const img = art.current;
    if (!cv || !ctx || !st || !img) return;

    let geo = { w: 0, h: 0, gx: 0, gy: 0, gr: 0, fx: 0, fy: 0, fr: 0 };
    const measure = () => {
      const s = st.getBoundingClientRect();
      const box = img.getBoundingClientRect();
      // The artwork is letterboxed inside its element (object-fit: contain); find the drawn rectangle.
      let w = box.width;
      let h = box.height;
      if (w / h > ART_RATIO) w = h * ART_RATIO;
      else h = w / ART_RATIO;
      const left = box.left - s.left + (box.width - w) / 2;
      const top = box.top - s.top + (box.height - h) / 2;
      const gx = left + w * GLOBE.cx;
      const gy = top + h * GLOBE.cy;
      const gr = w * GLOBE.r;
      geo = {
        w: s.width,
        h: s.height,
        gx,
        gy,
        gr,
        fx: gx,
        fy: top + h * 0.53,
        // The side ticks reach a little past the ring, so leave them room inside the stage instead of letting the edge cut them.
        fr: Math.min(s.width * 0.46, h * 0.47),
      };
      setHit({ left: gx - gr, top: gy - gr, size: gr * 2 });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(st);
    img.addEventListener('load', measure);
    measure();

    let raf = 0;
    let level = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const { phase, signals } = live.current;
      const t = (now - t0) / 1000;
      const target = phase === 'speaking' ? signals.voice() : phase === 'listening' ? signals.mic() : 0;
      level += (target - level) * 0.25;
      const [r, g, b] = TONE[phase];
      const ink = (alpha: number) => `rgba(${r},${g},${b},${alpha})`;
      const blue = (alpha: number) => `rgba(110,180,245,${alpha})`;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(geo.w * dpr) || cv.height !== Math.round(geo.h * dpr)) {
        cv.width = Math.round(geo.w * dpr);
        cv.height = Math.round(geo.h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, geo.w, geo.h);
      if (!geo.gr) return;
      const { gx, gy, gr, fx, fy, fr } = geo;

      // Targeting rings behind the figure.
      ctx.lineWidth = 1;
      ctx.strokeStyle = blue(0.32);
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = blue(0.18);
      ctx.setLineDash([3, 7]);
      ctx.beginPath();
      ctx.arc(fx, fy, fr * 0.88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = blue(0.4);
      ctx.beginPath();
      for (let i = 0; i < 72; i += 1) {
        const a = (i / 72) * Math.PI * 2 + t * 0.05;
        const inner = fr * (i % 6 === 0 ? 0.93 : 0.96);
        ctx.moveTo(fx + Math.cos(a) * inner, fy + Math.sin(a) * inner);
        ctx.lineTo(fx + Math.cos(a) * fr, fy + Math.sin(a) * fr);
      }
      ctx.moveTo(fx - fr * 1.06, fy);
      ctx.lineTo(fx - fr * 0.7, fy);
      ctx.moveTo(fx + fr * 0.7, fy);
      ctx.lineTo(fx + fr * 1.06, fy);
      ctx.stroke();
      // Two arcs that counter-rotate, like the load arrows in the reference.
      ctx.strokeStyle = blue(0.55);
      ctx.lineWidth = 1.5;
      for (const dir of [1, -1]) {
        const a = dir * t * 0.22 + (dir > 0 ? 0 : Math.PI);
        ctx.beginPath();
        ctx.arc(fx, fy, fr * 0.8, a, a + 0.55);
        ctx.stroke();
      }

      ctx.globalCompositeOperation = 'lighter';
      // Core glow breathes on its own and swells with the voice.
      const breath = 0.5 + 0.5 * Math.sin(t * 1.6);
      const glow = ctx.createRadialGradient(gx, gy, gr * 0.15, gx, gy, gr * 1.45);
      glow.addColorStop(0, ink(0.1 + 0.3 * level + 0.05 * breath));
      glow.addColorStop(0.7, ink(0.05 + 0.12 * level));
      glow.addColorStop(1, ink(0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(gx, gy, gr * 1.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = 1.2 + level * 2;
      ctx.strokeStyle = ink(0.55 + 0.45 * level);
      ctx.beginPath();
      ctx.arc(gx, gy, gr * 1.005, 0, Math.PI * 2);
      ctx.stroke();

      // A meridian sweeping across gives the still map a sense of turning.
      ctx.lineWidth = 1;
      for (const phaseShift of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
        const c = Math.cos(t * 0.5 + phaseShift);
        ctx.strokeStyle = ink(0.1 + 0.22 * Math.abs(c));
        ctx.beginPath();
        ctx.ellipse(gx, gy, Math.max(0.5, gr * Math.abs(c)), gr, 0, c > 0 ? -Math.PI / 2 : Math.PI / 2, c > 0 ? Math.PI / 2 : (3 * Math.PI) / 2);
        ctx.stroke();
      }

      // Orbits with a satellite each.
      const orbits = [
        { tilt: -0.42, speed: 0.55, ry: 0.3 },
        { tilt: 0.5, speed: -0.4, ry: 0.36 },
        { tilt: 0.05, speed: 0.75, ry: 0.22 },
      ];
      for (const o of orbits) {
        ctx.strokeStyle = ink(0.28);
        ctx.beginPath();
        ctx.ellipse(gx, gy, gr * 1.2, gr * o.ry, o.tilt, 0, Math.PI * 2);
        ctx.stroke();
        const a = t * o.speed;
        const ox = Math.cos(a) * gr * 1.2;
        const oy = Math.sin(a) * gr * o.ry;
        ctx.fillStyle = ink(0.95);
        ctx.beginPath();
        ctx.arc(gx + ox * Math.cos(o.tilt) - oy * Math.sin(o.tilt), gy + ox * Math.sin(o.tilt) + oy * Math.cos(o.tilt), 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rim spectrum: the voice made visible.
      const bars = 96;
      ctx.lineWidth = Math.max(1.5, (gr * 2 * Math.PI) / bars / 3);
      ctx.strokeStyle = ink(0.85);
      ctx.beginPath();
      for (let i = 0; i < bars; i += 1) {
        const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
        const wobble = 0.5 + 0.5 * Math.sin(i * 0.9 + t * 9) * Math.sin(i * 0.37 - t * 5);
        const len = gr * (0.015 + level * 0.24 * wobble + (phase === 'idle' ? 0.012 * breath : 0));
        ctx.moveTo(gx + Math.cos(a) * gr * 1.05, gy + Math.sin(a) * gr * 1.05);
        ctx.lineTo(gx + Math.cos(a) * (gr * 1.05 + len), gy + Math.sin(a) * (gr * 1.05 + len));
      }
      ctx.stroke();

      if (phase === 'thinking') {
        ctx.lineWidth = 3;
        ctx.strokeStyle = ink(0.9);
        ctx.beginPath();
        ctx.arc(gx, gy, gr * 1.1, t * 4, t * 4 + 1.1);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(gx, gy, gr * 1.1, t * 4 + Math.PI, t * 4 + Math.PI + 1.1);
        ctx.stroke();
      }

      if (phase === 'speaking' || phase === 'listening') {
        // Waveform across the equator, clipped to the globe.
        ctx.save();
        ctx.beginPath();
        ctx.arc(gx, gy, gr * 0.97, 0, Math.PI * 2);
        ctx.clip();
        ctx.lineWidth = 2;
        ctx.strokeStyle = ink(0.9);
        ctx.beginPath();
        for (let i = 0; i <= 80; i += 1) {
          const u = i / 80;
          const envelope = Math.sin(u * Math.PI);
          const y = Math.sin(u * 26 + t * 14) * Math.sin(u * 7 - t * 6) * level * gr * 0.34 * envelope;
          const px = gx - gr + u * gr * 2;
          if (i) ctx.lineTo(px, gy + y);
          else ctx.moveTo(px, gy + y);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      img.removeEventListener('load', measure);
    };
  }, []);

  const { phase, partial, caption, onToggle } = props;
  return (
    <div className={`core phase-${phase}`}>
      <div className="core-stage" ref={stage}>
        <img ref={art} className="core-art" src="/atlas-core.avif" alt="Atlas kneeling, holding the globe on his shoulders" draggable={false} />
        <canvas ref={canvas} className="core-fx" aria-hidden="true" />
        <button
          type="button"
          className="globe-hit"
          style={{ left: hit.left, top: hit.top, width: hit.size, height: hit.size }}
          onClick={onToggle}
          aria-label={phase === 'idle' ? 'Start talking to Atlas' : 'Stop Atlas'}
        >
          {phase === 'idle' && <span className="globe-cta">Tap to wake</span>}
        </button>
      </div>
      <div className="core-readout" aria-live="polite">
        <div className="core-phase">
          <i aria-hidden="true" /> {LABEL[phase]}
        </div>
        <p className="core-said">{partial ? partial : ' '}</p>
        <p className="core-caption">{caption || (phase === 'idle' ? 'Tap the globe, then talk.' : ' ')}</p>
      </div>
    </div>
  );
}
