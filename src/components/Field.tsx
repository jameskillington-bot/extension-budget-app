import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Pencil } from './icons';

/**
 * Manual inputs look manual: white field on the beige surface, a visible border,
 * an inset shadow, a pencil glyph and a one-line helper. There are no save
 * buttons anywhere — typing debounces at 600ms, selects and toggles commit
 * immediately.
 */

const DEBOUNCE_MS = 600;

function useDebouncedCommit<T>(value: T, commit: (next: T) => void, delay = DEBOUNCE_MS) {
  const [local, setLocal] = useState<T>(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);

  // Adopt external changes only when the user is not mid-edit.
  useEffect(() => {
    if (!dirty.current) setLocal(value);
  }, [value]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const onChange = (next: T) => {
    dirty.current = true;
    setLocal(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      dirty.current = false;
      commit(next);
    }, delay);
  };

  const flush = () => {
    if (!dirty.current) return;
    if (timer.current) clearTimeout(timer.current);
    dirty.current = false;
    commit(local);
  };

  return { local, onChange, flush };
}

interface Wrap {
  label: string;
  help?: string;
  children: ReactNode;
  htmlFor?: string;
}

function FieldWrap({ label, help, children, htmlFor }: Wrap) {
  return (
    <label className="field" htmlFor={htmlFor}>
      <span className="field-label">
        <Pencil />
        {label}
      </span>
      {children}
      {help && <span className="field-help">{help}</span>}
    </label>
  );
}

export function TextField({
  label,
  help,
  value,
  onCommit,
  placeholder,
}: {
  label: string;
  help?: string;
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
}) {
  const id = useId();
  const { local, onChange, flush } = useDebouncedCommit(value ?? '', onCommit);
  return (
    <FieldWrap label={label} help={help} htmlFor={id}>
      <input
        id={id}
        className="field-input"
        type="text"
        value={local}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={flush}
      />
    </FieldWrap>
  );
}

export function MoneyField({
  label,
  help,
  value,
  onCommit,
  compact,
}: {
  label: string;
  help?: string;
  value: number;
  onCommit: (v: number) => void;
  compact?: boolean;
}) {
  const id = useId();
  const { local, onChange, flush } = useDebouncedCommit(String(value ?? 0), (raw) => {
    const parsed = Number(String(raw).replace(/[^0-9.-]/g, ''));
    onCommit(Number.isFinite(parsed) ? parsed : 0);
  });

  const input = (
    <input
      id={id}
      className={compact ? 'field-inline num' : 'field-input num'}
      type="text"
      inputMode="decimal"
      value={local}
      onChange={(e) => onChange(e.target.value)}
      onBlur={flush}
      aria-label={label}
    />
  );

  if (compact) return input;
  return (
    <FieldWrap label={label} help={help} htmlFor={id}>
      {input}
    </FieldWrap>
  );
}

export function NumberField({
  label,
  help,
  value,
  onCommit,
  step = 'any',
  suffix,
}: {
  label: string;
  help?: string;
  value: number;
  onCommit: (v: number) => void;
  step?: string;
  suffix?: string;
}) {
  const id = useId();
  const { local, onChange, flush } = useDebouncedCommit(String(value ?? 0), (raw) => {
    const parsed = Number(raw);
    onCommit(Number.isFinite(parsed) ? parsed : 0);
  });
  return (
    <FieldWrap label={suffix ? `${label} (${suffix})` : label} help={help} htmlFor={id}>
      <input
        id={id}
        className="field-input num"
        type="number"
        inputMode="decimal"
        step={step}
        value={local}
        onChange={(e) => onChange(e.target.value)}
        onBlur={flush}
      />
    </FieldWrap>
  );
}

/** Selects commit immediately — there is nothing to debounce. */
export function SelectField<T extends string>({
  label,
  help,
  value,
  options,
  onCommit,
  compact,
}: {
  label: string;
  help?: string;
  value: T;
  options: { value: T; label: string }[];
  onCommit: (v: T) => void;
  compact?: boolean;
}) {
  const id = useId();
  const select = (
    <select
      id={id}
      className={compact ? 'field-inline' : undefined}
      value={value}
      onChange={(e) => onCommit(e.target.value as T)}
      aria-label={label}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  if (compact) return select;
  return (
    <FieldWrap label={label} help={help} htmlFor={id}>
      {select}
    </FieldWrap>
  );
}

export function DateField({
  label,
  help,
  value,
  onCommit,
}: {
  label: string;
  help?: string;
  value: string | null;
  onCommit: (v: string) => void;
}) {
  const id = useId();
  return (
    <FieldWrap label={label} help={help} htmlFor={id}>
      <input
        id={id}
        className="field-input"
        type="date"
        value={value ?? ''}
        onChange={(e) => onCommit(e.target.value)}
      />
    </FieldWrap>
  );
}

export function ToggleField({
  label,
  help,
  value,
  onCommit,
}: {
  label: string;
  help?: string;
  value: boolean;
  onCommit: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span className="inline-between">
        <span className="field-label" style={{ marginBottom: 0 }}>
          <Pencil />
          {label}
        </span>
        <input
          id={id}
          type="checkbox"
          checked={value}
          onChange={(e) => onCommit(e.target.checked)}
          style={{ width: 44, height: 28 }}
        />
      </span>
      {help && <span className="field-help">{help}</span>}
    </label>
  );
}
