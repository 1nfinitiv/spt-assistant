import { latest, useChoice } from "@/services/session";
import { request } from "@/services/http-api";
import { organizationName } from "@/services/mock";
import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, Users, Files, Download, Eye, Check } from "lucide-react";
import { toast } from "sonner";
import { resultsQuery } from "@/services/api";
import { filterResults } from "@/services/mock";
import { exportReport, reportLines, sectionTitle } from "@/services/reports";
import type { Filters, StudentResult } from "@/types";
import {
  PageHeading,
  DemoNotice,
  Panel,
  DataFilters,
  SelectField,
} from "@/components/common/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
const types = [
  { name: "Индивидуальный отчёт", icon: FileText },
  { name: "Отчёт по выборке", icon: Users },
];
export function Reports() {
  const { data: all } = useSuspenseQuery(resultsQuery);
  const data = latest(all);
  const [type, setType] = useChoice("reports.type", "Отчёт по выборке");
  const [filters, setFilters] = useChoice<Filters>("reports.filters", {});
  const [student, setStudent] = useChoice("reports.student", "");
  const [generated, setGenerated] = useState<{ type: string; rows: StudentResult[] } | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ type: string; date: string; count: number }[]>([]);
  const subset = filterResults(data, filters);
  const individual = type === "Индивидуальный отчёт";
  const selected = individual ? subset.filter((r) => r.id === student) : subset;
  async function generate() {
    if (!selected.length) return;
    setBusy(true);
    try {
      const rows =
        individual && import.meta.env.VITE_USE_MOCK !== "true"
          ? [await request<StudentResult>("/api/spt/results/" + encodeURIComponent(student))]
          : selected;
      setGenerated({ type, rows });
      setHistory((h) => [
        { type, date: new Date().toLocaleString("ru-RU"), count: rows.length },
        ...h,
      ]);
      toast.success("Отчёт сформирован");
    } catch {
      toast.error("Не удалось получить данные анкеты");
    } finally {
      setBusy(false);
    }
  }
  async function download(format: "docx" | "pdf" | "xlsx") {
    if (!generated) return;
    setBusy(true);
    try {
      await exportReport(format, generated.type, generated.rows);
      toast.success("Файл отчёта готов");
    } catch {
      toast.error("Не удалось создать файл отчёта");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Отчёты"
        subtitle="Выберите одну анкету или сформируйте сводку по организации, классу и периоду"
      />
      <DemoNotice />
      <div
        className="report-types"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(230px,100%),1fr))" }}
      >
        {types.map((t) => (
          <Button
            key={t.name}
            variant="outline"
            className={`report-type ${type === t.name ? "selected" : ""}`}
            onClick={() => {
              setType(t.name);
              setGenerated(null);
            }}
          >
            <t.icon size={22} />
            <span>{t.name}</span>
          </Button>
        ))}
      </div>
      <Panel title="Параметры отчёта" subtitle={type}>
        <div className="section-content">
          <div className="report-filters mb-5">
            <DataFilters
              filters={filters}
              setFilters={(f) => {
                setFilters(f);
                setStudent("");
                setGenerated(null);
              }}
              cycle
              group
            />
            {individual && (
              <SelectField
                label="Код обучающегося"
                value={student}
                onChange={(v) => {
                  setStudent(v);
                  setGenerated(null);
                }}
                options={[
                  { value: "", label: "Выберите код · " + subset.length },
                  ...subset.map((r) => ({
                    value: r.id,
                    label: [r.code, r.group, organizationName(r.organizationId), r.cycle].join(
                      " · ",
                    ),
                  })),
                ]}
              />
            )}
            <Button
              variant="outline"
              onClick={() => {
                setFilters({});
                setStudent("");
                setGenerated(null);
              }}
            >
              Сбросить фильтры
            </Button>
          </div>
          <p className="small-note mb-5">
            Проверьте выбранные организации и период. В отчёт попадут последние активные попытки за
            каждый цикл. Отклонённые рекомендации исключены.
          </p>
          <div role="status" className="mb-4 rounded-lg bg-accent p-4 text-sm">
            <strong>Анкет в отчёте · {selected.length.toLocaleString("ru-RU")}</strong>
            {!subset.length
              ? " — измените условия отбора"
              : individual && !selected.length
                ? " — выберите обучающегося"
                : " · " + new Set(selected.map((r) => r.organizationId)).size + " орг."}
          </div>
          <Button disabled={!selected.length || busy} onClick={generate}>
            <Files />
            Сформировать отчёт
          </Button>
        </div>
      </Panel>
      {generated && (
        <div className="my-6">
          <Panel
            title="Отчёт готов"
            subtitle={`${generated.type} · ${generated.rows.length} анкет`}
            action={<Check size={20} className="text-success" />}
          >
            <div className="section-content flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => setPreview(true)}>
                <Eye />
                Предварительный просмотр
              </Button>
              {(["docx", "pdf", "xlsx"] as const).map((f) => (
                <Button key={f} variant="outline" disabled={busy} onClick={() => download(f)}>
                  <Download />
                  Скачать {f.toUpperCase()}
                </Button>
              ))}
            </div>
          </Panel>
        </div>
      )}
      <div className="my-6">
        <Panel title="Сформировано на этой странице">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Тип отчёта</th>
                  <th>Дата формирования</th>
                  <th>Анкет</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h, i) => (
                  <tr key={i}>
                    <td>{h.type}</td>
                    <td>{h.date}</td>
                    <td>{h.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!history.length && <p className="small-note p-6">Отчёты ещё не сформированы.</p>}
          </div>
        </Panel>
      </div>
      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-w-2xl">
          <DialogTitle>Предварительный просмотр</DialogTitle>
          <DialogDescription>
            Черновик для специалиста · проверьте перед использованием
          </DialogDescription>
          <div
            className="max-h-[55vh] overflow-auto bg-white text-black text-left text-[12pt] leading-snug p-5 break-words"
            style={{ fontFamily: '"Times New Roman",serif' }}
          >
            {generated &&
              reportLines(generated.type, generated.rows).map((line, i) => (
                <p
                  key={i}
                  className={
                    sectionTitle(line) || i === 1
                      ? "text-left text-[14pt] font-bold mt-4 mb-2"
                      : "mb-1"
                  }
                >
                  {line}
                </p>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
