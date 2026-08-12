/**
 * Every financial rule in the app lives here as a pure function.
 * Nothing in this file touches Supabase, React or the DOM, so all of it is
 * unit-testable against the seeded position (see calculations.test.ts).
 *
 * All money is GBP, VAT-inclusive. There is no VAT split anywhere.
 */

import type {
  Alert,
  BudgetLine,
  CashflowEvent,
  Contract,
  Dataset,
  Invoice,
  InvoiceStatus,
  Payment,
  PhasingRow,
  Settings,
} from '../types';
import { money, monthLabel, shortDate } from './format';

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

/** Money is held to the penny; this keeps float drift out of the totals. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function sum(values: number[]): number {
  return round2(values.reduce((a, b) => a + b, 0));
}

export function num(value: string | undefined | null, fallback = 0): number {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 'YYYY-MM-DD' → 'YYYY-MM'. Dates are compared as strings throughout: they are
 *  all ISO, so lexical order is chronological and no timezone can shift a day. */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function monthStart(key: string): string {
  return `${key}-01`;
}

/** Inclusive list of month keys from `from` to `to`. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  while (`${y}-${String(m).padStart(2, '0')}` <= to) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Budget totals                                                       */
/* ------------------------------------------------------------------ */

export interface BudgetTotals {
  /** Every line except DESCOPED. */
  total: number;
  paid: number;
  outstanding: number;
  outstandingCash: number;
  outstandingCard: number;
  descoped: number;
  savings: number;
  /** TBC lines carry £0 — they are unpriced, not free. */
  tbcCount: number;
  tbcLines: BudgetLine[];
}

export const isDescoped = (l: BudgetLine) => l.status === 'DESCOPED';
export const isPaid = (l: BudgetLine) => l.status === 'PAID';
export const isOutstanding = (l: BudgetLine) => !isPaid(l) && !isDescoped(l);

export function budgetTotals(lines: BudgetLine[]): BudgetTotals {
  const live = lines.filter((l) => !isDescoped(l));
  const outstanding = live.filter(isOutstanding);
  const tbcLines = lines.filter((l) => l.status === 'TBC');
  return {
    total: sum(live.map((l) => l.amount)),
    paid: sum(live.filter(isPaid).map((l) => l.amount)),
    outstanding: sum(outstanding.map((l) => l.amount)),
    outstandingCash: sum(outstanding.filter((l) => l.payment_method === 'CASH').map((l) => l.amount)),
    outstandingCard: sum(outstanding.filter((l) => l.payment_method === 'CC').map((l) => l.amount)),
    descoped: sum(lines.filter(isDescoped).map((l) => l.amount)),
    savings: sum(lines.map((l) => l.saving)),
    tbcCount: tbcLines.length,
    tbcLines,
  };
}

/** Grouped by category, in the seeded sort order, with per-group running totals. */
export interface CategoryTotal {
  category: string;
  lines: BudgetLine[];
  total: number;
  paid: number;
  outstanding: number;
}

export function byCategory(lines: BudgetLine[]): CategoryTotal[] {
  const groups = new Map<string, BudgetLine[]>();
  for (const line of [...lines].sort((a, b) => a.sort_order - b.sort_order)) {
    const key = line.category || 'Uncategorised';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(line);
  }
  return [...groups.entries()].map(([category, groupLines]) => {
    const live = groupLines.filter((l) => !isDescoped(l));
    return {
      category,
      lines: groupLines,
      total: sum(live.map((l) => l.amount)),
      paid: sum(live.filter(isPaid).map((l) => l.amount)),
      outstanding: sum(live.filter(isOutstanding).map((l) => l.amount)),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Contracts, invoices, payments                                       */
/* ------------------------------------------------------------------ */

export function paymentsForInvoice(invoiceRef: string, payments: Payment[]): Payment[] {
  return payments.filter((p) => p.invoice_ref === invoiceRef);
}

export function paidOnInvoice(invoiceRef: string, payments: Payment[]): number {
  return sum(paymentsForInvoice(invoiceRef, payments).map((p) => p.amount));
}

/**
 * Invoice status is derived on write, never typed in:
 *   0 → OPEN, part → PART_PAID, at or over the invoice amount → PAID.
 * DISPUTED is the one status a human sets by hand, so it is preserved.
 */
export function deriveInvoiceStatus(
  amount: number,
  paidTotal: number,
  current?: InvoiceStatus,
): InvoiceStatus {
  if (current === 'DISPUTED') return 'DISPUTED';
  if (paidTotal <= 0) return 'OPEN';
  if (paidTotal < amount) return 'PART_PAID';
  return 'PAID';
}

export interface ContractDrawdown {
  contract: Contract;
  invoices: Invoice[];
  invoiced: number;
  /** contract_value − invoices raised. Never entered by hand. */
  remaining: number;
  pctDrawn: number;
  overdrawn: boolean;
}

export function contractDrawdown(contract: Contract, invoices: Invoice[]): ContractDrawdown {
  const own = invoices.filter((i) => i.contract_ref === contract.contract_ref);
  const invoiced = sum(own.map((i) => i.amount));
  return {
    contract,
    invoices: own.sort((a, b) => a.invoice_date.localeCompare(b.invoice_date)),
    invoiced,
    remaining: round2(contract.contract_value - invoiced),
    pctDrawn: contract.contract_value > 0 ? invoiced / contract.contract_value : 0,
    overdrawn: invoiced > contract.contract_value,
  };
}

export function allDrawdowns(contracts: Contract[], invoices: Invoice[]): ContractDrawdown[] {
  return contracts.map((c) => contractDrawdown(c, invoices));
}

/**
 * Finds the budget line that *is* a contract's remaining balance rather than a
 * commitment of its own — `Main build` against DUR-MAIN, `Skylight` against
 * DUR-SKY, and so on.
 *
 * It is the one outstanding line carrying exactly what is left on the contract.
 * Where a contract is split into specific priced items instead — Stone plus
 * Installation on LG-EXTRA — no single line carries the balance, so nothing is
 * treated as a remainder and both stay editable by hand.
 *
 * These lines are never typed in: raising an invoice reduces them, which is
 * what keeps the budget total steady as a contract is drawn down.
 */
export function remainderLineFor(
  contractRef: string,
  contracts: Contract[],
  budgetLines: BudgetLine[],
  invoices: Invoice[],
): BudgetLine | null {
  const contract = contracts.find((c) => c.contract_ref === contractRef);
  if (!contract) return null;
  const remaining = contractDrawdown(contract, invoices).remaining;
  if (remaining <= 0) return null;
  const matches = budgetLines.filter(
    (l) => l.contract_ref === contractRef && isOutstanding(l) && Math.abs(l.amount - remaining) < 0.01,
  );
  // Two lines both equal to the balance would be ambiguous — leave them alone.
  return matches.length === 1 ? matches[0] : null;
}

export interface InvoiceRaisePlan {
  /** The remainder line to reduce, and what it becomes. */
  reduce: { id: string; amount: number } | null;
  /** The budget line standing in for the newly committed cost. */
  addLine: Partial<BudgetLine> | null;
}

/**
 * What raising an invoice does to the budget, as data rather than side effects.
 *
 * Two things happen at once: the contract's remaining balance shrinks, and that
 * slice of it becomes a committed cost in its own right. Netting to zero is the
 * point — the project total must not move just because an invoice was raised.
 *
 * `invoices` must be the list as it stood *before* this invoice, so the
 * remainder line is still recognisable.
 */
export function planInvoiceRaise(
  invoice: Pick<Invoice, 'invoice_ref' | 'contract_ref' | 'supplier' | 'description' | 'amount' | 'payment_method'>,
  contracts: Contract[],
  budgetLines: BudgetLine[],
  invoices: Invoice[],
): InvoiceRaisePlan {
  const empty: InvoiceRaisePlan = { reduce: null, addLine: null };
  if (!invoice.contract_ref) return empty;

  const remainder = remainderLineFor(invoice.contract_ref, contracts, budgetLines, invoices);
  if (!remainder) return empty;

  return {
    reduce: { id: remainder.id, amount: Math.max(0, round2(remainder.amount - invoice.amount)) },
    addLine: {
      item: invoice.description || `${invoice.supplier} ${invoice.invoice_ref}`,
      supplier: invoice.supplier,
      notes: `Raised against ${invoice.contract_ref}`,
      category: remainder.category,
      payment_method: invoice.payment_method,
      amount: invoice.amount,
      status: 'CONFIRMED',
      contract_ref: invoice.contract_ref,
      reference: invoice.invoice_ref,
      sort_order: Math.max(0, ...budgetLines.map((l) => l.sort_order)) + 1,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Bank balance                                                        */
/* ------------------------------------------------------------------ */

export interface BalancePosition {
  openingBalance: number;
  openingDate: string;
  /** Opening balance rolled forward to `asOf`. */
  derived: number;
  cashOut: number;
  eventsIn: number;
  eventsOut: number;
}

/**
 * Current balance = opening balance
 *                 + IN events − OUT events   (in scope, after the opening date, up to today)
 *                 − CASH payments            (after the opening date, up to today)
 *
 * Card spend deliberately does not appear here: it lands on the balance only
 * when the settlement events fall due. See cardPosition().
 */
export function deriveBalance(d: Dataset, asOf: string): BalancePosition {
  const openingBalance = num(d.settings.opening_balance);
  const openingDate = d.settings.opening_balance_date ?? asOf;

  const inWindow = (date: string) => date > openingDate && date <= asOf;

  const cashOut = sum(
    d.payments.filter((p) => p.payment_method === 'CASH' && inWindow(p.payment_date)).map((p) => p.amount),
  );
  const live = d.cashflowEvents.filter((e) => e.in_scope_2026 && inWindow(e.event_date));
  const eventsIn = sum(live.filter((e) => e.direction === 'IN').map((e) => e.amount));
  const eventsOut = sum(live.filter((e) => e.direction === 'OUT').map((e) => e.amount));

  return {
    openingBalance,
    openingDate,
    derived: round2(openingBalance + eventsIn - eventsOut - cashOut),
    cashOut,
    eventsIn,
    eventsOut,
  };
}

export interface CardPosition {
  /** Already spent on a card and sitting on a statement, unsettled. */
  accrued: number;
  /** Outstanding budget lines still to be put on a card. */
  upcoming: number;
  /** The settlement events that will clear it against the bank. */
  settlementsScheduled: number;
  settlementDates: string[];
}

/**
 * Card spend is a timing rule, not a label. Purchases are recorded either as
 * CC budget lines (appliances, AV — no invoice behind them) or as CC payments
 * against an invoice. The two are disjoint, so adding them cannot double-count.
 */
export function cardPosition(d: Dataset, asOf: string): CardPosition {
  const accruedLines = d.budgetLines.filter(
    (l) => l.payment_method === 'CC' && l.status === 'PAID' && !l.contract_ref,
  );
  const accruedPayments = d.payments.filter((p) => p.payment_method === 'CC' && p.payment_date <= asOf);
  const settlements = d.cashflowEvents.filter(
    (e) => e.in_scope_2026 && e.direction === 'OUT' && e.category === 'Credit card',
  );
  return {
    accrued: sum([...accruedLines.map((l) => l.amount), ...accruedPayments.map((p) => p.amount)]),
    upcoming: sum(
      d.budgetLines.filter((l) => l.payment_method === 'CC' && isOutstanding(l)).map((l) => l.amount),
    ),
    settlementsScheduled: sum(settlements.map((e) => e.amount)),
    settlementDates: [...new Set(settlements.map((e) => e.event_date))].sort(),
  };
}

/* ------------------------------------------------------------------ */
/* Phasing                                                             */
/* ------------------------------------------------------------------ */

/**
 * Drops phasing months that are now in the past and re-weights what is left
 * pro-rata, so outstanding spend is never lost when a month rolls by.
 * The seeded July 30% is already historic — its weight moves into Aug–Dec.
 */
export function reweightPhasing(phasing: PhasingRow[], fromMonth: string): PhasingRow[] {
  const future = phasing
    .filter((p) => monthKey(p.month) >= fromMonth)
    .sort((a, b) => a.month.localeCompare(b.month));
  const total = future.reduce((a, p) => a + p.pct_of_outstanding, 0);
  if (total <= 0) return future.map((p) => ({ ...p, pct_of_outstanding: 0 }));
  return future.map((p) => ({ ...p, pct_of_outstanding: p.pct_of_outstanding / total }));
}

/** Phasing percentages are user-editable and are always shown against this. */
export function phasingTotal(phasing: PhasingRow[]): number {
  return phasing.reduce((a, p) => a + p.pct_of_outstanding, 0);
}

/* ------------------------------------------------------------------ */
/* Forward projection                                                  */
/* ------------------------------------------------------------------ */

export interface MonthProjection {
  month: string;
  opening: number;
  inflow: number;
  outflow: number;
  buildSpend: number;
  closing: number;
  events: CashflowEvent[];
  belowFloor: boolean;
}

/**
 * Walks from today's derived balance to the horizon (31/12/2026).
 *
 * The first month counts only what has *not* happened yet — events dated on or
 * before today are already inside the derived balance, so counting them again
 * would double them. Outstanding cash spend is by definition unpaid, so the
 * phased build spend needs no such adjustment.
 */
export function projectCashflow(d: Dataset, asOf: string): MonthProjection[] {
  const horizon = monthKey(d.settings.horizon_end ?? '2026-12-31');
  const startMonth = monthKey(asOf);
  const months = monthRange(startMonth, horizon);
  if (months.length === 0) return [];

  const floor = num(d.settings.buffer_floor);
  const outstandingCash = budgetTotals(d.budgetLines).outstandingCash;

  const weights = reweightPhasing(d.phasing, startMonth);
  const weightFor = (m: string) => {
    const row = weights.find((w) => monthKey(w.month) === m);
    if (row) return row.pct_of_outstanding;
    // No phasing row covering this month: spread evenly rather than lose spend.
    return weights.length === 0 ? 1 / months.length : 0;
  };

  let opening = deriveBalance(d, asOf).derived;
  return months.map((month) => {
    const events = d.cashflowEvents.filter(
      (e) =>
        e.in_scope_2026 &&
        monthKey(e.event_date) === month &&
        (month !== startMonth || e.event_date > asOf),
    );
    const inflow = sum(events.filter((e) => e.direction === 'IN').map((e) => e.amount));
    const outflow = sum(events.filter((e) => e.direction === 'OUT').map((e) => e.amount));
    const buildSpend = round2(outstandingCash * weightFor(month));
    const closing = round2(opening + inflow - outflow - buildSpend);
    const row: MonthProjection = {
      month,
      opening: round2(opening),
      inflow,
      outflow,
      buildSpend,
      closing,
      events: events.sort((a, b) => a.event_date.localeCompare(b.event_date)),
      belowFloor: closing < floor,
    };
    opening = closing;
    return row;
  });
}

export function lowestProjected(months: MonthProjection[]): MonthProjection | null {
  if (months.length === 0) return null;
  return months.reduce((low, m) => (m.closing < low.closing ? m : low));
}

/** Everything dated 2027+ — visible as runway, excluded from every number. */
export function beyondHorizon(events: CashflowEvent[]): CashflowEvent[] {
  return events
    .filter((e) => !e.in_scope_2026)
    .sort((a, b) => a.event_date.localeCompare(b.event_date));
}

/* ------------------------------------------------------------------ */
/* Expected dates for unpriced / estimated lines                       */
/* ------------------------------------------------------------------ */

/**
 * budget_lines has no date column, so expected dates are held in settings under
 * `expected_dates` as { [budget_line_id]: 'YYYY-MM-DD' } and are editable on the
 * Budget screen. A line with no explicit date falls back to the first month
 * still carrying build spend — i.e. the money is assumed to be needed imminently,
 * which is the conservative reading for something still unpriced.
 */
export function expectedDates(settings: Settings): Record<string, string> {
  try {
    const parsed = JSON.parse(settings.expected_dates ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function expectedDateFor(
  line: BudgetLine,
  settings: Settings,
  phasing: PhasingRow[],
  asOf: string,
): string {
  const explicit = expectedDates(settings)[line.id];
  if (explicit) return explicit;
  const next = reweightPhasing(phasing, monthKey(asOf))[0];
  return next ? next.month : asOf;
}

/* ------------------------------------------------------------------ */
/* Alerts                                                              */
/* ------------------------------------------------------------------ */

const SIX_WEEKS_DAYS = 42;

export function buildAlerts(d: Dataset, asOf: string): Alert[] {
  const alerts: Alert[] = [];
  const floor = num(d.settings.buffer_floor);
  const months = projectCashflow(d, asOf);

  // Red — projected month-end balance below the buffer floor.
  for (const m of months) {
    if (m.closing < floor) {
      alerts.push({
        id: `floor-${m.month}`,
        severity: 'red',
        title: `${monthLabel(m.month)} closes below the buffer floor`,
        detail: `Projected closing balance is ${money(m.closing)} against a floor of ${money(floor)}.`,
        link: { screen: 'cashflow', recordId: m.month },
      });
    }
  }

  // Red — scheduled outflows in a month exceed the cash available that month.
  for (const m of months) {
    const available = round2(m.opening + m.inflow);
    if (m.outflow > available) {
      alerts.push({
        id: `outflow-${m.month}`,
        severity: 'red',
        title: `${monthLabel(m.month)} outflows exceed available cash`,
        detail: `Scheduled outflows of ${money(m.outflow)} against ${money(available)} available.`,
        link: { screen: 'cashflow', recordId: m.month },
      });
    }
  }

  // Red — payments do not reconcile to the invoice.
  for (const inv of d.invoices) {
    const paid = paidOnInvoice(inv.invoice_ref, d.payments);
    if (paid > inv.amount) {
      alerts.push({
        id: `overpaid-${inv.invoice_ref}`,
        severity: 'red',
        title: `${inv.invoice_ref} is overpaid`,
        detail: `Payments total ${money(paid)} against an invoice of ${money(inv.amount)}.`,
        link: { screen: 'invoices', recordId: inv.invoice_ref },
      });
    } else if (inv.status === 'PAID' && paid < inv.amount) {
      alerts.push({
        id: `short-${inv.invoice_ref}`,
        severity: 'red',
        title: `${inv.invoice_ref} is marked paid but short`,
        detail: `Payments total ${money(paid)} against an invoice of ${money(inv.amount)}.`,
        link: { screen: 'invoices', recordId: inv.invoice_ref },
      });
    }
  }

  // Red — invoices raised against a contract exceed its value.
  for (const dd of allDrawdowns(d.contracts, d.invoices)) {
    if (dd.overdrawn) {
      alerts.push({
        id: `overdrawn-${dd.contract.contract_ref}`,
        severity: 'red',
        title: `${dd.contract.contract_ref} is overdrawn`,
        detail: `Invoiced ${money(dd.invoiced)} against a contract of ${money(dd.contract.contract_value)}.`,
        link: { screen: 'contracts', recordId: dd.contract.contract_ref },
      });
    }
  }

  // Red — contingency exhausted.
  const contingency = d.budgetLines.find((l) => l.item.toLowerCase() === 'contingency');
  if (contingency && contingency.status !== 'DESCOPED' && contingency.amount <= 0) {
    alerts.push({
      id: 'contingency',
      severity: 'red',
      title: 'Contingency is drawn to zero',
      detail: `Contingency stands at ${money(contingency.amount)} of the ${money(
        num(d.settings.contingency_total),
      )} originally set aside.`,
      link: { screen: 'budget', recordId: contingency.id },
    });
  }

  // Amber — still ESTIMATE or TBC within six weeks of the expected date.
  const cutoff = addDays(asOf, SIX_WEEKS_DAYS);
  for (const line of d.budgetLines) {
    if (line.status !== 'ESTIMATE' && line.status !== 'TBC') continue;
    const expected = expectedDateFor(line, d.settings, d.phasing, asOf);
    if (expected <= cutoff) {
      alerts.push({
        id: `unfirm-${line.id}`,
        severity: 'amber',
        title: `${line.item} is still ${line.status}`,
        detail:
          line.status === 'TBC'
            ? `Unpriced and expected around ${shortDate(expected)}. It carries £0 and is not in any total.`
            : `Estimated at ${money(line.amount)} and expected around ${shortDate(expected)}.`,
        link: { screen: 'budget', recordId: line.id },
      });
    }
  }

  // Amber — past due with nothing paid.
  for (const inv of d.invoices) {
    if (!inv.due_date || inv.due_date >= asOf) continue;
    if (paidOnInvoice(inv.invoice_ref, d.payments) > 0) continue;
    alerts.push({
      id: `overdue-${inv.invoice_ref}`,
      severity: 'amber',
      title: `${inv.invoice_ref} is past its due date`,
      detail: `Due ${shortDate(inv.due_date)} with no payment recorded. ${inv.supplier}, ${money(inv.amount)}.`,
      link: { screen: 'invoices', recordId: inv.invoice_ref },
    });
  }

  return alerts.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'red' ? -1 : 1));
}

/* ------------------------------------------------------------------ */
/* Chart shapes                                                        */
/* ------------------------------------------------------------------ */

export function budgetDonutData(lines: BudgetLine[]) {
  const of = (status: BudgetLine['status']) =>
    sum(lines.filter((l) => l.status === status).map((l) => l.amount));
  return [
    { name: 'Paid', value: of('PAID') },
    { name: 'Confirmed', value: of('CONFIRMED') },
    { name: 'Estimate', value: of('ESTIMATE') },
    // TBC lines carry £0, so the donut shows their count rather than a zero slice.
    { name: 'TBC', value: of('TBC'), count: lines.filter((l) => l.status === 'TBC').length },
  ];
}

export function categoryChartData(lines: BudgetLine[]) {
  return byCategory(lines)
    .map((g) => ({ category: g.category, paid: g.paid, outstanding: g.outstanding }))
    .sort((a, b) => b.paid + b.outstanding - (a.paid + a.outstanding));
}
