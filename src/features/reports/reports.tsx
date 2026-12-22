import { latest } from "@/services/session";
import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, Users, Building2, Files, Download, Eye, Check } from "lucide-react";
import { toast } from "sonner";
import { resultsQuery } from "@/services/api";
import { filterResults } from "@/services/mock";
import { exportReport, reportLines } from "@/services/reports";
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
  { name: "Групповой отчёт", icon: Users },
  { name: "Отчёт по организации", icon: Building2 },
  { name: "Сводный отчёт по циклу", icon: Files },
];
export function Reports() {
  const { data: all } = useSuspenseQuery(resultsQuery);
  const data = latest(all);
  const [type, setType] = useState("Сводный отчёт по циклу");
  const [filters, setFilters] = useState<Filters>({});
  const [student, setStudent] = useState(data[0]?.id ?? "");
  const [generated, setGenerated] = useState<{ type: string; rows: StudentResult[] } | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ type: string; date: string; count: number }[]>([]);
  function generate() {
    const rows =
      type === "Индивидуальный отчёт"
        ? data.filter((r) => r.id === student)
        : filterResults(data, filters);
    if (!rows.length) {
      toast.error("Нет результатов для выбранных условий");
      return;
    }
    setGenerated({ type, rows });
    setHistory((h) => [
      { type, date: new Date().toLocaleString("ru-RU"), count: rows.length },
      ...h,
    ]);
    toast.success("Демонстрационный отчёт сформирован");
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
      <PageHeading title="Отчёты" subtitle="Формирование и экспорт демонстрационных отчётов" />
      <DemoNotice />
      <div className="report-types">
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
            {type === "Индивидуальный отчёт" ? (
              <SelectField
                label="Код учащегося для отчёта"
                value={student}
                onChange={(v) => {
                  setStudent(v);
                  setGenerated(null);
                }}
                options={data.map((r) => ({
                  value: r.id,
                  label: r.code + " · " + r.group + " · " + r.cycle + " · " + r.id,
                }))}
              />
            ) : (
              <DataFilters
                filters={filters}
                setFilters={(f) => {
                  setFilters(f);
                  setGenerated(null);
                }}
                cycle
                group
              />
            )}
          </div>
          <p className="small-note mb-5">
            Проверьте выбранные организации и период. В отчёт попадут последние активные попытки за
            каждый цикл. Отклонённые рекомендации исключены.
          </p>
          <Button onClick={generate}>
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
        <Panel title="Сформированные отчёты">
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
          <div className="max-h-[55vh] overflow-auto text-xs leading-loose whitespace-pre-wrap border-t border-border pt-4">
            {generated && reportLines(generated.type, generated.rows).join("\n")}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
