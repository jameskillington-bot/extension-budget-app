import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { supabase, withColdStartRetry } from '../lib/supabase';
import { deriveInvoiceStatus, paidOnInvoice, planInvoiceRaise } from '../lib/calculations';
import type { Dataset, Invoice, Payment } from '../types';

/* Table → where it lives on Dataset, and which column identifies a row. */
const TABLES = {
  settings: { key: 'settings', pk: 'key' },
  contracts: { key: 'contracts', pk: 'id' },
  budget_lines: { key: 'budgetLines', pk: 'id' },
  invoices: { key: 'invoices', pk: 'id' },
  payments: { key: 'payments', pk: 'id' },
  cashflow_events: { key: 'cashflowEvents', pk: 'id' },
  build_phasing: { key: 'phasing', pk: 'month' },
  shares_schedule: { key: 'shares', pk: 'id' },
} as const;

export type TableName = keyof typeof TABLES;

type Row = Record<string, unknown>;

const EMPTY: Dataset = {
  settings: {},
  contracts: [],
  budgetLines: [],
  invoices: [],
  payments: [],
  cashflowEvents: [],
  phasing: [],
  shares: [],
};

export type LoadState =
  | { phase: 'loading' }
  | { phase: 'waking'; attempt: number }
  | { phase: 'ready' }
  | { phase: 'error'; message: string };

export type SaveState =
  | { phase: 'idle' }
  | { phase: 'saving' }
  | { phase: 'saved'; at: Date }
  | { phase: 'error'; message: string };

interface DataApi {
  data: Dataset;
  load: LoadState;
  save: SaveState;
  refresh: () => Promise<void>;
  /** Optimistic field update. Rolls the row back and surfaces an error if the write fails. */
  patchRow: (table: TableName, id: string, changes: Row) => Promise<void>;
  insertRow: <T>(table: TableName, row: Row) => Promise<T | null>;
  deleteRow: (table: TableName, id: string) => Promise<void>;
  setSetting: (key: string, value: string) => Promise<void>;
  /** Raises an invoice, drawing down the contract's remainder line with it. */
  addInvoice: (invoice: Record<string, unknown>) => Promise<Invoice | null>;
  /** Adds a payment and re-derives the invoice status in the same breath. */
  addPayment: (payment: Omit<Payment, 'id'>) => Promise<void>;
  deletePayment: (payment: Payment) => Promise<void>;
}

const DataContext = createContext<DataApi | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Dataset>(EMPTY);
  const [load, setLoad] = useState<LoadState>({ phase: 'loading' });
  const [save, setSave] = useState<SaveState>({ phase: 'idle' });
  const inFlight = useRef(0);
  const dataRef = useRef(data);
  dataRef.current = data;

  const beginWrite = () => {
    inFlight.current += 1;
    setSave({ phase: 'saving' });
  };

  const endWrite = (error?: string) => {
    inFlight.current = Math.max(0, inFlight.current - 1);
    if (error) setSave({ phase: 'error', message: error });
    else if (inFlight.current === 0) setSave({ phase: 'saved', at: new Date() });
  };

  const refresh = useCallback(async () => {
    setLoad((prev) => (prev.phase === 'ready' ? prev : { phase: 'loading' }));
    try {
      const next = await withColdStartRetry(
        async () => {
          const [settings, contracts, budgetLines, invoices, payments, events, phasing, shares] =
            await Promise.all([
              supabase.from('settings').select('*'),
              supabase.from('contracts').select('*').order('contract_ref'),
              supabase.from('budget_lines').select('*').order('sort_order'),
              supabase.from('invoices').select('*').order('invoice_date'),
              supabase.from('payments').select('*').order('payment_date'),
              supabase.from('cashflow_events').select('*').order('event_date'),
              supabase.from('build_phasing').select('*').order('month'),
              supabase.from('shares_schedule').select('*').order('vest_date'),
            ]);

          const results = [settings, contracts, budgetLines, invoices, payments, events, phasing, shares];
          const failed = results.find((r) => r.error);
          if (failed?.error) throw failed.error;

          const settingsMap: Record<string, string> = {};
          for (const row of settings.data ?? []) settingsMap[row.key] = row.value;

          return {
            settings: settingsMap,
            contracts: contracts.data ?? [],
            budgetLines: budgetLines.data ?? [],
            invoices: invoices.data ?? [],
            payments: payments.data ?? [],
            cashflowEvents: events.data ?? [],
            phasing: phasing.data ?? [],
            shares: shares.data ?? [],
          } as Dataset;
        },
        (attempt) => setLoad({ phase: 'waking', attempt }),
      );
      setData(next);
      setLoad({ phase: 'ready' });
    } catch (error) {
      setLoad({ phase: 'error', message: (error as Error)?.message ?? 'Could not reach the database.' });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /* ---- local cache helpers ------------------------------------- */

  const applyLocal = useCallback((table: TableName, id: string, changes: Row) => {
    const { key, pk } = TABLES[table];
    setData((prev) => {
      if (table === 'settings') {
        return { ...prev, settings: { ...prev.settings, [id]: String(changes.value ?? '') } };
      }
      const list = prev[key as keyof Dataset] as unknown as Row[];
      return {
        ...prev,
        [key]: list.map((row) => (String(row[pk]) === id ? { ...row, ...changes } : row)),
      } as Dataset;
    });
  }, []);

  const patchRow = useCallback(
    async (table: TableName, id: string, changes: Row) => {
      const { key, pk } = TABLES[table];
      const before = (dataRef.current[key as keyof Dataset] as unknown as Row[]).find(
        (row) => String(row[pk]) === id,
      );
      applyLocal(table, id, changes);
      beginWrite();
      const { error } = await supabase.from(table).update(changes).eq(pk, id);
      if (error) {
        if (before) applyLocal(table, id, before); // rollback
        endWrite(error.message);
        return;
      }
      endWrite();
    },
    [applyLocal],
  );

  const insertRow = useCallback(async <T,>(table: TableName, row: Row): Promise<T | null> => {
    const { key } = TABLES[table];
    beginWrite();
    const { data: inserted, error } = await supabase.from(table).insert(row).select().single();
    if (error) {
      endWrite(error.message);
      return null;
    }
    setData((prev) => ({
      ...prev,
      [key]: [...(prev[key as keyof Dataset] as unknown as Row[]), inserted],
    }) as Dataset);
    endWrite();
    return inserted as T;
  }, []);

  const deleteRow = useCallback(async (table: TableName, id: string) => {
    const { key, pk } = TABLES[table];
    const snapshot = dataRef.current[key as keyof Dataset] as unknown as Row[];
    setData((prev) => ({
      ...prev,
      [key]: (prev[key as keyof Dataset] as unknown as Row[]).filter((row) => String(row[pk]) !== id),
    }) as Dataset);
    beginWrite();
    const { error } = await supabase.from(table).delete().eq(pk, id);
    if (error) {
      setData((prev) => ({ ...prev, [key]: snapshot }) as Dataset); // rollback
      endWrite(error.message);
      return;
    }
    endWrite();
  }, []);

  const setSetting = useCallback(async (key: string, value: string) => {
    const before = dataRef.current.settings[key];
    setData((prev) => ({ ...prev, settings: { ...prev.settings, [key]: value } }));
    beginWrite();
    const { error } = await supabase.from('settings').upsert({ key, value }, { onConflict: 'key' });
    if (error) {
      setData((prev) => ({ ...prev, settings: { ...prev.settings, [key]: before ?? '' } }));
      endWrite(error.message);
      return;
    }
    endWrite();
  }, []);

  /**
   * Invoice status is derived, never typed in — so it is recomputed here from
   * the payments that actually exist, and written back alongside them. The
   * budget line mirroring the invoice follows it from CONFIRMED to PAID.
   */
  const syncInvoiceStatus = useCallback(
    async (invoiceRef: string, payments: Payment[]) => {
      const invoice = dataRef.current.invoices.find((i) => i.invoice_ref === invoiceRef);
      if (!invoice) return;
      const status = deriveInvoiceStatus(invoice.amount, paidOnInvoice(invoiceRef, payments), invoice.status);

      const mirror = dataRef.current.budgetLines.find((l) => l.reference === invoiceRef);
      if (mirror) {
        const lineStatus = status === 'PAID' ? 'PAID' : 'CONFIRMED';
        if (mirror.status !== lineStatus) await patchRow('budget_lines', mirror.id, { status: lineStatus });
      }

      if (status === invoice.status) return;
      await patchRow('invoices', invoice.id, { status });
    },
    [patchRow],
  );

  /**
   * Raising an invoice against a contract does two things at once: it consumes
   * the contract, and it turns part of that contract's remaining balance into a
   * committed cost. Both are written here so the budget total holds steady and
   * the remainder line is never edited by hand.
   */
  const addInvoice = useCallback(
    async (invoice: Record<string, unknown>) => {
      const before = dataRef.current;
      const created = await insertRow<Invoice>('invoices', invoice);
      if (!created) return null;

      // Planned against the invoices as they stood beforehand, so the contract's
      // remainder line is still recognisable.
      const plan = planInvoiceRaise(created, before.contracts, before.budgetLines, before.invoices);
      if (plan.reduce) await patchRow('budget_lines', plan.reduce.id, { amount: plan.reduce.amount });
      if (plan.addLine) await insertRow('budget_lines', plan.addLine as Row);
      return created;
    },
    [insertRow, patchRow],
  );

  const addPayment = useCallback(
    async (payment: Omit<Payment, 'id'>) => {
      const inserted = await insertRow<Payment>('payments', payment as Row);
      if (!inserted) return;
      await syncInvoiceStatus(payment.invoice_ref, [...dataRef.current.payments, inserted]);
    },
    [insertRow, syncInvoiceStatus],
  );

  const deletePayment = useCallback(
    async (payment: Payment) => {
      await deleteRow('payments', payment.id);
      await syncInvoiceStatus(
        payment.invoice_ref,
        dataRef.current.payments.filter((p) => p.id !== payment.id),
      );
    },
    [deleteRow, syncInvoiceStatus],
  );

  const api = useMemo<DataApi>(
    () => ({
      data,
      load,
      save,
      refresh,
      patchRow,
      insertRow,
      deleteRow,
      setSetting,
      addInvoice,
      addPayment,
      deletePayment,
    }),
    [
      data,
      load,
      save,
      refresh,
      patchRow,
      insertRow,
      deleteRow,
      setSetting,
      addInvoice,
      addPayment,
      deletePayment,
    ],
  );

  return <DataContext.Provider value={api}>{children}</DataContext.Provider>;
}

export function useData(): DataApi {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside <DataProvider>');
  return ctx;
}

/** Convenience for the Invoices screen. */
export function invoiceWithPayments(data: Dataset, invoice: Invoice) {
  return {
    invoice,
    payments: data.payments
      .filter((p) => p.invoice_ref === invoice.invoice_ref)
      .sort((a, b) => a.payment_date.localeCompare(b.payment_date)),
  };
}
