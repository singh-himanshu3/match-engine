"use client";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
export const palette = ["#818cf8", "#34d6ab", "#c6abff"];
const axes = {
  axisLine: false,
  tickLine: false,
  tick: { fill: "#a1a1aa", fontSize: 11 },
  tickMargin: 8,
};
const tip = {
  backgroundColor: "#20222e",
  color: "#f4f4f5",
  border: "1px solid #3b3e50",
  borderRadius: 8,
  fontSize: 12,
};
const channels = ["Keyword", "Semantic", "Hybrid"];
export function Legend() {
  return (
    <div className="legend">
      {channels.map((s, i) => (
        <span key={s}>
          <i style={{ background: palette[i] }} />
          {s}
        </span>
      ))}
    </div>
  );
}
export type QualityRow = {
  name: string;
  Keyword: number | null;
  Semantic: number | null;
  Hybrid: number | null;
};
export function QualityChart({
  rows,
  bars = false,
}: {
  rows: QualityRow[];
  bars?: boolean;
}) {
  const common = (
    <>
      <CartesianGrid stroke="#30323e" vertical={false} strokeDasharray="3 4" />
      <XAxis interval={0} dataKey="name" {...axes} />
      <YAxis
        domain={[0, 1]}
        ticks={[0, 0.25, 0.5, 0.75, 1]}
        width={38}
        {...axes}
      />
      <Tooltip
        contentStyle={tip}
        cursor={bars ? { fill: "#ffffff08" } : { stroke: "#55596d" }}
      />
    </>
  );
  return (
    <>
      <div className="chartarea">
        <ResponsiveContainer width="100%" height="100%">
          {bars ? (
            <BarChart data={rows}>
              {common}
              {channels.map((c, i) => (
                <Bar
                  key={c}
                  dataKey={c}
                  fill={palette[i]}
                  maxBarSize={28}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          ) : (
            <LineChart
              data={rows}
              margin={{ left: 2, right: 18, top: 10, bottom: 4 }}
            >
              {common}
              {channels.map((c, i) => (
                <Line
                  key={c}
                  type="linear"
                  dataKey={c}
                  stroke={palette[i]}
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: palette[i] }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      <Legend />
    </>
  );
}
export function Coverage({
  current,
  total,
}: {
  current: number;
  total: number;
}) {
  return (
    <div
      className="coverage-donut"
      aria-label={current + " of " + total + " current"}
    >
      <PieChart width={58} height={58}>
        <Pie
          data={[
            { name: "Current", n: current },
            { name: "Pending", n: total - current },
          ]}
          dataKey="n"
          innerRadius={19}
          outerRadius={26}
          startAngle={90}
          endAngle={-270}
          stroke="none"
          isAnimationActive={false}
        >
          <Cell fill="#34d6ab" />
          <Cell fill="#353746" />
        </Pie>
        <Tooltip contentStyle={tip} />
      </PieChart>
    </div>
  );
}
