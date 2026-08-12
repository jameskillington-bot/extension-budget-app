import { useState } from 'react';
import { useData } from '../hooks/useDataset';
import { deriveBalance, monthKey, num, phasingTotal, reweightPhasing } from '../lib/calculations';
import { money, monthLabel, pct, shortDate, today } from '../lib/format';
import { Derived, SaveStatus, ScreenHead } from '../components/ui';
import { DateField, MoneyField, NumberField } from '../components/Field';
import { supabase } from '../lib/supabase';

export function Settings({ email }: { email: string | null }) {
  const { data, save, setSetting, patchRow } = useData();
  const asOf = today();
  const balance = deriveBalance(data, asOf);
  const total = phasingTotal(data.phasing);
  const live = reweightPhasing(data.phasing, monthKey(asOf));

  const [restateTo, setRestateTo] = useState(balance.derived);
  const [restateOn, setRestateOn] = useState(asOf);

  return (
    <>
      <ScreenHead title="Settings" right={<SaveStatus state={save} />} />
      <div className="screen">
        <section style={{ marginTop: 14 }}>
          <h2>Bank balance</h2>
          <div className="card">
            <div className="stat-grid">
              <div>
                <div className="stat-label">Derived today</div>
                <div className="stat-value sm money">
                  <Derived
                    label="Derived balance"
                    formula={`${money(balance.openingBalance)} opening + ${money(
                      balance.eventsIn,
                    )} in − ${money(balance.eventsOut)} out − ${money(balance.cashOut)} cash payments since ${shortDate(
                      balance.openingDate,
                    )}.`}
                  >
                    {money(balance.derived)}
                  </Derived>
                </div>
              </div>
              <div>
                <div className="stat-label">Last restated</div>
                <div className="stat-value sm money">{money(balance.openingBalance)}</div>
                <div className="stat-note">{shortDate(balance.openingDate)}</div>
              </div>
            </div>

            <div className="divider" />

            <p className="muted" style={{ marginBottom: 12 }}>
              Restate when the derived figure drifts from the real account. It writes a new opening
              balance and date, and everything after it re-derives from there.
            </p>
            <div className="field-row">
              <MoneyField
                label="New opening balance"
                value={restateTo}
                onCommit={setRestateTo}
                help="Type the figure from the bank."
              />
              <DateField label="As at" value={restateOn} onCommit={setRestateOn} />
            </div>
            <button
              className="btn primary block"
              style={{ marginTop: 14 }}
              onClick={() => {
                void setSetting('opening_balance', restateTo.toFixed(2));
                void setSetting('opening_balance_date', restateOn);
              }}
            >
              Restate balance
            </button>
            <p className="tiny" style={{ marginTop: 8 }}>
              Drift right now: {money(balance.derived - balance.openingBalance)} since{' '}
              {shortDate(balance.openingDate)}.
            </p>
          </div>
        </section>

        <section>
          <h2>Buffer floor</h2>
          <div className="card">
            <MoneyField
              label="Buffer floor"
              help="A projected month-end below this raises a red alert."
              value={num(data.settings.buffer_floor)}
              onCommit={(v) => setSetting('buffer_floor', v.toFixed(2))}
            />
          </div>
        </section>

        <section>
          <h2>Build phasing</h2>
          <div className="card">
            <div className="inline-between" style={{ marginBottom: 4 }}>
              <span className="muted">Share of outstanding cash spend per month</span>
              <span
                className="money"
                style={{ fontWeight: 600, color: Math.abs(total - 1) > 0.0001 ? 'var(--critical)' : 'var(--positive)' }}
              >
                {pct(total, 1)}
              </span>
            </div>
            {Math.abs(total - 1) > 0.0001 && (
              <div className="flag">Phasing must sum to 100%. It currently sums to {pct(total, 1)}.</div>
            )}

            <div className="divider" />

            {data.phasing.map((row) => {
              const applied = live.find((l) => l.month === row.month);
              const historic = monthKey(row.month) < monthKey(asOf);
              return (
                <div key={row.month} className="row" style={{ padding: '10px 0' }}>
                  <span className="row-main">
                    <span className="row-title" style={{ fontSize: 15, opacity: historic ? 0.5 : 1 }}>
                      {monthLabel(monthKey(row.month))}
                    </span>
                    <span className="row-sub">
                      {historic
                        ? 'Historic — its weight is spread across the months still to come'
                        : `Applied as ${pct(applied?.pct_of_outstanding ?? 0, 1)} after re-weighting`}
                    </span>
                  </span>
                  <NumberField
                    label={`${monthLabel(monthKey(row.month))} share`}
                    value={Number((row.pct_of_outstanding * 100).toFixed(4))}
                    step="0.5"
                    suffix="%"
                    onCommit={(v) => patchRow('build_phasing', row.month, { pct_of_outstanding: v / 100 })}
                  />
                </div>
              );
            })}
            <p className="tiny">
              Re-weighting keeps the ratio between the remaining months and never loses spend — the
              seeded July 30% now sits inside Aug–Dec.
            </p>
          </div>
        </section>

        <section>
          <h2>Shares schedule</h2>
          <div className="card">
            <p className="muted" style={{ marginBottom: 12 }}>
              Editing the in-scope row rewrites its cashflow event. Nothing else recalculates — this
              is a manual override, not a live market model.
            </p>
            {data.shares.map((row) => {
              const inScope = row.vest_date <= (data.settings.horizon_end ?? '2026-12-31');
              const event = data.cashflowEvents.find(
                (e) => e.event_date === row.vest_date && e.direction === 'IN' && e.category === 'Share income',
              );
              return (
                <div key={row.id} style={{ opacity: inScope ? 1 : 0.5 }}>
                  <div className="inline-between">
                    <strong>{shortDate(row.vest_date)}</strong>
                    <span className="pill">{inScope ? 'In scope' : 'Memo only'}</span>
                  </div>
                  {inScope ? (
                    <div className="stack" style={{ marginTop: 10 }}>
                      <div className="field-row">
                        <NumberField
                          label="Shares after tax"
                          value={row.shares_after_tax ?? 0}
                          step="0.01"
                          onCommit={(v) => patchRow('shares_schedule', row.id, { shares_after_tax: v })}
                        />
                        <NumberField
                          label="Assumed price"
                          suffix="USD"
                          value={row.assumed_price_usd ?? 0}
                          step="0.01"
                          onCommit={(v) => patchRow('shares_schedule', row.id, { assumed_price_usd: v })}
                        />
                      </div>
                      <MoneyField
                        label="Net GBP"
                        help="What actually lands in the bank. Saving this rewrites the cashflow event."
                        value={row.net_gbp ?? 0}
                        onCommit={(v) => {
                          void patchRow('shares_schedule', row.id, { net_gbp: v });
                          if (event) void patchRow('cashflow_events', event.id, { amount: v });
                        }}
                      />
                      {event && (
                        <p className="tiny">
                          Linked event: {event.label}, {shortDate(event.event_date)}, {money(event.amount)}.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="tiny">
                      {money(row.net_gbp ?? 0)} net · {row.shares_after_tax} shares · excluded from every
                      number.
                    </p>
                  )}
                  <div className="divider" />
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <h2>Account</h2>
          <div className="card">
            <p className="muted">Signed in as {email ?? 'unknown'}.</p>
            <button className="btn block" style={{ marginTop: 12 }} onClick={() => void supabase.auth.signOut()}>
              Sign out
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
