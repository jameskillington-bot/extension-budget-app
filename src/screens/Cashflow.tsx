import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../hooks/useDataset';
import { beyondHorizon, deriveBalance, num, projectCashflow } from '../lib/calculations';
import { money, monthLabel, shortDate, today } from '../lib/format';
import { CashflowChart } from '../components/charts';
import { Chevron, Plus, Trash } from '../components/icons';
import { Derived, Empty, SaveStatus, ScreenHead, Sheet } from '../components/ui';
import { DateField, MoneyField, SelectField, TextField, ToggleField } from '../components/Field';
import type { CashflowEvent, Direction } from '../types';

export function Cashflow({ focusId }: { focusId?: string }) {
  const { data, save, patchRow, insertRow, deleteRow } = useData();
  const asOf = today();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const monthRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const months = useMemo(() => projectCashflow(data, asOf), [data, asOf]);
  const floor = num(data.settings.buffer_floor);
  const balance = deriveBalance(data, asOf);
  const later = useMemo(() => beyondHorizon(data.cashflowEvents), [data.cashflowEvents]);
  const inScope = useMemo(
    () =>
      data.cashflowEvents
        .filter((e) => e.in_scope_2026)
        .sort((a, b) => a.event_date.localeCompare(b.event_date)),
    [data.cashflowEvents],
  );
  const open = data.cashflowEvents.find((e) => e.id === openId) ?? null;

  // An alert linking to a month scrolls that row into view.
  useEffect(() => {
    if (focusId) monthRefs.current[focusId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusId]);

  return (
    <>
      <ScreenHead
        title="Cashflow"
        sub={`${money(balance.derived)} today · to 31 Dec 2026`}
        right={<SaveStatus state={save} />}
      />
      <div className="screen">
        <section style={{ marginTop: 14 }}>
          <CashflowChart months={months} floor={floor} />
        </section>

        <section>
          <h2>Month by month</h2>
          <div className="card card-tight">
            <div className="table-scroll">
              <table className="months">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Opening</th>
                    <th>In</th>
                    <th>Out</th>
                    <th>Build</th>
                    <th>Closing</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr
                      key={m.month}
                      className={m.belowFloor ? 'breach' : undefined}
                      ref={(el) => {
                        monthRefs.current[m.month] = el;
                      }}
                    >
                      <td>{monthLabel(m.month)}</td>
                      <td>{money(m.opening)}</td>
                      <td>{m.inflow ? money(m.inflow) : '—'}</td>
                      <td>{m.outflow ? money(m.outflow) : '—'}</td>
                      <td>{money(m.buildSpend)}</td>
                      <td style={{ fontWeight: 600 }}>{money(m.closing)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="legend">
              <Derived
                label="How the months are built"
                formula="Closing = opening + inflows − scheduled outflows − phased build spend. Build spend is the outstanding cash balance spread by the phasing percentages, re-weighted across the months still to come."
              >
                How these figures are built
              </Derived>
            </div>
          </div>
        </section>

        <section>
          <h2>Events in scope</h2>
          <button className="btn primary block" style={{ marginBottom: 12 }} onClick={() => setAdding(true)}>
            <Plus /> Add event
          </button>
          <div className="card card-tight">
            {inScope.length === 0 && <Empty>No events in scope.</Empty>}
            {inScope.map((e) => (
              <button key={e.id} className="row" onClick={() => setOpenId(e.id)}>
                <span className="row-main">
                  <span className="row-title">{e.label}</span>
                  <span className="row-sub">
                    {shortDate(e.event_date)} · {e.category ?? 'Uncategorised'} · {e.basis.toLowerCase()}
                  </span>
                </span>
                <span className="row-right">
                  <span
                    className="money"
                    style={{ fontWeight: 550, color: e.direction === 'IN' ? 'var(--positive)' : undefined }}
                  >
                    {e.direction === 'IN' ? '+' : '−'}
                    {money(e.amount)}
                  </span>
                  <Chevron size={16} />
                </span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <h2>Beyond the horizon</h2>
          <p className="beyond-note">
            Dated after 31 Dec 2026. Shown so the runway is visible; excluded from every total, chart
            and alert on this app.
          </p>
          <div className="card card-tight beyond">
            {later.map((e) => (
              <div key={e.id} className="row">
                <span className="row-main">
                  <span className="row-title">{e.label}</span>
                  <span className="row-sub">
                    {shortDate(e.event_date)} · {e.category ?? 'Uncategorised'}
                  </span>
                </span>
                <span className="money">
                  {e.direction === 'IN' ? '+' : '−'}
                  {money(e.amount)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {open && (
        <EventSheet
          event={open}
          onClose={() => setOpenId(null)}
          patch={(changes) => patchRow('cashflow_events', open.id, changes)}
          onDelete={async () => {
            await deleteRow('cashflow_events', open.id);
            setOpenId(null);
          }}
        />
      )}

      {adding && (
        <AddEventSheet
          onClose={() => setAdding(false)}
          onCreate={async (row) => {
            await insertRow('cashflow_events', row);
            setAdding(false);
          }}
        />
      )}
    </>
  );
}

const CATEGORIES = ['Share income', 'Employment', 'Household', 'Credit card', 'Mortgage', 'Tax', 'Other'];

function EventSheet({
  event,
  onClose,
  patch,
  onDelete,
}: {
  event: CashflowEvent;
  onClose: () => void;
  patch: (changes: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  return (
    <Sheet title={event.label} onClose={onClose}>
      <div className="stack">
        <TextField label="Label" value={event.label} onCommit={(label) => patch({ label })} />
        <MoneyField
          label="Amount"
          help="GBP. Direction decides whether it adds to or leaves the bank."
          value={event.amount}
          onCommit={(amount) => patch({ amount })}
        />
        <div className="field-row">
          <SelectField
            label="Direction"
            value={event.direction}
            options={[
              { value: 'IN' as Direction, label: 'In' },
              { value: 'OUT' as Direction, label: 'Out' },
            ]}
            onCommit={(direction) => patch({ direction })}
          />
          <DateField label="Date" value={event.event_date} onCommit={(event_date) => patch({ event_date })} />
        </div>
        <div className="field-row">
          <SelectField
            label="Category"
            value={event.category ?? 'Other'}
            options={CATEGORIES.map((c) => ({ value: c, label: c }))}
            onCommit={(category) => patch({ category })}
          />
          <SelectField
            label="Basis"
            value={event.basis}
            options={[
              { value: 'PROJECTED', label: 'Projected' },
              { value: 'ACTUAL', label: 'Actual' },
            ]}
            onCommit={(basis) => patch({ basis })}
          />
        </div>
        <ToggleField
          label="In scope for 2026"
          help="Off means it is memo-only: greyed out and excluded from every number."
          value={event.in_scope_2026}
          onCommit={(in_scope_2026) => patch({ in_scope_2026 })}
        />
        <TextField label="Notes" value={event.notes ?? ''} onCommit={(notes) => patch({ notes })} />
        <button className="btn danger block" onClick={onDelete}>
          <Trash /> Delete event
        </button>
      </div>
    </Sheet>
  );
}

function AddEventSheet({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (row: Record<string, unknown>) => void;
}) {
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState(0);
  const [direction, setDirection] = useState<Direction>('OUT');
  const [date, setDate] = useState(today());
  const [category, setCategory] = useState('Other');

  return (
    <Sheet title="Add event" onClose={onClose}>
      <div className="stack">
        <TextField label="Label" value={label} onCommit={setLabel} />
        <MoneyField label="Amount" value={amount} onCommit={setAmount} help="GBP." />
        <div className="field-row">
          <SelectField
            label="Direction"
            value={direction}
            options={[
              { value: 'IN' as Direction, label: 'In' },
              { value: 'OUT' as Direction, label: 'Out' },
            ]}
            onCommit={setDirection}
          />
          <DateField label="Date" value={date} onCommit={setDate} />
        </div>
        <SelectField
          label="Category"
          value={category}
          options={CATEGORIES.map((c) => ({ value: c, label: c }))}
          onCommit={setCategory}
        />
        <button
          className="btn primary block"
          disabled={!label.trim() || amount <= 0}
          onClick={() =>
            onCreate({
              label: label.trim(),
              amount,
              direction,
              event_date: date,
              category,
              basis: 'PROJECTED',
              in_scope_2026: date <= '2026-12-31',
            })
          }
        >
          Add event
        </button>
        <p className="tiny">
          Anything dated after 31 Dec 2026 is added out of scope — visible as runway, excluded from
          the numbers.
        </p>
      </div>
    </Sheet>
  );
}
