import { useEffect, useMemo, useState } from 'react';
import { useData } from '../hooks/useDataset';
import {
  contractDrawdown,
  deriveInvoiceStatus,
  paidOnInvoice,
  paymentsForInvoice,
  remainderLineFor,
} from '../lib/calculations';
import { money, shortDate, today } from '../lib/format';
import { Chevron, Plus, Trash } from '../components/icons';
import { Derived, Empty, SaveStatus, ScreenHead, Sheet, StatusPill } from '../components/ui';
import { DateField, MoneyField, SelectField, TextField } from '../components/Field';
import type { Invoice, PaymentMethod, Screen } from '../types';

export function Invoices({
  focusId,
  onNavigate,
}: {
  focusId?: string;
  onNavigate: (screen: Screen, recordId?: string) => void;
}) {
  const { data, save, patchRow, addInvoice, addPayment, deletePayment } = useData();
  const [openRef, setOpenRef] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (focusId) setOpenRef(focusId);
  }, [focusId]);

  const invoices = useMemo(
    () => [...data.invoices].sort((a, b) => b.invoice_date.localeCompare(a.invoice_date)),
    [data.invoices],
  );
  const open = data.invoices.find((i) => i.invoice_ref === openRef) ?? null;
  const outstanding = invoices.filter((i) => i.status !== 'PAID');

  return (
    <>
      <ScreenHead
        title="Invoices"
        sub={`${invoices.length} raised · ${outstanding.length} not fully paid`}
        right={<SaveStatus state={save} />}
      />
      <div className="screen">
        <button className="btn primary block" style={{ marginTop: 14 }} onClick={() => setAdding(true)}>
          <Plus /> Add invoice
        </button>

        <section>
          <div className="card card-tight">
            {invoices.length === 0 && <Empty>No invoices raised yet.</Empty>}
            {invoices.map((inv) => {
              const paid = paidOnInvoice(inv.invoice_ref, data.payments);
              return (
                <button key={inv.id} className="row" onClick={() => setOpenRef(inv.invoice_ref)}>
                  <span className="row-main">
                    <span className="row-title">
                      {inv.supplier} · {inv.invoice_ref}
                    </span>
                    <span className="row-sub">
                      {shortDate(inv.invoice_date)}
                      {paid > 0 && paid < inv.amount ? ` · ${money(paid)} of ${money(inv.amount)} paid` : ''}
                      {inv.description ? ` · ${inv.description}` : ''}
                    </span>
                  </span>
                  <span className="row-right">
                    <span className="money" style={{ fontWeight: 550 }}>
                      {money(inv.amount)}
                    </span>
                    <StatusPill status={inv.status} />
                    <Chevron size={16} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {open && (
        <InvoiceSheet
          invoice={open}
          onClose={() => setOpenRef(null)}
          onNavigate={onNavigate}
          patch={(changes) => patchRow('invoices', open.id, changes)}
          onAddPayment={addPayment}
          onDeletePayment={deletePayment}
        />
      )}

      {adding && (
        <AddInvoiceSheet
          onClose={() => setAdding(false)}
          onCreate={async (row) => {
            const created = await addInvoice(row);
            setAdding(false);
            if (created) setOpenRef(created.invoice_ref);
          }}
        />
      )}
    </>
  );
}

function InvoiceSheet({
  invoice,
  onClose,
  onNavigate,
  patch,
  onAddPayment,
  onDeletePayment,
}: {
  invoice: Invoice;
  onClose: () => void;
  onNavigate: (screen: Screen, recordId?: string) => void;
  patch: (changes: Record<string, unknown>) => void;
  onAddPayment: ReturnType<typeof useData>['addPayment'];
  onDeletePayment: ReturnType<typeof useData>['deletePayment'];
}) {
  const { data } = useData();
  const payments = paymentsForInvoice(invoice.invoice_ref, data.payments);
  const paid = paidOnInvoice(invoice.invoice_ref, data.payments);
  const outstanding = Math.round((invoice.amount - paid) * 100) / 100;
  const contract = data.contracts.find((c) => c.contract_ref === invoice.contract_ref);

  const [payDate, setPayDate] = useState(today());
  const [payAmount, setPayAmount] = useState(outstanding > 0 ? outstanding : 0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>(invoice.payment_method);

  return (
    <Sheet
      title={invoice.invoice_ref}
      onClose={onClose}
      action={<StatusPill status={deriveInvoiceStatus(invoice.amount, paid, invoice.status)} />}
    >
      <div className="stack">
        <div className="card">
          <div className="stat-grid">
            <div>
              <div className="stat-label">Invoice</div>
              <div className="stat-value sm money">{money(invoice.amount)}</div>
            </div>
            <div>
              <div className="stat-label">Outstanding</div>
              <div className="stat-value sm money" style={{ color: outstanding > 0 ? 'var(--warn)' : undefined }}>
                <Derived
                  label="Outstanding on this invoice"
                  formula={`${money(invoice.amount)} invoiced − ${money(paid)} paid across ${
                    payments.length
                  } payment${payments.length === 1 ? '' : 's'}.`}
                >
                  {money(outstanding)}
                </Derived>
              </div>
            </div>
          </div>
        </div>

        <MoneyField
          label="Invoice amount"
          help="GBP, VAT-inclusive. Status re-derives from the payments against it."
          value={invoice.amount}
          onCommit={(amount) => patch({ amount })}
        />
        <div className="field-row">
          <DateField label="Invoice date" value={invoice.invoice_date} onCommit={(v) => patch({ invoice_date: v })} />
          <DateField label="Due date" value={invoice.due_date} onCommit={(v) => patch({ due_date: v })} />
        </div>
        <TextField label="Description" value={invoice.description ?? ''} onCommit={(v) => patch({ description: v })} />
        <div className="field-row">
          <SelectField
            label="Paid by"
            value={invoice.payment_method}
            options={[
              { value: 'CASH' as PaymentMethod, label: 'Cash' },
              { value: 'CC' as PaymentMethod, label: 'Card' },
            ]}
            onCommit={(v) => patch({ payment_method: v })}
          />
          <SelectField
            label="Dispute"
            value={invoice.status === 'DISPUTED' ? 'DISPUTED' : 'NORMAL'}
            options={[
              { value: 'NORMAL', label: 'Not disputed' },
              { value: 'DISPUTED', label: 'Disputed' },
            ]}
            onCommit={(v) =>
              patch({ status: v === 'DISPUTED' ? 'DISPUTED' : deriveInvoiceStatus(invoice.amount, paid) })
            }
            help="The only status set by hand."
          />
        </div>

        <div className="divider" />

        <h2 style={{ margin: '0 0 6px' }}>Payments</h2>
        <div className="card card-tight">
          {payments.length === 0 && <Empty>Nothing paid against this invoice yet.</Empty>}
          {payments.map((p) => (
            <div key={p.id} className="row">
              <span className="row-main">
                <span className="row-title" style={{ fontSize: 15 }}>
                  {money(p.amount)}
                </span>
                <span className="row-sub">
                  {shortDate(p.payment_date)} · {p.payment_method === 'CC' ? 'Card' : 'Cash'}
                </span>
              </span>
              <button className="btn quiet" onClick={() => onDeletePayment(p)} aria-label="Delete payment">
                <Trash />
              </button>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="field-row">
            <MoneyField label="Payment amount" value={payAmount} onCommit={setPayAmount} />
            <DateField label="Payment date" value={payDate} onCommit={setPayDate} />
          </div>
          <div style={{ marginTop: 12 }}>
            <SelectField
              label="Method"
              value={payMethod}
              options={[
                { value: 'CASH' as PaymentMethod, label: 'Cash — hits the bank on this date' },
                { value: 'CC' as PaymentMethod, label: 'Card — waits for settlement' },
              ]}
              onCommit={setPayMethod}
            />
          </div>
          <button
            className="btn primary block"
            style={{ marginTop: 14 }}
            disabled={payAmount <= 0}
            onClick={() => {
              void onAddPayment({
                invoice_ref: invoice.invoice_ref,
                payment_date: payDate,
                amount: payAmount,
                payment_method: payMethod,
                notes: null,
              });
              setPayAmount(0);
            }}
          >
            <Plus /> Record payment
          </button>
        </div>

        {contract && (
          <button className="btn block" onClick={() => onNavigate('contracts', contract.contract_ref)}>
            Open contract {contract.contract_ref} ·{' '}
            {money(contractDrawdown(contract, data.invoices).remaining)} left
          </button>
        )}
      </div>
    </Sheet>
  );
}

function AddInvoiceSheet({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (row: Record<string, unknown>) => void;
}) {
  const { data } = useData();
  const [ref, setRef] = useState('');
  const [contractRef, setContractRef] = useState('');
  const [supplier, setSupplier] = useState('');
  const [description, setDescription] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [dueDate, setDueDate] = useState(today());
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('CASH');

  const contract = data.contracts.find((c) => c.contract_ref === contractRef);
  const drawdown = contract ? contractDrawdown(contract, data.invoices) : null;
  const wouldOverdraw = drawdown ? amount > drawdown.remaining : false;
  const remainder = contractRef
    ? remainderLineFor(contractRef, data.contracts, data.budgetLines, data.invoices)
    : null;
  const duplicate = data.invoices.some((i) => i.invoice_ref === ref.trim());
  const valid = ref.trim().length > 0 && supplier.trim().length > 0 && amount > 0 && !duplicate;

  return (
    <Sheet title="Add invoice" onClose={onClose}>
      <div className="stack">
        <TextField
          label="Invoice reference"
          help={duplicate ? 'That reference already exists.' : 'Must be unique, e.g. DUR-INV-009.'}
          value={ref}
          onCommit={setRef}
        />
        <SelectField
          label="Contract"
          value={contractRef}
          options={[
            { value: '', label: 'No contract' },
            ...data.contracts.map((c) => ({ value: c.contract_ref, label: `${c.contract_ref} — ${c.name}` })),
          ]}
          onCommit={(v) => {
            setContractRef(v);
            const found = data.contracts.find((c) => c.contract_ref === v);
            if (found && !supplier) setSupplier(found.supplier);
          }}
          help="Linking reduces that contract's remaining balance."
        />
        <TextField label="Supplier" value={supplier} onCommit={setSupplier} />
        <TextField label="Description" value={description} onCommit={setDescription} />
        <MoneyField label="Amount" help="GBP, VAT-inclusive." value={amount} onCommit={setAmount} />
        <div className="field-row">
          <DateField label="Invoice date" value={invoiceDate} onCommit={setInvoiceDate} />
          <DateField label="Due date" value={dueDate} onCommit={setDueDate} />
        </div>
        <SelectField
          label="Paid by"
          value={method}
          options={[
            { value: 'CASH' as PaymentMethod, label: 'Cash' },
            { value: 'CC' as PaymentMethod, label: 'Card' },
          ]}
          onCommit={setMethod}
        />

        {drawdown && (
          <div className={wouldOverdraw ? 'flag' : 'tiny'}>
            {contract!.contract_ref} has {money(drawdown.remaining)} left of{' '}
            {money(contract!.contract_value)}.
            {wouldOverdraw ? ' This invoice would take it over — it will raise a red alert.' : ''}
            {remainder && amount > 0 && !wouldOverdraw
              ? ` Raising it drops "${remainder.item}" to ${money(remainder.amount - amount)}` +
                ' and adds this invoice to the budget, so the total does not move.'
              : ''}
          </div>
        )}

        <button
          className="btn primary block"
          disabled={!valid}
          onClick={() =>
            onCreate({
              invoice_ref: ref.trim(),
              contract_ref: contractRef || null,
              supplier: supplier.trim(),
              description: description.trim() || null,
              invoice_date: invoiceDate,
              due_date: dueDate,
              amount,
              payment_method: method,
              status: 'OPEN',
            })
          }
        >
          Raise invoice
        </button>
        <p className="tiny">
          It is raised as OPEN. Status moves to part paid or paid on its own as payments are recorded.
        </p>
      </div>
    </Sheet>
  );
}
