import type { ReactNode } from 'react';

export function Panel({ title, children, className = '', action, id }: { title: string; children: ReactNode; className?: string; action?: ReactNode; id?: string }) {
  return (
    <section className={`panel ${className}`} id={id}>
      <header className="panel-head">
        <h2>{title}</h2>
        {action}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

export function Meter({ pct, tone = 'line' }: { pct: number | null; tone?: 'line' | 'warn' | 'ok' }) {
  return (
    <div className={`meter ${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? 0}>
      <span style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%` }} />
    </div>
  );
}
