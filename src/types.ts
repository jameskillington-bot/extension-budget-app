/**
 * Shapes mirror 08_supabase_schema_and_seed.sql exactly.
 * Every monetary value is GBP and VAT-inclusive. There is no VAT split anywhere.
 */

export type PaymentMethod = 'CASH' | 'CC';
export type BudgetStatus = 'PAID' | 'CONFIRMED' | 'ESTIMATE' | 'TBC' | 'DESCOPED';
export type InvoiceStatus = 'OPEN' | 'PART_PAID' | 'PAID' | 'DISPUTED';
export type Direction = 'IN' | 'OUT';
export type Basis = 'PROJECTED' | 'ACTUAL';

export interface Contract {
  id: string;
  contract_ref: string;
  supplier: string;
  name: string;
  contract_value: number;
  notes: string | null;
}

export interface BudgetLine {
  id: string;
  item: string;
  supplier: string | null;
  brand: string | null;
  notes: string | null;
  category: string | null;
  payment_method: PaymentMethod | '' | null;
  amount: number;
  status: BudgetStatus;
  contract_ref: string | null;
  reference: string | null;
  saving: number;
  sort_order: number;
}

export interface Invoice {
  id: string;
  invoice_ref: string;
  contract_ref: string | null;
  supplier: string;
  description: string | null;
  invoice_date: string;
  due_date: string | null;
  amount: number;
  payment_method: PaymentMethod;
  status: InvoiceStatus;
  notes: string | null;
}

export interface Payment {
  id: string;
  invoice_ref: string;
  payment_date: string;
  amount: number;
  payment_method: PaymentMethod;
  notes: string | null;
}

export interface CashflowEvent {
  id: string;
  event_date: string;
  label: string;
  direction: Direction;
  amount: number;
  category: string | null;
  basis: Basis;
  in_scope_2026: boolean;
  notes: string | null;
}

export interface PhasingRow {
  /** First of the month, ISO date. */
  month: string;
  pct_of_outstanding: number;
}

export interface ShareRow {
  id: string;
  vest_year: number;
  vest_date: string;
  shares_after_tax: number | null;
  net_usd: number | null;
  net_gbp: number | null;
  assumed_price_usd: number | null;
  notes: string | null;
}

/** settings is a key/value table; the app reads it as a plain map. */
export type Settings = Record<string, string>;

/** Everything the pure calculation layer needs, in one bag. */
export interface Dataset {
  settings: Settings;
  contracts: Contract[];
  budgetLines: BudgetLine[];
  invoices: Invoice[];
  payments: Payment[];
  cashflowEvents: CashflowEvent[];
  phasing: PhasingRow[];
  shares: ShareRow[];
}

export type Severity = 'red' | 'amber';

export interface Alert {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  /** Where tapping the alert should take the user. */
  link: { screen: Screen; recordId?: string };
}

export type Screen = 'dashboard' | 'budget' | 'contracts' | 'invoices' | 'cashflow' | 'settings';
