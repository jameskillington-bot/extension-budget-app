import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { money, moneyShort, monthShort } from '../lib/format';
import type { MonthProjection } from '../lib/calculations';

/**
 * Animation is off on every series: the dashboard is read at a glance, and an
 * animated shape that mounts in a background tab never gets its first frame.
 *
 * Recharts needs real colour values, so the palette is read back off the CSS
 * custom properties. That keeps one source of truth and makes the charts follow
 * prefers-color-scheme without a second dark palette here.
 */
function usePalette() {
  const read = () => {
    const s = getComputedStyle(document.documentElement);
    const v = (name: string) => s.getPropertyValue(name).trim();
    return {
      ink: v('--ink'),
      ink2: v('--ink-2'),
      ink3: v('--ink-3'),
      border: v('--border'),
      surface2: v('--surface-2'),
      positive: v('--positive'),
      warn: v('--warn'),
      critical: v('--critical'),
    };
  };
  const [palette, setPalette] = useState(read);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setPalette(read());
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return palette;
}

function TipBox({ label, rows }: { label: string; rows: [string, number][] }) {
  return (
    <div className="tip">
      <div className="t-label">{label}</div>
      {rows.map(([k, v]) => (
        <div key={k} className="num">
          {k} {money(v)}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Cashflow: in/out bars with the closing balance as a line          */
/* ---------------------------------------------------------------- */

export function CashflowChart({ months, floor }: { months: MonthProjection[]; floor: number }) {
  const p = usePalette();
  const data = months.map((m) => ({
    month: monthShort(m.month),
    key: m.month,
    In: m.inflow,
    Out: -(m.outflow + m.buildSpend),
    outAbs: m.outflow + m.buildSpend,
    closing: m.closing,
    breach: m.belowFloor,
  }));

  return (
    <div className="card card-tight">
      <div className="chart-card">
        <ResponsiveContainer width="100%" height={230}>
          <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
            <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: p.ink3 }} />
            <YAxis
              tickFormatter={(v: number) => moneyShort(v)}
              axisLine={false}
              tickLine={false}
              width={46}
              tick={{ fill: p.ink3 }}
            />
            <ReferenceLine y={0} stroke={p.border} />
            <ReferenceLine
              y={floor}
              stroke={p.critical}
              strokeDasharray="4 4"
              label={{
                value: `floor ${moneyShort(floor)}`,
                position: 'insideTopLeft',
                fill: p.critical,
                fontSize: 10,
              }}
            />
            <Tooltip
              cursor={{ fill: p.surface2, opacity: 0.5 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof data)[number];
                return (
                  <TipBox
                    label={d.month}
                    rows={[
                      ['In', d.In],
                      ['Out', d.outAbs],
                      ['Closing', d.closing],
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="In" fill={p.positive} radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false} />
            <Bar dataKey="Out" radius={[0, 0, 4, 4]} maxBarSize={16} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.key} fill={d.breach ? p.critical : p.ink3} />
              ))}
            </Bar>
            <Line
              type="monotone"
              dataKey="closing"
              stroke={p.ink}
              strokeWidth={2}
              dot={{ r: 2.5, fill: p.ink, strokeWidth: 0 }}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="legend">
        <span>
          <i style={{ background: p.positive }} />
          In
        </span>
        <span>
          <i style={{ background: p.ink3 }} />
          Out + build spend
        </span>
        <span>
          <i style={{ background: p.ink }} />
          Closing balance
        </span>
        <span>
          <i style={{ background: p.critical }} />
          Below floor
        </span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Budget donut                                                      */
/* ---------------------------------------------------------------- */

export function BudgetDonut({
  data,
  total,
}: {
  data: { name: string; value: number; count?: number }[];
  total: number;
}) {
  const p = usePalette();
  const colours = [p.ink, p.ink2, p.warn, p.critical];
  const slices = data.filter((d) => d.value > 0);
  const tbc = data.find((d) => d.name === 'TBC');

  return (
    <div className="card card-tight">
      <div style={{ position: 'relative' }}>
        <ResponsiveContainer width="100%" height={210}>
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              innerRadius={62}
              outerRadius={92}
              paddingAngle={1.5}
              stroke="none"
              isAnimationActive={false}
            >
              {slices.map((d, i) => (
                <Cell key={d.name} fill={colours[data.findIndex((x) => x.name === d.name) % colours.length] ?? colours[i]} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as { name: string; value: number };
                return <TipBox label={d.name} rows={[['', d.value]]} />;
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeContent: 'center',
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          <div className="stat-label">Total cost</div>
          <div className="money" style={{ fontSize: 21, fontWeight: 650, letterSpacing: '-0.02em' }}>
            {money(total)}
          </div>
        </div>
      </div>
      <div className="legend">
        {data.map((d, i) => (
          <span key={d.name}>
            <i style={{ background: colours[i % colours.length] }} />
            {d.name} {d.name === 'TBC' && d.value === 0 ? `— ${tbc?.count ?? 0} unpriced` : money(d.value)}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Spend by category                                                 */
/* ---------------------------------------------------------------- */

export function CategoryBars({
  data,
}: {
  data: { category: string; paid: number; outstanding: number }[];
}) {
  const p = usePalette();
  return (
    <div className="card card-tight">
      <div className="chart-card">
        <ResponsiveContainer width="100%" height={Math.max(160, data.length * 34)}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 14, bottom: 4, left: 4 }}>
            <XAxis
              type="number"
              tickFormatter={(v: number) => moneyShort(v)}
              axisLine={false}
              tickLine={false}
              tick={{ fill: p.ink3 }}
            />
            <YAxis
              type="category"
              dataKey="category"
              width={86}
              axisLine={false}
              tickLine={false}
              tick={{ fill: p.ink2 }}
            />
            <Tooltip
              cursor={{ fill: p.surface2, opacity: 0.5 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof data)[number];
                return (
                  <TipBox
                    label={d.category}
                    rows={[
                      ['Paid', d.paid],
                      ['Outstanding', d.outstanding],
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="paid" stackId="a" fill={p.ink} maxBarSize={18} isAnimationActive={false} />
            <Bar
              dataKey="outstanding"
              stackId="a"
              fill={p.ink3}
              radius={[0, 4, 4, 0]}
              maxBarSize={18}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="legend">
        <span>
          <i style={{ background: p.ink }} />
          Paid
        </span>
        <span>
          <i style={{ background: p.ink3 }} />
          Outstanding
        </span>
      </div>
    </div>
  );
}
