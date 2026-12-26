// Charts, built on Recharts with one set of rules: categorical hues in a fixed order, thin bars with a rounded data
// end, 2px lines, 8px markers with a surface ring, hairline grid, a hover tooltip on every chart, and a legend
// whenever there is more than one series. Every chart's numbers are also shown in a table on its page.
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart,
  Tooltip, XAxis, YAxis, ZAxis,
} from "recharts";
import type { ReactNode } from "react";

/** Categorical slots, always assigned in this order (validated for color-vision deficiency). */
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
/** Win / loss: the blue-red diverging pair; a tie is the neutral gray. */
export const RESULT_COLOR: Record<string, string> = { W: "#257de0", L: "#ec4647", T: "#9c9c9c" };
const INK = { secondary: "#666666", grid: "#e7e7e7", axis: "#c2c2c2", surface: "#ffffff" };

const axisProps = {
  stroke: INK.axis, tick: { fill: INK.secondary, fontSize: 12 }, tickLine: false,
} as const;

function TipBox({ title, rows }: { title?: ReactNode; rows: { color?: string; label: ReactNode; value: ReactNode; line?: boolean }[] }) {
  return (
    <div className="chart-tip">
      {title && <div className="chart-tip-title">{title}</div>}
      {rows.map((r, i) => (
        <div key={i} className="chart-tip-row">
          {r.color && <span className={r.line ? "key-line" : "key-dot"} style={{ background: r.color }} />}
          <strong>{r.value}</strong> <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items, line }: { items: { label: string; color: string }[]; line?: boolean }) {
  return (
    <div className="chart-legend">
      {items.map((i) => (
        <span key={i.label}><span className={line ? "key-line" : "key-dot"} style={{ background: i.color }} />{i.label}</span>
      ))}
    </div>
  );
}

/** Point margin by week: bars up for wins, down for losses. */
export function MarginChart({ games }: { games: { week: number; label: string; margin: number; result: string }[] }) {
  return (
    <figure className="chart">
      <figcaption>Point margin by week</figcaption>
      <Legend items={[{ label: "Win", color: RESULT_COLOR.W }, { label: "Loss", color: RESULT_COLOR.L }]} />
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={games} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} />
          <XAxis dataKey="week" {...axisProps} tickFormatter={(w) => `W${w}`} />
          <YAxis {...axisProps} axisLine={false} />
          <ReferenceLine y={0} stroke={INK.axis} />
          <Tooltip cursor={{ fill: "rgba(11,11,11,0.04)" }} content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload as (typeof games)[number] | undefined;
            return d ? <TipBox title={`Week ${d.week}`} rows={[{ color: RESULT_COLOR[d.result], value: d.margin > 0 ? `+${d.margin}` : d.margin, label: d.label }]} /> : null;
          }} />
          <Bar dataKey="margin" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {games.map((g) => <Cell key={g.week} fill={RESULT_COLOR[g.result]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

/** One measure across categories, one color. Each bar's count shows in the tooltip and under the axis label. */
export function CategoryBars({ title, data, valueLabel, domain, unit = "" }: {
  title: string; data: { key: string; value: number; n: number }[]; valueLabel: string;
  domain?: [number, number]; unit?: string;
}) {
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} />
          <XAxis dataKey="key" {...axisProps} interval={0} height={48}
            tick={({ x, y, payload, index }) => (
              <g transform={`translate(${x},${y})`}>
                <text textAnchor="middle" fill={INK.secondary} fontSize={11} dy={12}>{String(payload.value).slice(0, 14)}</text>
                <text textAnchor="middle" fill={INK.secondary} fontSize={10} dy={26}>n={data[index]?.n}</text>
              </g>
            )} />
          <YAxis {...axisProps} axisLine={false} domain={domain} unit={unit} />
          <ReferenceLine y={0} stroke={INK.axis} />
          <Tooltip cursor={{ fill: "rgba(11,11,11,0.04)" }} content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload as (typeof data)[number] | undefined;
            return d ? <TipBox title={d.key} rows={[{ color: SERIES[0], value: `${d.value}${unit}`, label: valueLabel },
              { value: d.n, label: d.n === 1 ? "game or player" : "games or players" }]} /> : null;
          }} />
          <Bar dataKey="value" fill={SERIES[0]} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

export interface LineSeries { id: string; label: string; color: string; points: Map<string, number> }

/** Lines over ordered x labels (seasons, snapshots, games). Colors come from the caller so they follow the entity. */
export function LinesChart({ title, x, series, valueLabel }: { title: string; x: string[]; series: LineSeries[]; valueLabel: string }) {
  const data = x.map((label) => ({ label, ...Object.fromEntries(series.map((s) => [s.id, s.points.get(label) ?? null])) }));
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      {series.length > 1 && <Legend line items={series.map((s) => ({ label: s.label, color: s.color }))} />}
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...axisProps} axisLine={false} domain={["auto", "auto"]} />
          <Tooltip cursor={{ stroke: INK.axis }} content={({ active, label, payload }) => active && payload?.length ? (
            <TipBox title={label} rows={payload.filter((p) => p.value != null).map((p) => {
              const s = series.find((x) => x.id === p.dataKey)!;
              return { color: s.color, line: true, value: p.value as number, label: series.length > 1 ? s.label : valueLabel };
            })} />
          ) : null} />
          {series.map((s) => (
            <Line key={s.id} dataKey={s.id} stroke={s.color} strokeWidth={2} connectNulls isAnimationActive={false}
              dot={{ r: 4, fill: s.color, stroke: INK.surface, strokeWidth: 2 }} activeDot={{ r: 5, stroke: INK.surface, strokeWidth: 2 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

export interface ScatterPoint { x: number; y: number; result: string | null; label: string }

/** Games as dots, colored by result (W / L / T). */
export function ResultScatter({ title, points, xLabel, yLabel }: { title: string; points: ScatterPoint[]; xLabel: string; yLabel: string }) {
  const groups = (["W", "L", "T"] as const).map((r) => ({ r, pts: points.filter((p) => p.result === r) })).filter((g) => g.pts.length);
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <Legend items={groups.map((g) => ({ label: { W: "Win", L: "Loss", T: "Tie" }[g.r], color: RESULT_COLOR[g.r] }))} />
      <ResponsiveContainer width="100%" height={260}>
        <ScatterChart margin={{ top: 8, right: 12, bottom: 16, left: -8 }}>
          <CartesianGrid stroke={INK.grid} />
          <XAxis type="number" dataKey="x" name={xLabel} {...axisProps} domain={["auto", "auto"]}
            label={{ value: xLabel, position: "insideBottom", offset: -10, fill: INK.secondary, fontSize: 12 }} />
          <YAxis type="number" dataKey="y" name={yLabel} {...axisProps} domain={["auto", "auto"]} />
          <ZAxis range={[64, 64]} />
          <Tooltip cursor={false} content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload as ScatterPoint | undefined;
            return d ? <TipBox title={d.label} rows={[{ color: RESULT_COLOR[d.result ?? "T"], value: d.x, label: xLabel }, { value: d.y, label: yLabel }]} /> : null;
          }} />
          {groups.map((g) => (
            <Scatter key={g.r} data={g.pts} fill={RESULT_COLOR[g.r]} stroke={INK.surface} strokeWidth={2} isAnimationActive={false} />
          ))}
        </ScatterChart>
      </ResponsiveContainer>
    </figure>
  );
}

/** Give each picked entity the first free color slot, so colors stay put when others are added or removed. */
export function assignColors(ids: string[], previous: Map<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const id of ids) if (previous.has(id)) out.set(id, previous.get(id)!);
  for (const id of ids) {
    if (out.has(id)) continue;
    const used = new Set(out.values());
    out.set(id, SERIES.find((c) => !used.has(c)) ?? SERIES[SERIES.length - 1]);
  }
  return out;
}
