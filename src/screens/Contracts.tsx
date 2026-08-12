import { useEffect, useMemo, useRef } from 'react';
import { useData } from '../hooks/useDataset';
import { allDrawdowns, paidOnInvoice } from '../lib/calculations';
import { money, pct, shortDate } from '../lib/format';
import { Derived, SaveStatus, ScreenHead, StatusPill } from '../components/ui';
import type { Screen } from '../types';

/** One card per contract, with its drawdown bar and the invoices behind it. */
export function Contracts({
  focusId,
  onNavigate,
}: {
  focusId?: string;
  onNavigate: (screen: Screen, recordId?: string) => void;
}) {
  const { data, save } = useData();
  const drawdowns = useMemo(() => allDrawdowns(data.contracts, data.invoices), [data]);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!focusId) return;
    refs.current[focusId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusId]);

  const totalValue = drawdowns.reduce((a, d) => a + d.contract.contract_value, 0);
  const totalInvoiced = drawdowns.reduce((a, d) => a + d.invoiced, 0);

  return (
    <>
      <ScreenHead
        title="Contracts"
        sub={`${money(totalInvoiced)} invoiced of ${money(totalValue)} committed`}
        right={<SaveStatus state={save} />}
      />
      <div className="screen">
        {drawdowns.map((d) => (
          <div
            key={d.contract.contract_ref}
            className="card"
            style={{ marginTop: 12 }}
            ref={(el) => {
              refs.current[d.contract.contract_ref] = el;
            }}
          >
            <div className="inline-between">
              <div className="row-main">
                <div className="row-title">{d.contract.name}</div>
                <div className="row-sub">
                  {d.contract.supplier} · {d.contract.contract_ref}
                </div>
              </div>
              <span className="money" style={{ fontWeight: 600 }}>
                {money(d.contract.contract_value)}
              </span>
            </div>

            <div className="bar-track">
              <div
                className={`bar-fill${d.overdrawn ? ' over' : ''}`}
                style={{ width: `${Math.min(100, d.pctDrawn * 100)}%` }}
              />
            </div>

            <div className="progress-legend" style={{ justifyContent: 'space-between' }}>
              <span>{pct(d.pctDrawn)} drawn · {money(d.invoiced)} invoiced</span>
              <span>
                <Derived
                  label="Contract remaining"
                  formula={`${money(d.contract.contract_value)} contract − ${money(
                    d.invoiced,
                  )} invoiced. Never entered by hand.`}
                >
                  {money(d.remaining)} left
                </Derived>
              </span>
            </div>

            {d.overdrawn && (
              <div className="flag">Invoiced beyond the contract value by {money(-d.remaining)}</div>
            )}

            {d.contract.notes && <div className="tiny" style={{ marginTop: 8 }}>{d.contract.notes}</div>}

            {d.invoices.length > 0 && (
              <>
                <div className="divider" />
                {d.invoices.map((inv) => (
                  <button
                    key={inv.id}
                    className="row"
                    style={{ padding: '10px 0' }}
                    onClick={() => onNavigate('invoices', inv.invoice_ref)}
                  >
                    <span className="row-main">
                      <span className="row-title" style={{ fontSize: 14 }}>
                        {inv.invoice_ref}
                      </span>
                      <span className="row-sub">
                        {shortDate(inv.invoice_date)} ·{' '}
                        {money(paidOnInvoice(inv.invoice_ref, data.payments))} paid
                      </span>
                    </span>
                    <span className="row-right">
                      <span className="money">{money(inv.amount)}</span>
                      <StatusPill status={inv.status} />
                    </span>
                  </button>
                ))}
              </>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
