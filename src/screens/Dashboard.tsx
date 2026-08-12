import { useMemo } from 'react';
import { useData } from '../hooks/useDataset';
import {
  budgetDonutData,
  budgetTotals,
  buildAlerts,
  cardPosition,
  deriveBalance,
  lowestProjected,
  num,
  projectCashflow,
} from '../lib/calculations';
import { money, monthLabel, shortDate, today } from '../lib/format';
import { AlertsPanel } from '../components/AlertsPanel';
import { BudgetDonut, CashflowChart } from '../components/charts';
import { Derived, SaveStatus, ScreenHead, Stat } from '../components/ui';
import { MoneyField } from '../components/Field';
import type { Screen } from '../types';

export function Dashboard({ onNavigate }: { onNavigate: (screen: Screen, recordId?: string) => void }) {
  const { data, save, patchRow } = useData();
  const asOf = today();

  const view = useMemo(() => {
    const totals = budgetTotals(data.budgetLines);
    const balance = deriveBalance(data, asOf);
    const months = projectCashflow(data, asOf);
    return {
      totals,
      balance,
      months,
      low: lowestProjected(months),
      card: cardPosition(data, asOf),
      alerts: buildAlerts(data, asOf),
      floor: num(data.settings.buffer_floor),
      restated: num(data.settings.opening_balance),
    };
  }, [data, asOf]);

  const { totals, balance, months, low, card, alerts, floor } = view;
  const paidShare = totals.total > 0 ? totals.paid / totals.total : 0;
  const cardShare = totals.total > 0 ? totals.outstandingCard / totals.total : 0;
  const mortgage = data.cashflowEvents.find((e) => e.label === 'Mortgage payment' && e.in_scope_2026);

  return (
    <>
      <ScreenHead title="Home" sub={`As at ${shortDate(asOf)}`} right={<SaveStatus state={save} />} />
      <div className="screen">
        <section style={{ marginTop: 16 }}>
          <div className="stat-grid">
            <Stat
              label="Total project cost"
              value={
                <Derived
                  label="Total project cost"
                  formula="Sum of every budget line except DESCOPED. VAT-inclusive."
                >
                  {money(totals.total)}
                </Derived>
              }
              hero
              note={`${money(totals.paid)} paid · ${money(totals.outstanding)} outstanding`}
            />
            <Stat
              label="Current bank balance"
              value={
                <Derived
                  label="Current bank balance"
                  formula={`${money(balance.openingBalance)} opening at ${shortDate(
                    balance.openingDate,
                  )} + ${money(balance.eventsIn)} in − ${money(balance.eventsOut)} out − ${money(
                    balance.cashOut,
                  )} cash payments since.`}
                >
                  {money(balance.derived)}
                </Derived>
              }
              note={`Last restated ${money(balance.openingBalance)} on ${shortDate(balance.openingDate)}`}
              small
            />
            <Stat
              label="Lowest projected balance"
              value={
                <Derived
                  label="Lowest projected balance"
                  formula="Lowest month-end balance between now and 31 Dec 2026, after inflows, scheduled outflows and phased build spend."
                >
                  {low ? money(low.closing) : '—'}
                </Derived>
              }
              note={low ? `${monthLabel(low.month)} · floor ${money(floor)}` : undefined}
              tone={low && low.closing < floor ? 'critical' : undefined}
              small
            />
          </div>
        </section>

        <section>
          <h2>Alerts</h2>
          <AlertsPanel alerts={alerts} onOpen={(a) => onNavigate(a.link.screen, a.link.recordId)} />
        </section>

        <section>
          <h2>Progress</h2>
          <div className="card">
            <div className="progress" aria-label="Paid against outstanding">
              <span className="paid" style={{ width: `${paidShare * 100}%` }} />
              <span className="card-spend" style={{ width: `${cardShare * 100}%` }} />
            </div>
            <div className="progress-legend">
              <span>
                <i style={{ background: 'var(--ink)' }} />
                Paid {money(totals.paid)}
              </span>
              <span>
                <i style={{ background: 'var(--ink-3)' }} />
                Outstanding card {money(totals.outstandingCard)}
              </span>
              <span>
                <i style={{ background: 'var(--surface-2)' }} />
                Outstanding cash {money(totals.outstandingCash)}
              </span>
            </div>
            {totals.tbcCount > 0 && (
              <div className="flag">
                {totals.tbcCount} unpriced TBC line{totals.tbcCount > 1 ? 's' : ''} carrying £0 —{' '}
                {totals.tbcLines.map((l) => l.item).join(', ')}
              </div>
            )}
          </div>
        </section>

        {mortgage && mortgage.amount === 0 && (
          <section>
            <h2>Required input</h2>
            <div className="card">
              <div className="inline-between" style={{ marginBottom: 10 }}>
                <strong>Mortgage payment</strong>
                <span className="pill tbc">Not yet set</span>
              </div>
              <p className="muted" style={{ marginBottom: 12 }}>
                Seeded at £0 on {shortDate(mortgage.event_date)}. Until it carries a figure, every
                projection below overstates the November balance.
              </p>
              <MoneyField
                label="Mortgage payment"
                help="Cash out on 1 Nov 2026. Saved as you type."
                value={mortgage.amount}
                onCommit={(amount) => patchRow('cashflow_events', mortgage.id, { amount })}
              />
            </div>
          </section>
        )}

        <section>
          <h2>Cashflow to 31 Dec 2026</h2>
          <CashflowChart months={months} floor={floor} />
        </section>

        <section>
          <h2>Card position</h2>
          <div className="card">
            <div className="stat-grid">
              <div>
                <div className="stat-label">Accrued, not settled</div>
                <div className="stat-value sm money">
                  <Derived
                    label="Accrued card spend"
                    formula="Card purchases already made that have not yet hit the bank. Settled by the card settlement events, so never counted against cash twice."
                  >
                    {money(card.accrued)}
                  </Derived>
                </div>
              </div>
              <div>
                <div className="stat-label">Still to go on a card</div>
                <div className="stat-value sm money">{money(card.upcoming)}</div>
              </div>
            </div>
            <div className="divider" />
            <div className="tiny">
              Settlements of {money(card.settlementsScheduled)} scheduled for{' '}
              {card.settlementDates.map(shortDate).join(', ')}.
            </div>
          </div>
        </section>

        <section>
          <h2>Budget split</h2>
          <BudgetDonut data={budgetDonutData(data.budgetLines)} total={totals.total} />
        </section>
      </div>
    </>
  );
}
