import { latest, pending, useSchools } from "@/services/session";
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
  const [cycle, setCycle] = useState("2025–2026");
  const schools = useSchools();
  const [org, setOrg] = useState("");
  const [group, setGroup] = useState("");
  const organizations = schools.filter((o) => !org || o.id === org);
  const scope = filterResults(latest(all), { cycle, organization: org });
  const data = scope.filter((r) => !group || r.group === group);
  const review = data.filter(pending);
  const processed = data.filter((r) => !pending(r));
  const done = data.filter((r) => r.status === "done").length;
  const first = processed.filter((r) => r.priority === "first");
  const additional = processed.filter((r) => r.priority === "additional");
  const percent = data.length ? Math.round((done / data.length) * 100) : 0;
  const metrics = [
    {
      label: "Учеников в выборке",
      value: formatNumber(data.length),
      foot: "Последняя активная попытка · " + cycle,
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
      label: "На проверку",
      value: formatNumber(review.length),
      foot: "Сверить достоверность и полноту",
      icon: CheckCheck,
      color: "text-success bg-success-soft",
    },
  ];
  return (
    <>
      <PageHeading
        title="Обзор результатов СПТ"
        subtitle="Текущая выборка · без архивных и предыдущих попыток"
      >
        <div className="flex items-center gap-2">
          <CalendarDays size={15} className="text-muted-foreground" />
          <SelectField
            label="Цикл обзора"
            value={cycle}
            onChange={(v) => {
              setCycle(v);
              setGroup("");
            }}
            options={[
              { value: "2027–2028", label: "2027–2028 учебный год" },
              { value: "2026–2027", label: "2026–2027 учебный год" },
              { value: "2024–2025", label: "2024–2025 учебный год" },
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
      <div className="panel mb-5">
        <div className="filter-bar">
          <SelectField
            label="Организация обзора"
            value={org}
            onChange={(v) => {
              setOrg(v);
              setGroup("");
            }}
            options={[
              { value: "", label: "Все организации" },
              ...schools.map((o) => ({ value: o.id, label: o.name })),
            ]}
          />
          <SelectField
            label="Класс обзора"
            value={group}
            onChange={setGroup}
            options={[
              { value: "", label: "Все классы" },
              ...[...new Set(scope.map((r) => r.group))]
                .sort()
                .map((value) => ({ value, label: value })),
            ]}
          />
          <span className="small-note">
            Показатели и диаграмма · {cycle} · по одной анкете на ученика в организации
          </span>
        </div>
      </div>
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
      {review.length > 0 && (
        <div className="panel mb-5 p-4 flex gap-4 items-center flex-wrap">
          <strong>На проверку · {review.length}</strong>
          <span className="small-note">Пока не входят в категории внимания</span>
          {review.slice(0, 4).map((r) => (
            <Link
              className="text-primary text-sm"
              key={r.id}
              to="/results/$id"
              params={{ id: r.id }}
            >
              {r.code}
            </Link>
          ))}
          <Link to="/results" hash="review" className="text-primary text-sm">
            К списку анкет →
          </Link>
        </div>
      )}
      <div className="dashboard-top">
        <Panel
          title="Распределение результатов"
          subtitle={cycle + " · " + (group || "все классы") + " · " + data.length + " анкет"}
          action={
            <SelectField
              label="Выборка диаграммы"
              value={org}
              onChange={(v) => {
                setOrg(v);
                setGroup("");
              }}
              options={[
                { value: "", label: "Все организации" },
                ...schools.map((o) => ({ value: o.id, label: o.shortName })),
              ]}
            />
          }
        >
          {data.length ? (
            <Distribution data={data} />
          ) : (
            <p className="section-content">
              Нет анкет за выбранный год. Измените фильтры или загрузите файл.
            </p>
          )}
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
                          {rows.filter((r) => !pending(r) && r.priority !== "none").length}
                        </span>
                      </td>
                      <td>
                        <Pill
                          value={completed === rows.length ? "done" : "processing"}
                          label={
                            !rows.length
                              ? "Нет данных"
                              : completed === rows.length
                                ? "Завершено"
                                : "Обработка"
                          }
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
          subtitle="Последние загрузки за все годы и организации"
          action={
            <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
              <Link to="/import">
                Весь журнал
                <ArrowRight />
              </Link>
            </Button>
          }
        >
          {!jobs.length && (
            <p className="section-content">Загрузите файл в разделе «Импорт данных».</p>
          )}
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
          {!first.length && (
            <p className="section-content">В выборке нет анкет с таким приоритетом.</p>
          )}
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
