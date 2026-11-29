import { useRef, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import {
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { api, jobsQuery, resultsQuery } from "@/services/api";
import { validateFile, downloadTemplate, type FileValidation } from "@/services/import-file";
import { organizations } from "@/services/mock";
import { PageHeading, DemoNotice, Panel, SelectField, Pill } from "@/components/common/shared";
import { Button } from "@/components/ui/button";
export function ImportPage() {
  const { data: jobs } = useSuspenseQuery(jobsQuery);
  const { data: results } = useSuspenseQuery(resultsQuery);
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<FileValidation | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [organization, setOrganization] = useState("school1");
  const select = (f?: File) => {
    if (!f) return;
    setFile(f);
    setValidation(null);
    setError("");
    setDone(false);
  };
  async function check() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      setValidation(
        await validateFile(
          file,
          results.map((r) => r.code),
        ),
      );
      toast.success("Проверка файла завершена");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось прочитать файл");
    } finally {
      setBusy(false);
    }
  }
  async function process() {
    if (!file || !validation?.valid.length) return;
    setBusy(true);
    const id = crypto.randomUUID();
    try {
      await api.addJob({
        id,
        name: file.name,
        date: new Date().toLocaleString("ru-RU"),
        count: validation.valid.length,
        status: "Обрабатывается",
        progress: 0,
      });
      await client.invalidateQueries({ queryKey: ["jobs"] });
      for (let n = 20; n <= 100; n += 20) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        await api.progressJob(id, n);
        await client.invalidateQueries({ queryKey: ["jobs"] });
      }
      await api.importResults(validation.valid, organization);
      await client.invalidateQueries({ queryKey: ["results"] });
      setDone(true);
      toast.success(`Обработано ${validation.valid.length} записей. Доступны в результатах СПТ.`);
    } catch {
      setError("Обработка не завершена. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Импорт данных"
        subtitle="Загрузка, проверка и обработка результатов тестирования"
      >
        <Button variant="outline" onClick={downloadTemplate}>
          <Download />
          Скачать шаблон XLSX
        </Button>
      </PageHeading>
      <DemoNotice />
      <div className="import-grid">
        <Panel title="Загрузка результатов" subtitle="Демонстрационная обработка · CSV и XLSX">
          <div className="section-content">
            <div
              className={`drop-zone ${drag ? "dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                if (!busy) select(e.dataTransfer.files[0]);
              }}
            >
              <div className="drop-icon">
                <Upload size={25} />
              </div>
              <h3>{file ? file.name : "Перетащите файл сюда"}</h3>
              <p>
                {file
                  ? `${(file.size / 1024).toFixed(1)} КБ · ${done ? "Обработка завершена" : "Файл выбран"}`
                  : "или выберите его на компьютере · XLSX, CSV"}
              </p>
              <input
                ref={input}
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={(e) => select(e.target.files?.[0])}
              />
              <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
                <FileSpreadsheet />
                {file ? "Выбрать другой файл" : "Выбрать файл"}
              </Button>
            </div>
            <div className="mt-5">
              <label className="field-label">Образовательная организация</label>
              <SelectField
                label="Организация для импорта"
                value={organization}
                onChange={setOrganization}
                options={organizations.map((o) => ({ value: o.id, label: o.name }))}
              />
            </div>
            {error && (
              <p className="text-error mt-4 flex items-center gap-2" role="alert">
                <AlertCircle size={15} />
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-3 mt-5">
              <Button variant="outline" disabled={!file || busy || done} onClick={check}>
                {busy && !validation ? "Проверяется…" : "Проверить файл"}
              </Button>
              <Button disabled={!validation?.valid.length || busy || done} onClick={process}>
                {busy && validation ? "Обрабатывается…" : "Начать обработку"}
                <ArrowRight />
              </Button>
              {done && (
                <Button variant="outline" asChild>
                  <Link to="/results">
                    <CheckCircle2 />
                    Просмотреть результаты
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </Panel>
        <Panel
          title="Проверка данных"
          subtitle={validation ? "Проверка завершена" : "Ожидает загрузки файла"}
        >
          <div className="section-content">
            {validation ? (
              <>
                <div className="grid grid-cols-2 gap-5 mb-5">
                  {[
                    ["Всего строк", validation.rows.length],
                    ["Корректных записей", validation.valid.length],
                    ["С ошибками", validation.errors],
                    ["Дубликатов", validation.duplicates],
                  ].map(([l, v]) => (
                    <div key={l}>
                      <p className="small-note">{l}</p>
                      <strong className="text-2xl block mt-1">{v}</strong>
                    </div>
                  ))}
                </div>
                {validation.problems.length ? (
                  <div className="max-h-48 overflow-auto">
                    {validation.problems.map((p, i) => (
                      <p key={i} className="text-error mb-2">
                        {p}
                      </p>
                    ))}
                  </div>
                ) : (
                  <div className="text-success flex items-center gap-2 text-xs">
                    <CheckCircle2 size={17} />
                    Проблем не обнаружено
                  </div>
                )}
                <p className="small-note mt-4">
                  Записи с ошибками и дубликаты не будут импортированы.
                </p>
              </>
            ) : (
              <>
                <p className="small-note">Обязательная колонка: «Код учащегося».</p>
                <p className="small-note mt-4">
                  Дополнительные поля: класс / группа, возрастная категория. Используйте только
                  обезличенные данные.
                </p>
                <div className="bg-accent rounded-lg p-4 mt-6 text-primary text-xs leading-relaxed">
                  Файлы проверяются в вашем браузере. Официальный анализ СПТ не выполняется.
                </div>
              </>
            )}
          </div>
        </Panel>
      </div>
      {validation && (
        <Panel title="Предварительный просмотр" subtitle="Первые 5 записей выбранного файла">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {Object.keys(validation.rows[0] ?? {}).map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {validation.rows.slice(0, 5).map((r, i) => (
                  <tr key={i}>
                    {Object.values(r).map((v, j) => (
                      <td key={j}>{String(v)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <div className="mt-6 mb-6">
        <Panel title="Журнал импорта" subtitle="История загрузки и обработки файлов">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Название файла</th>
                  <th>Дата загрузки</th>
                  <th>Записей</th>
                  <th>Статус</th>
                  <th>Прогресс</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td>
                      <span className="flex items-center gap-2 font-semibold">
                        <FileSpreadsheet size={16} className="text-primary" />
                        {j.name}
                      </span>
                    </td>
                    <td>{j.date}</td>
                    <td>{j.count}</td>
                    <td>
                      <Pill value={j.progress === 100 ? "done" : "processing"} label={j.status} />
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <progress
                          max={100}
                          value={j.progress}
                          className="w-20 h-1 accent-primary"
                          aria-label={`Прогресс ${j.name}`}
                        />
                        {j.progress}%
                      </div>
                    </td>
                    <td>
                      <Button variant="ghost" size="sm" asChild>
                        <Link to="/results">
                          Результаты
                          <ArrowRight />
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
