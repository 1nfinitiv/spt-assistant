import { Info, SearchX } from "lucide-react";
import type { ReactNode } from "react";
import type { Filters } from "@/types";
import { organizations, priorityLabels, statusLabels, recommendationLabels } from "@/services/mock";
export function PageHeading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
export function DemoNotice() {
  return (
    <div className="demo-banner">
      <Info size={15} />
      <span>
        Демонстрационные данные. Результаты и рекомендации не являются официальными заключениями
        СПТ.
      </span>
      <span className="demo-tag">ДЕМО-РЕЖИМ</span>
    </div>
  );
}
export function Pill({ value, label }: { value: string; label?: string }) {
  const all: Record<string, string> = {
    ...priorityLabels,
    ...statusLabels,
    ...recommendationLabels,
  };
  return (
    <span className={`pill ${value}`}>
      <span className="dot" />
      {label ?? all[value] ?? value}
    </span>
  );
}
export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="panel-subtitle">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Empty({ text = "По выбранным условиям ничего не найдено" }: { text?: string }) {
  return (
    <div className="empty-state">
      <SearchX size={30} />
      <p>{text}</p>
    </div>
  );
}
export function SelectField({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  label: string;
}) {
  return (
    <select
      className="field"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
export function DataFilters({
  filters,
  setFilters,
  cycle = false,
  group = false,
}: {
  filters: Filters;
  setFilters: (f: Filters) => void;
  cycle?: boolean;
  group?: boolean;
}) {
  return (
    <>
      {cycle && (
        <SelectField
          label="Цикл тестирования"
          value={filters.cycle ?? ""}
          onChange={(v) => setFilters({ ...filters, cycle: v })}
          options={[
            { value: "", label: "Все циклы" },
            { value: "2026–2027", label: "2026–2027 учебный год" },
            { value: "2025–2026", label: "2025–2026 учебный год" },
          ]}
        />
      )}
      <SelectField
        label="Образовательная организация"
        value={filters.organization ?? ""}
        onChange={(v) => setFilters({ ...filters, organization: v })}
        options={[
          { value: "", label: "Все организации" },
          ...organizations.map((o) => ({ value: o.id, label: o.shortName })),
        ]}
      />
      <SelectField
        label="Возрастная категория"
        value={filters.age ?? ""}
        onChange={(v) => setFilters({ ...filters, age: v })}
        options={[
          { value: "", label: "Все возрастные категории" },
          ...["13–14 лет", "15–16 лет", "17–18 лет"].map((a) => ({ value: a, label: a })),
        ]}
      />
      {group && (
        <SelectField
          label="Класс / группа"
          value={filters.group ?? ""}
          onChange={(v) => setFilters({ ...filters, group: v })}
          options={[
            { value: "", label: "Все классы / группы" },
            ...Array.from(
              { length: 15 },
              (_, i) => `${7 + Math.floor(i / 3)}${["А", "Б", "В"][i % 3]}`,
            ).map((a) => ({ value: a, label: a })),
          ]}
        />
      )}
    </>
  );
}
export const formatNumber = (n: number) => n.toLocaleString("ru-RU");
export const formatDate = (v: string) => new Date(v).toLocaleDateString("ru-RU");
