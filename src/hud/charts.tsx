import { useEffect, useRef, type ReactNode } from 'react';
import { TARGET_MS } from './stats';

const LINE = '#7cc4ff';
const DIM = 'rgba(110,175,240,0.22)';
const WARN = '#ffb454';

export function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-head">
        <h2>{title}</h2>
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

/** A scrolling seismograph of a 0-to-1 level, read every other frame. */
export function Trace({ read, color = LINE, label }: { read: () => number; color?: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const readRef = useRef(read);
  readRef.current = read;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const count = 150;
    const samples = new Float32Array(count);
    let head = 0;
    let frame = 0;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      frame += 1;
      if (frame % 2 === 0) {
        const level = Math.min(1, Math.max(0, readRef.current()));
        samples[head] = level * (head % 2 ? 1 : -1) * (0.5 + Math.random() * 0.5);
        head = (head + 1) % count;
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(90,160,230,0.13)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0.5; x <= w; x += 14) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0.5; y <= h; y += 11) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 0; i < count; i += 1) {
        const x = (i / (count - 1)) * w;
        const y = h / 2 - samples[(head + i) % count] * (h / 2 - 2);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [color]);

  return <canvas ref={ref} className="trace" role="img" aria-label={label} />;
}

type Series = { name: string; values: Array<number | null>; color: string };

/** Response time per turn. Gaps (turns that never reached audio) break the line. */
export function LineChart({ series, label }: { series: Series[]; label: string }) {
  const W = 230;
  const H = 82;
  const left = 30;
  const bottom = 13;
  const top = 6;
  const right = 6;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const max = Math.ceil((Math.max(TARGET_MS, ...all) * 1.15) / 500) * 500;
  const n = Math.max(2, ...series.map((s) => s.values.length));
  const x = (i: number) => left + (i / (n - 1)) * (W - left - right);
  const y = (v: number) => top + (1 - v / max) * (H - top - bottom);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={label}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={left} x2={W - right} y1={y(max * f)} y2={y(max * f)} stroke={DIM} />
          <text x={left - 4} y={y(max * f) + 3} textAnchor="end" className="tick">
            {Math.round(max * f)}
          </text>
        </g>
      ))}
      <line x1={left} x2={W - right} y1={y(TARGET_MS)} y2={y(TARGET_MS)} stroke={WARN} strokeDasharray="4 3" opacity="0.8" />
      {series.map((s) => {
        let d = '';
        let pen = false;
        s.values.forEach((v, i) => {
          if (v === null) pen = false;
          else {
            d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
            pen = true;
          }
        });
        return (
          <g key={s.name}>
            <path d={d} fill="none" stroke={s.color} strokeWidth="1.4" />
            {s.values.map((v, i) => (v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r="2.2" fill={s.color} />))}
          </g>
        );
      })}
    </svg>
  );
}

/** Bars from index lateFrom onward are drawn amber: those answers missed the target. */
export function Histogram({ values, labels, lateFrom, label }: { values: number[]; labels: string[]; lateFrom: number; label: string }) {
  const W = 230;
  const H = 82;
  const max = Math.max(1, ...values);
  const bw = (W - 12) / values.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={label}>
      <line x1="6" x2={W - 6} y1={H - 14} y2={H - 14} stroke={DIM} />
      {values.map((v, i) => {
        const h = (v / max) * (H - 30);
        const late = i >= lateFrom;
        return (
          <g key={labels[i]}>
            <rect x={6 + i * bw + 5} y={H - 14 - h} width={bw - 10} height={h} fill={late ? WARN : LINE} opacity="0.75" />
            <text x={6 + i * bw + bw / 2} y={H - 3} textAnchor="middle" className="tick">
              {labels[i]}
            </text>
            {v > 0 && (
              <text x={6 + i * bw + bw / 2} y={H - 18 - h} textAnchor="middle" className="tick bright">
                {v}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Half-dial for one response-time number; amber past the target. */
export function Gauge({ value, max, label }: { value: number | null; max: number; label: string }) {
  const r = 34;
  const cx = 45;
  const cy = 44;
  const f = value === null ? 0 : Math.min(1, value / max);
  const point = (frac: number, radius: number) => {
    const a = Math.PI * (1 - frac);
    return [cx + Math.cos(a) * radius, cy - Math.sin(a) * radius];
  };
  const [ex, ey] = point(f, r);
  const [nx, ny] = point(f, r - 9);
  const [tx, ty] = point(TARGET_MS / max, r + 5);
  const late = value !== null && value > TARGET_MS;
  return (
    <svg viewBox="0 0 90 66" className="gauge" role="img" aria-label={`${label}: ${value === null ? 'no data' : `${value} milliseconds`}`}>
      <path d={`M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke={DIM} strokeWidth="5" />
      {value !== null && (
        <path d={`M${cx - r} ${cy}A${r} ${r} 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`} fill="none" stroke={late ? WARN : LINE} strokeWidth="5" />
      )}
      <circle cx={tx} cy={ty} r="1.8" fill={WARN} />
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#dff2ff" strokeWidth="1.5" />
      <circle cx={cx} cy={cy} r="2.5" fill="#dff2ff" />
      <text x={cx} y={cy + 11} textAnchor="middle" className="gauge-value">
        {value === null ? '--' : value}
      </text>
      <text x={cx} y={cy + 20} textAnchor="middle" className="tick">
        {label}
      </text>
    </svg>
  );
}

/** One bar per recent turn, tallest at the slowest; amber when over the target. */
export function Bars({ values, slots = 18, label }: { values: number[]; slots?: number; label: string }) {
  const recent = values.slice(-slots);
  const max = Math.max(TARGET_MS * 1.5, ...recent);
  return (
    <div className="bars" role="img" aria-label={label}>
      {Array.from({ length: slots }, (_, i) => {
        const v = recent[i];
        return (
          <span
            key={i}
            style={{
              height: v === undefined ? '4%' : `${Math.max(8, (v / max) * 100)}%`,
              background: v === undefined ? DIM : v > TARGET_MS ? WARN : LINE,
            }}
          />
        );
      })}
    </div>
  );
}

export function Meter({ pct, tone = 'line' }: { pct: number | null; tone?: 'line' | 'warn' | 'ok' }) {
  return (
    <div className={`meter ${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? 0}>
      <span style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%` }} />
    </div>
  );
}
