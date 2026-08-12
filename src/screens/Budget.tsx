import { useEffect, useMemo, useState } from 'react';
import { useData } from '../hooks/useDataset';
import {
  budgetTotals,
  byCategory,
  categoryChartData,
  contractDrawdown,
  expectedDateFor,
  expectedDates,
  remainderLineFor,
} from '../lib/calculations';
import { money, today } from '../lib/format';
import { CategoryBars } from '../components/charts';
import { Caret, Chevron } from '../components/icons';
import { Derived, Empty, SaveStatus, ScreenHead, Sheet, StatusPill } from '../components/ui';
import { DateField, MoneyField, SelectField, TextField } from '../components/Field';
import type { BudgetLine, BudgetStatus, PaymentMethod, Screen } from '../types';

const STATUSES: BudgetStatus[] = ['PAID', 'CONFIRMED', 'ESTIMATE', 'TBC', 'DESCOPED'];

export function Budget({
  focusId,
  onNavigate,
}: {
  focusId?: string;
  onNavigate: (screen: Screen, recordId?: string) => void;
}) {
  const { data, save, patchRow, setSetting } = useData();
  const [status, setStatus] = useState<BudgetStatus | 'ALL'>('ALL');
  const [supplier, setSupplier] = useState<string>('ALL');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [openId, setOpenId] = useState<string | null>(null);

  // Arriving from an alert opens the offending line straight away.
  useEffect(() => {
    if (focusId) setOpenId(focusId);
  }, [focusId]);

  const suppliers = useMemo(
    () => [...new Set(data.budgetLines.map((l) => l.supplier).filter((s): s is string => !!s && s !== '-'))].sort(),
    [data.budgetLines],
  );

  const filtered = useMemo(
    () =>
      data.budgetLines.filter(
        (l) => (status === 'ALL' || l.status === status) && (supplier === 'ALL' || l.supplier === supplier),
      ),
    [data.budgetLines, status, supplier],
  );

  const groups = useMemo(() => byCategory(filtered), [filtered]);
  const totals = budgetTotals(filtered);
  const open = data.budgetLines.find((l) => l.id === openId) ?? null;

  return (
    <>
      <ScreenHead
        title="Budget"
        sub={
          <>
            {filtered.length} lines · {money(totals.total)} · {money(totals.outstanding)} outstanding
          </>
        }
        right={<SaveStatus state={save} />}
      />
      <div className="screen">
        <div className="chip-row" style={{ marginTop: 12 }}>
          <button className={`chip${status === 'ALL' ? ' on' : ''}`} onClick={() => setStatus('ALL')}>
            All statuses
          </button>
          {STATUSES.map((s) => (
            <button key={s} className={`chip${status === s ? ' on' : ''}`} onClick={() => setStatus(s)}>
              {s === 'TBC' ? 'TBC' : s.charAt(0) + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <div className="chip-row">
          <button className={`chip${supplier === 'ALL' ? ' on' : ''}`} onClick={() => setSupplier('ALL')}>
            All suppliers
          </button>
          {suppliers.map((s) => (
            <button key={s} className={`chip${supplier === s ? ' on' : ''}`} onClick={() => setSupplier(s)}>
              {s}
            </button>
          ))}
        </div>

        {groups.length === 0 && <Empty>No lines match that filter.</Empty>}

        {groups.map((group) => {
          const isOpen = !collapsed[group.category];
          return (
            <section key={group.category} style={{ marginTop: 16 }}>
              <div className="card card-tight">
                <button
                  className="group-head"
                  onClick={() =>
                    setCollapsed((prev) => ({ ...prev, [group.category]: !collapsed[group.category] }))
                  }
                >
                  <span>
                    <Caret open={isOpen} /> <strong>{group.category}</strong>
                  </span>
                  <span className="tiny money">
                    {money(group.total)} · {money(group.outstanding)} left
                  </span>
                </button>
                {isOpen &&
                  group.lines.map((line) => (
                    <button key={line.id} className="row" onClick={() => setOpenId(line.id)}>
                      <span className="row-main">
                        <span
                          className="row-title"
                          style={line.status === 'DESCOPED' ? { textDecoration: 'line-through' } : undefined}
                        >
                          {line.item}
                        </span>
                        <span className="row-sub">
                          {[line.supplier, line.brand, line.contract_ref].filter(Boolean).join(' · ') || '—'}
                        </span>
                      </span>
                      <span className="row-right">
                        <span className="money" style={{ fontWeight: 550 }}>
                          {line.status === 'TBC' ? '—' : money(line.amount)}
                        </span>
                        <StatusPill status={line.status} />
                        <Chevron size={16} />
                      </span>
                    </button>
                  ))}
              </div>
            </section>
          );
        })}

        <section>
          <h2>Spend by category</h2>
          <CategoryBars data={categoryChartData(data.budgetLines)} />
        </section>
      </div>

      {open && (
        <LineSheet
          line={open}
          onClose={() => setOpenId(null)}
          onNavigate={onNavigate}
          patch={(changes) => patchRow('budget_lines', open.id, changes)}
          expected={expectedDateFor(open, data.settings, data.phasing, today())}
          onExpected={(date) =>
            setSetting('expected_dates', JSON.stringify({ ...expectedDates(data.settings), [open.id]: date }))
          }
        />
      )}
    </>
  );
}

function LineSheet({
  line,
  onClose,
  onNavigate,
  patch,
  expected,
  onExpected,
}: {
  line: BudgetLine;
  onClose: () => void;
  onNavigate: (screen: Screen, recordId?: string) => void;
  patch: (changes: Record<string, unknown>) => void;
  expected: string;
  onExpected: (date: string) => void;
}) {
  const { data } = useData();
  const contract = data.contracts.find((c) => c.contract_ref === line.contract_ref);
  const drawdown = contract ? contractDrawdown(contract, data.invoices) : null;
  const isContractRemainder =
    Boolean(contract) &&
    remainderLineFor(contract!.contract_ref, data.contracts, data.budgetLines, data.invoices)?.id === line.id;

  return (
    <Sheet title={line.item} onClose={onClose} action={<StatusPill status={line.status} />}>
      <div className="stack">
        {isContractRemainder ? (
          <div className="card">
            <div className="stat-label">Amount</div>
            <div className="stat-value money">
              <Derived
                label="Contract remaining"
                formula={`${contract!.contract_ref}: ${money(
                  contract!.contract_value,
                )} contract − ${money(drawdown!.invoiced)} invoiced. Raising another invoice reduces this line automatically.`}
              >
                {money(line.amount)}
              </Derived>
            </div>
            <div className="field-help">
              Derived from the contract — it is not typed in. Raise an invoice to reduce it.
            </div>
          </div>
        ) : (
          <MoneyField
            label="Amount"
            help={line.status === 'TBC' ? 'Unpriced. Enter a figure to bring it into the totals.' : 'GBP, VAT-inclusive.'}
            value={line.amount}
            onCommit={(amount) => patch({ amount })}
          />
        )}

        <div className="field-row">
          <SelectField
            label="Status"
            value={line.status}
            options={STATUSES.map((s) => ({ value: s, label: s }))}
            onCommit={(status) => patch({ status })}
            help="Descoped lines drop out of every total."
          />
          <SelectField
            label="Paid by"
            value={(line.payment_method ?? '') as PaymentMethod | ''}
            options={[
              { value: 'CASH', label: 'Cash' },
              { value: 'CC', label: 'Card' },
              { value: '', label: '—' },
            ]}
            onCommit={(payment_method) => patch({ payment_method })}
            help="Card spend waits for settlement."
          />
        </div>

        <TextField label="Supplier" value={line.supplier ?? ''} onCommit={(supplier) => patch({ supplier })} />
        <div className="field-row">
          <TextField label="Brand" value={line.brand ?? ''} onCommit={(brand) => patch({ brand })} />
          <TextField label="Category" value={line.category ?? ''} onCommit={(category) => patch({ category })} />
        </div>

        <DateField
          label="Expected date"
          value={expected}
          onCommit={onExpected}
          help="Drives the six-week amber alert on ESTIMATE and TBC lines."
        />

        <TextField label="Notes" value={line.notes ?? ''} onCommit={(notes) => patch({ notes })} />

        {line.saving > 0 && (
          <div className="tiny">Saving recorded against this line: {money(line.saving)}</div>
        )}

        {contract && (
          <button className="btn block" onClick={() => onNavigate('contracts', contract.contract_ref)}>
            Open contract {contract.contract_ref}
          </button>
        )}
      </div>
    </Sheet>
  );
}
