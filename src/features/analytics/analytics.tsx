import { latest, pending, useSchools } from "@/services/session";
import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
  Legend,
} from "recharts";
import { FilterX } from "lucide-react";
import { resultsQuery } from "@/services/api";
import { filterResults, organizations } from "@/services/mock";
import type { Filters } from "@/types";
import { PageHeading, DemoNotice, Panel, DataFilters, Empty } from "@/components/common/shared";
import { Distribution, chartColors } from "@/components/common/charts";
import { Button } from "@/components/ui/button";
export function Analytics() {
  const { data: all } = useSuspenseQuery(resultsQuery);
  const [filters, setFilters] = useState<Filters>({});
  const organizations = useSchools();
  const data = filterResults(latest(all), filters);
  const ageData = [...new Set(data.map((r) => r.age))].sort().map((age) => ({
    name: age,
    review: data.filter((r) => r.age === age && pending(r)).length,
    none: data.filter((r) => !pending(r) && r.age === age && r.priority === "none").length,
    additional: data.filter((r) => !pending(r) && r.age === age && r.priority === "additional")
      .length,
    first: data.filter((r) => !pending(r) && r.age === age && r.priority === "first").length,
  }));
  const orgData = organizations.map((o) => ({
    name: o.shortName
      .replace("Средняя школа", "Школа")
      .replace("Педагогический колледж", "Колледж"),
    total: data.filter((r) => r.organizationId === o.id).length,
    done: data.filter((r) => r.organizationId === o.id && r.status === "done").length,
  }));
  const indicators = ["Тревожность", "Импульсивность", "Самоэффективность"].map((name) => {
    const values = data
      .filter((r) => !pending(r))
      .flatMap((r) => r.analysis.indicators.filter((i) => i.name === name).map((i) => i.value));
    return {
      name,
      value: values.length
        ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1))
        : null,
    };
  });
  let cumulative = 0;
  const dynamics = [...new Set(data.map((r) => r.date))].sort().map((day) => {
    cumulative += data.filter((r) => r.date === day && r.status === "done").length;
    return { name: day, value: cumulative };
  });
  return (
    <>
      <PageHeading title="Аналитика" subtitle="Сводные показатели и динамика тестирования" />
      <DemoNotice />
      <div className="panel mb-6">
        <div className="filter-bar border-0">
          <DataFilters cycle group filters={filters} setFilters={setFilters} />
          <Button
            variant="ghost"
            size="icon"
            title="Сбросить фильтры"
            aria-label="Сбросить фильтры аналитики"
            onClick={() => setFilters({})}
          >
            <FilterX />
          </Button>
          <span className="ml-auto text-xs text-muted-foreground">Анкет: {data.length}</span>
        </div>
      </div>
      {!data.length ? (
        <Empty />
      ) : (
        <div className="analytics-grid mb-6">
          <Panel
            title="Распределение результатов"
            subtitle="Последняя активная попытка за каждый цикл"
          >
            <Distribution data={data} />
          </Panel>
          <Panel
            title="Сравнение возрастных категорий"
            subtitle="Количество анкет по категориям внимания"
          >
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ageData} barSize={34}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--card)",
                      borderColor: "var(--border)",
                      fontSize: 11,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar name="На проверку" dataKey="review" stackId="a" fill={chartColors.muted} />
                  <Bar name="Без оснований" dataKey="none" stackId="a" fill={chartColors.none} />
                  <Bar
                    name="Дополнительное"
                    dataKey="additional"
                    stackId="a"
                    fill={chartColors.additional}
                  />
                  <Bar
                    name="Первоочередное"
                    dataKey="first"
                    stackId="a"
                    fill={chartColors.first}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel title="Распределение показателей" subtitle="Средние стэны · без анкет на проверке">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={indicators}
                  layout="vertical"
                  margin={{ left: 30, right: 20 }}
                  barSize={25}
                >
                  <CartesianGrid stroke="var(--border)" horizontal={false} />
                  <XAxis type="number" domain={[0, 10]} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--card)",
                      borderColor: "var(--border)",
                      fontSize: 11,
                    }}
                  />
                  <Bar
                    name="Среднее значение"
                    dataKey="value"
                    fill={chartColors.none}
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel title="Статистика по организациям" subtitle="Всего анкет и завершённая обработка">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={orgData} barSize={22}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--card)",
                      borderColor: "var(--border)",
                      fontSize: 11,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar
                    name="Всего анкет"
                    dataKey="total"
                    fill={chartColors.muted}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    name="Обработано"
                    dataKey="done"
                    fill={chartColors.none}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel
            title="Динамика обработки анкет"
            subtitle="Накопительное число обработанных записей"
            className="md:col-span-2"
          >
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dynamics}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} />
                  <YAxis axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--card)",
                      borderColor: "var(--border)",
                      fontSize: 11,
                    }}
                  />
                  <Area
                    name="Обработано анкет"
                    dataKey="value"
                    stroke={chartColors.none}
                    fill="var(--accent)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
