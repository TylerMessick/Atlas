import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface TabDef<T extends string> {
  id: T;
  label: string;
  icon: ReactNode;
}

const icon = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/** Line icons for the views, drawn to sit beside the tab labels. */
export const TAB_ICONS = {
  atlas: icon(
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c3.2 3 3.2 14 0 17M12 3.5c-3.2 3-3.2 14 0 17" />
    </>,
  ),
  connections: icon(
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="M8.3 10.9l7.4-3.8M8.3 13.1l7.4 3.8" />
    </>,
  ),
  memory: icon(
    <>
      <rect x="7" y="7" width="10" height="10" rx="1" />
      <path d="M10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5" />
    </>,
  ),
  cost: icon(
    <>
      <path d="M4 16a8 8 0 1 1 16 0" />
      <path d="M12 16l4.2-5.2M4 20h16" />
    </>,
  ),
  system: icon(
    <>
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="17" r="2" />
    </>,
  ),
};

/**
 * The view switcher. A bar of light sits under the open tab and glides to the
 * one he taps; it is measured from the buttons, so it follows wrapping and resizing.
 */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: Array<TabDef<T>>; value: T; onChange(id: T): void }) {
  const nav = useRef<HTMLElement>(null);
  const [glide, setGlide] = useState<{ x: number; y: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const on = nav.current?.querySelector<HTMLElement>('button[aria-pressed="true"]');
      if (on) setGlide({ x: on.offsetLeft, y: on.offsetTop + on.offsetHeight, w: on.offsetWidth });
    };
    place();
    const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    if (nav.current) watcher?.observe(nav.current);
    // The labels change width once the display font arrives.
    void document.fonts?.ready.then(place);
    return () => watcher?.disconnect();
  }, [value, tabs.length]);

  return (
    <nav className="tabs" aria-label="Views" ref={nav}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" className={value === tab.id ? 'on' : ''} aria-pressed={value === tab.id} onClick={() => onChange(tab.id)}>
          {tab.icon}
          <span>{tab.label}</span>
        </button>
      ))}
      {glide && <span className="tab-glide" aria-hidden="true" style={{ transform: `translate(${glide.x}px, ${glide.y}px)`, width: glide.w }} />}
    </nav>
  );
}
