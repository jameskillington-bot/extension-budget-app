import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Close } from './icons';
import { timeOfDay } from '../lib/format';
import type { SaveState } from '../hooks/useDataset';
import type { BudgetStatus, InvoiceStatus } from '../types';

/**
 * Derived values render as plain text with a dotted underline and explain
 * themselves on tap. Nothing here is editable — that is the whole point of the
 * visual distinction against the pencil-marked fields.
 */
export function Derived({
  children,
  label,
  formula,
}: {
  children: ReactNode;
  label: string;
  formula: string;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const t = setTimeout(() => document.addEventListener('click', close, { once: true }), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('click', close);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        className="derived"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`${label} — derived value, tap to see how it is calculated`}
      >
        {children}
      </button>
      {open && (
        <div className="tooltip" role="status">
          <strong>{label}</strong>
          <code>{formula}</code>
        </div>
      )}
    </>
  );
}

export function Stat({
  label,
  value,
  note,
  hero,
  small,
  tone,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  hero?: boolean;
  small?: boolean;
  tone?: 'positive' | 'warn' | 'critical';
}) {
  const colour =
    tone === 'positive'
      ? 'var(--positive)'
      : tone === 'warn'
        ? 'var(--warn)'
        : tone === 'critical'
          ? 'var(--critical)'
          : undefined;
  return (
    <div className={`stat${hero ? ' hero' : ''}`}>
      <div className="stat-label">{label}</div>
      <div className={`stat-value money${small ? ' sm' : ''}`} style={{ color: colour }}>
        {value}
      </div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  );
}

const BUDGET_LABELS: Record<BudgetStatus, string> = {
  PAID: 'Paid',
  CONFIRMED: 'Confirmed',
  ESTIMATE: 'Estimate',
  TBC: 'TBC — unpriced',
  DESCOPED: 'Descoped',
};

const INVOICE_LABELS: Record<InvoiceStatus, string> = {
  OPEN: 'Open',
  PART_PAID: 'Part paid',
  PAID: 'Paid',
  DISPUTED: 'Disputed',
};

export function StatusPill({ status }: { status: BudgetStatus | InvoiceStatus }) {
  const label = (BUDGET_LABELS as Record<string, string>)[status] ?? INVOICE_LABELS[status as InvoiceStatus];
  return <span className={`pill ${status.toLowerCase()}`}>{label}</span>;
}

export function Sheet({
  title,
  onClose,
  children,
  action,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  action?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <>
      <div className="sheet-scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grabber" />
        <div className="sheet-head">
          <h3>{title}</h3>
          <div className="row-right">
            {action}
            <button className="btn btn-icon quiet" onClick={onClose} aria-label="Close">
              <Close />
            </button>
          </div>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>
  );
}

/** "Saving…" → "Saved 09:41". There are no save buttons anywhere in the app. */
export function SaveStatus({ state }: { state: SaveState }) {
  const [visible, setVisible] = useState(state);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setVisible(state);
    if (state.phase === 'saved') {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setVisible({ phase: 'idle' }), 4000);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state]);

  if (visible.phase === 'idle') return <span className="savestate" />;
  if (visible.phase === 'saving')
    return (
      <span className="savestate saving">
        <span className="spinner" />
        Saving…
      </span>
    );
  if (visible.phase === 'error')
    return <span className="savestate error">Not saved — {visible.message}</span>;
  return (
    <span className="savestate">
      <Check size={12} />
      Saved {timeOfDay(visible.at)}
    </span>
  );
}

export function ScreenHead({
  title,
  sub,
  right,
}: {
  title: string;
  sub?: ReactNode;
  right?: ReactNode;
}) {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <header className={`screen-head${stuck ? ' stuck' : ''}`}>
      <div className="head-row">
        <div>
          <h1>{title}</h1>
          {sub && <p className="sub">{sub}</p>}
        </div>
        {right}
      </div>
    </header>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
