import { pending } from "@/services/session";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import type { StudentResult } from "@/types";
import { formatNumber } from "./shared";
export const chartColors = {
  none: "var(--primary)",
  additional: "var(--warning)",
  first: "var(--attention)",
  muted: "var(--chart-neutral)",
};
export function Distribution({ data }: { data: StudentResult[] }) {
  const values = [
    ...(data.some(pending)
      ? [{ key: "muted", name: "На проверку", value: data.filter(pending).length }]
      : []),
    {
      key: "none",
      name: "Без дополнительных оснований",
      value: data.filter((r) => !pending(r) && r.priority === "none").length,
    },
    {
      key: "additional",
      name: "Дополнительное внимание",
      value: data.filter((r) => !pending(r) && r.priority === "additional").length,
    },
    {
      key: "first",
      name: "Первоочередное внимание",
      value: data.filter((r) => !pending(r) && r.priority === "first").length,
    },
  ];
  return (
    <div className="chart-row">
      <div className="donut-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={values}
              dataKey="value"
              innerRadius={66}
              outerRadius={86}
              paddingAngle={3}
              stroke="none"
              startAngle={90}
              endAngle={-270}
            >
              {values.map((v) => (
                <Cell key={v.key} fill={chartColors[v.key as keyof typeof chartColors]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                background: "var(--card)",
                borderColor: "var(--border)",
                borderRadius: 7,
                fontSize: 11,
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <strong>{formatNumber(data.length)}</strong>
          <span>всего анкет</span>
        </div>
      </div>
      <div className="chart-legend">
        {values.map((v) => (
          <div key={v.key} className="legend-line">
            <span className={`legend-dot ${v.key}`} />
            <div className="text-muted-foreground">
              {v.name}
              <strong>
                {formatNumber(v.value)}{" "}
                <span className="font-normal text-muted-foreground text-[10px] ml-1">
                  {data.length ? Math.round((v.value / data.length) * 100) : 0}%
                </span>
              </strong>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
