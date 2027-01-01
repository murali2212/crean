import type React from 'react';
import type { ReactNode } from 'react';

// Small shared pieces. One line-icon set, stroke 2, 24px grid.
const paths: Record<string, ReactNode> = {
  play: <path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  bell: <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  image: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></>,
  render: <path d="M4 7h16M4 12h16M4 17h10M19 15v6M16 18h6" />,
  more: <><circle cx="5" cy="12" r="1.9" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.9" fill="currentColor" stroke="none" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.01" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />
};

export function Icon({ name, size = 17 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

/** Props that make a non-button element (a table row) work with Enter and Space like a button. */
export const pressable = (fn: () => void) => ({
  tabIndex: 0,
  onClick: fn,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } }
});

export type Tone = 'live' | 'ok' | 'bad' | 'grey' | 'brand';
export const Chip = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={'chip ' + tone}>{children}</span>;
export const Sim = () => <span className="sim">Simulated</span>;

export const Bar = ({ pct, red }: { pct: number; red?: boolean }) => (
  <div className={'bar' + (red ? ' red' : '')} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ width: pct + '%' }} />
  </div>
);

export const Switch = ({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) => (
  <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={onChange} />
);

export function Panel({ span, title, note, action, children }: { span: number; title?: string; note?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={'panel span-' + span}>
      {(title || action) && (
        <div className="panel-head">
          {title && <h2>{title}</h2>}
          {note && <span className="note">{note}</span>}
          <span className="spacer" />
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Tiles({ cols = 2, items }: { cols?: number; items: { label: string; value: string; sub?: string }[] }) {
  return (
    <div className="tiles" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items.map((t) => (
        <div className="tile" key={t.label}>
          <div className="label">{t.label}</div>
          <div className="value">{t.value}</div>
          {t.sub && <div className="sub">{t.sub}</div>}
        </div>
      ))}
    </div>
  );
}

export function statusTone(status: string): Tone {
  if (status === 'Rendering' || status === 'Uploading') return 'live';
  if (status === 'Done' || status === 'Downloaded' || status === 'Available') return 'ok';
  if (status === 'Failed') return 'bad';
  return 'grey';
}
