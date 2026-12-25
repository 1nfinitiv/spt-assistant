import { useRef, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, FileSpreadsheet, CheckCircle2, ArrowRight, AlertCircle } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { jobsQuery } from "@/services/api";
import { validateFile, type FileValidation } from "@/services/import-file";
import { useSchools, post, showImport } from "@/services/session";
import { useSettings } from "@/services/settings";
import { PageHeading, DemoNotice, Panel, SelectField, Pill } from "@/components/common/shared";
import { Button } from "@/components/ui/button";
export function ImportPage() {
  const { data: jobs } = useSuspenseQuery(jobsQuery);

  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<FileValidation | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [justImported, setImported] = useState("");
  const [done, setDone] = useState(false);
  const organizations = useSchools();
  const settings = useSettings();
  const [picked, setOrganization] = useState("");
  const organization =
    picked || organizations.find((o) => o.name === settings.organization)?.id || "school1";
  const [cycle, setCycle] = useState("2025–2026");
  const [repeats, setRepeats] = useState(0);
  const [include, setInclude] = useState(false);
  const [message, setMessage] = useState("");
  const reset = () => {
    setMessage("");
    setInclude(false);
    setRepeats(0);
    setDone(false);
    setValidation(null);
    setError("");
  };
  const ready = validation?.valid.filter((r) => !r["repeat"] || include) ?? [];
  const select = (f?: File) => {
    if (!f || busy) return;
    reset();
    setFile(f);
    const y = f.name.match(/20\d{2}/)?.[0];
    if (y && +y >= 2024 && +y <= Math.max(2027, new Date().getFullYear() + 1))
      setCycle(y + "–" + (+y + 1));
    setValidation(null);
    setError("");
    setDone(false);
  };
  async function check() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      reset();
      const checked = await validateFile(file, []);
      for (const r of checked.valid) r["cycle"] = cycle;
      if (checked.valid.some((r) => !r["profile"]))
        throw Error("Для анализа нужны шкалы. Используйте исходную выгрузку СПТ 2025.");
      if (checked.valid.length > 10000)
        throw Error(
          "Найдено " +
            checked.valid.length +
            " анкет. Разделите файл на части по 10 000 анкет или меньше.",
        );
      const states = await post<string[]>("spt/check", {
        organizationId: organization,
        rows: checked.valid,
      });
      setRepeats(states.filter((s) => s === "repeat").length);
      checked.duplicates += states.filter((s) => s === "duplicate").length;
      checked.valid = checked.valid.filter((r, i) => {
        r["repeat"] = states[i] === "repeat";
        return states[i] !== "duplicate";
      });
      setValidation(checked);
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

    try {
      if (validation.valid.some((r) => !r["profile"]))
        throw Error("Для анализа нужны баллы и стэны. Используйте выгрузку СПТ.");
      const imported = await post<{ count: number; batchId: string }>("spt/import", {
        rows: ready,
        organizationId: organization,
        fileName: file.name,
      });
      setMessage("Сохранено анкет: " + imported.count + ". Дубликаты пропущены.");
      await client.invalidateQueries({ queryKey: ["jobs"] });
      await client.invalidateQueries({ queryKey: ["results"] });
      setImported(imported.batchId);
      setDone(true);
      toast.success(`Обработано ${imported.count} записей. Доступны в результатах СПТ.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось обработать файл");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Импорт данных"
        subtitle="Загрузка, проверка и обработка результатов тестирования"
      ></PageHeading>
      <DemoNotice />
      <div className="import-grid">
        <Panel title="Загрузка результатов" subtitle="Проверка данных и анализ шкал · CSV и XLSX">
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
                onChange={(v) => {
                  if (!busy) {
                    setOrganization(v);
                    reset();
                  }
                }}
                options={organizations.map((o) => ({ value: o.id, label: o.name }))}
              />
            </div>
            <div className="mt-4">
              <SelectField
                label="Учебный год импорта"
                value={cycle}
                onChange={(v) => {
                  if (!busy) {
                    setCycle(v);
                    reset();
                  }
                }}
                options={Array.from(
                  { length: Math.max(4, new Date().getFullYear() - 2022) },
                  (_, i) => 2024 + i + "–" + (2025 + i),
                ).map((value) => ({
                  value,
                  label: value + " учебный год",
                }))}
              />
            </div>
            {validation && !done && (
              <div className="mt-4 text-sm">
                {validation.duplicates > 0 && (
                  <p>
                    Пропущено дубликатов: {validation.duplicates}. Проверьте раздел «Результаты
                    СПТ», в том числе историю и архив. Для нового анализа откройте существующую
                    карточку.
                  </p>
                )}
                {repeats > 0 && (
                  <label className="block my-3">
                    <input
                      type="checkbox"
                      checked={include}
                      disabled={busy}
                      onChange={(e) => setInclude(e.target.checked)}
                    />{" "}
                    Сохранить изменённые анкеты как новые попытки ({repeats}). В сводке останется
                    последняя попытка каждого ученика. Коды:{" "}
                    {validation.valid
                      .filter((r) => r["repeat"])
                      .slice(0, 8)
                      .map((r) => String(r["Код учащегося"]))
                      .join(", ")}
                  </label>
                )}
                <strong>К загрузке: {ready.length}</strong>
              </div>
            )}
            {message && <p className="mt-3 text-success">{message}</p>}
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
              <Button disabled={!ready.length || busy || done} onClick={process}>
                {busy && validation ? "Обрабатывается…" : "Начать обработку"}
                <ArrowRight />
              </Button>
              {done || validation?.duplicates ? (
                <Button variant="outline" asChild>
                  <Link to="/results" onClick={() => showImport(justImported)}>
                    <CheckCircle2 />
                    Просмотреть результаты
                  </Link>
                </Button>
              ) : null}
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
                <p className="small-note">Выгрузка СПТ · все листы</p>
                <p className="small-note mt-4">
                  Нужны код, форма, возраст, пол, класс, категория ОВЗ, баллы и стэны. Группа риска
                  необязательна. Проверьте год и организацию перед импортом. Используйте только
                  обезличенные данные.
                </p>
                <div className="bg-accent rounded-lg p-4 mt-6 text-primary text-xs leading-relaxed">
                  Используются готовые стэны без повторной коррекции. При отсутствии группы риска
                  формируется предварительная оценка. Классы появятся автоматически. До 10 000 анкет
                  за импорт.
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
                  {[
                    "Код учащегося",
                    "Класс / группа",
                    "Возрастная категория",
                    "Форма",
                    "Шкала коррекции",
                    "Группа из файла",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {validation.rows.slice(0, 5).map((r, i) => (
                  <tr key={i}>
                    {[
                      r["Код учащегося"],
                      r["Класс / группа"],
                      r["Возрастная категория"],
                      (r["profile"] as unknown[])?.[0],
                      (r["profile"] as unknown[])?.[21],
                      r["level"],
                    ].map((v, j) => (
                      <td key={j}>{v == null || v === "" ? "—" : String(v)}</td>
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
                        <Link to="/results" onClick={() => showImport(j.id)}>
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
