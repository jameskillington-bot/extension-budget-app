/** Display helpers. Everything is en-GB and GBP. */

/** £1,250 — pence only when the value actually has them. */
export function money(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  const hasPence = Math.abs(Math.round(n * 100) % 100) > 0;
  return n.toLocaleString('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: hasPence ? 2 : 0,
    maximumFractionDigits: hasPence ? 2 : 0,
  });
}

/** Compact form for chart axes: £67.8k, £940 */
export function moneyShort(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) return `${value < 0 ? '-' : ''}£${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `£${Math.round(value)}`;
}

export function pct(value: number, dp = 0): string {
  return `${(value * 100).toFixed(dp)}%`;
}

/** '2026-11-01' → '1 Nov 2026' */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** '2026-11' → 'Nov 2026' */
export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** '2026-11' → 'Nov' — for tight chart axes. */
export function monthShort(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', {
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Local calendar date, not UTC — a UK user just past midnight is on the new day. */
export function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function timeOfDay(date: Date): string {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
