import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Files,
  FileCheck2,
  CircleAlert,
  Clock3,
  CheckCheck,
  Upload,
  CalendarDays,
  ChevronDown,
  ArrowRight,
  Building2,
  FileSpreadsheet,
  Check,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { resultsQuery, jobsQuery } from "@/services/api";
import { organizations, filterResults } from "@/services/mock";
import {
  PageHeading,
  DemoNotice,
  Panel,
  Pill,
  formatNumber,
  SelectField,
} from "@/components/common/shared";
import { Distribution } from "@/components/common/charts";
import { Button } from "@/components/ui/button";
export function Dashboard() {
  const { data: all } = useSuspenseQuery(resultsQuery);
  const { data: jobs } = useSuspenseQuery(jobsQuery);
  const [cycle, setCycle] = useState("2026–2027");
  const data = filterResults(all, { cycle });
  const done = data.filter((r) => r.status === "done").length;
  const first = data.filter((r) => r.priority === "first");
  const additional = data.filter((r) => r.priority === "additional");
  const percent = data.length ? Math.round((done / data.length) * 100) : 0;
  const metrics = [
    {
      label: "Всего анкет",
      value: formatNumber(data.length),
      foot: "В текущем цикле тестирования",
      icon: Files,
      color: "",
    },
    {
      label: "Обработано анкет",
      value: formatNumber(done),
      foot: `${percent}% от общего количества`,
      icon: FileCheck2,
      color: "text-primary bg-accent",
    },
    {
      label: "Первоочередное внимание",
      value: formatNumber(first.length),
      foot: "Требуют рассмотрения специалистом",
      icon: CircleAlert,
      color: "text-attention bg-attention-soft",
    },
    {
      label: "Дополнительное внимание",
      value: formatNumber(additional.length),
      foot: "Рекомендуется обратить внимание",
      icon: Clock3,
      color: "text-warning bg-warning-soft",
    },
    {
      label: "Обработка завершена",
      value: `${percent}%`,
      foot: `Осталось ${data.length - done} анкет`,
      icon: CheckCheck,
      color: "text-success bg-success-soft",
    },
  ];
  return (
    <>
      <PageHeading
        title="Обзор результатов СПТ"
        subtitle="Общая картина тестирования и результаты, требующие внимания"
      >
        <div className="flex items-center gap-2">
          <CalendarDays size={15} className="text-muted-foreground" />
          <SelectField
            label="Цикл обзора"
            value={cycle}
            onChange={setCycle}
            options={[
              { value: "2026–2027", label: "2026–2027 учебный год" },
              { value: "2025–2026", label: "2025–2026 учебный год" },
            ]}
          />
        </div>
        <Button asChild>
          <Link to="/import">
            <Upload />
            Импорт данных
          </Link>
        </Button>
      </PageHeading>
      <DemoNotice />
      <div className="metrics">
        {metrics.map((m) => (
          <article key={m.label} className="metric">
            <div className="metric-top">
              <span>{m.label}</span>
              <span className={`metric-icon ${m.color}`}>
                <m.icon />
              </span>
            </div>
            <div className="metric-value">{m.value}</div>
            <p className="metric-foot">{m.foot}</p>
            {m.label === "Обработка завершена" && (
              <progress
                className="w-full h-1 mt-3 accent-primary"
                value={percent}
                max={100}
                aria-label="Обработка завершена"
              />
            )}
          </article>
        ))}
      </div>
      <div className="dashboard-top">
        <Panel
          title="Распределение результатов"
          subtitle="По основаниям для внимания"
          action={
            <span className="text-[10px] text-muted-foreground flex gap-1 items-center">
              Все результаты
              <ChevronDown size={12} />
            </span>
          }
        >
          <Distribution data={data} />
        </Panel>
        <Panel
          title="Результаты по организациям"
          subtitle="Сводные данные текущего цикла"
          action={
            <Button variant="ghost" size="sm" asChild className="text-primary">
              <Link to="/analytics">
                Аналитика
                <ArrowRight />
              </Link>
            </Button>
          }
        >
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Образовательная организация</th>
                  <th>Анкет</th>
                  <th>Обработано</th>
                  <th>Внимание</th>
                  <th>Статус</th>
                </tr>
              </thead>
              <tbody>
                {organizations.map((o) => {
                  const rows = data.filter((r) => r.organizationId === o.id);
                  const completed = rows.filter((r) => r.status === "done").length;
                  return (
                    <tr key={o.id}>
                      <td>
                        <span className="org-cell">
                          <Building2 />
                          {o.shortName}
                        </span>
                      </td>
                      <td>{rows.length}</td>
                      <td>{completed}</td>
                      <td>
                        <span className="text-attention font-semibold">
                          {rows.filter((r) => r.priority !== "none").length}
                        </span>
                      </td>
                      <td>
                        <Pill
                          value={completed === rows.length ? "done" : "processing"}
                          label={completed === rows.length ? "Завершено" : "Обработка"}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="panel-footer">
            <span>Всего организаций: {organizations.length}</span>
            <Link to="/results" className="text-primary flex gap-1 items-center">
              Все результаты
              <ArrowRight size={12} />
            </Link>
          </div>
        </Panel>
      </div>
      <div className="dashboard-bottom">
        <Panel
          title="Последние действия"
          subtitle="История импорта и обработки данных"
          action={
            <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
              <Link to="/import">
                Весь журнал
                <ArrowRight />
              </Link>
            </Button>
          }
        >
          {jobs.slice(0, 3).map((j) => (
            <div className="activity-item" key={j.id}>
              <span className="activity-icon">
                <FileSpreadsheet size={17} />
              </span>
              <div>
                <strong>{j.name}</strong>
                <p>
                  <span className="text-success inline-flex items-center gap-1">
                    <Check size={11} />
                    {j.status}
                  </span>
                  <span className="mx-2">·</span>
                  {j.count} анкет
                </p>
              </div>
              <span className="activity-time">{j.date}</span>
            </div>
          ))}
        </Panel>
        <Panel
          title="Приоритетные результаты"
          subtitle="Требуют первоочередного внимания"
          action={<span className="pill first">{first.length}</span>}
        >
          {first.slice(0, 3).map((r) => (
            <Link to="/results/$id" params={{ id: r.id }} key={r.id} className="priority-item">
              <span className="avatar">
                <CircleAlert size={16} />
              </span>
              <div>
                <strong>{r.code}</strong>
                <p>
                  {organizations.find((o) => o.id === r.organizationId)?.shortName} · {r.group}{" "}
                  класс
                </p>
              </div>
              <ChevronRight size={15} />
            </Link>
          ))}
          <div className="panel-footer">
            <Link to="/results" className="text-primary flex items-center gap-2">
              Перейти к результатам
              <ArrowRight size={12} />
            </Link>
          </div>
        </Panel>
      </div>
      <div className="flex items-start gap-2 text-muted-foreground text-[10px] leading-relaxed mb-6">
        <ShieldCheck size={14} className="shrink-0 text-primary" />
        <p>
          СПТ не устанавливает факт употребления наркотических веществ и не является медицинским
          диагностическим инструментом.
          <br />
          Информация носит вспомогательный характер. Интерпретация результатов — ответственность
          педагога-психолога.
        </p>
      </div>
    </>
  );
}
