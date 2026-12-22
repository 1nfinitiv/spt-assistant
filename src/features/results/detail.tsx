import { pending, post } from "@/services/session";
import { exportReport } from "@/services/reports";
import { generatePlan } from "@/services/http-api";
import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Pencil, X, MessageSquare, BookOpen } from "lucide-react";
import { toast } from "sonner";
import { api, resultsQuery } from "@/services/api";
import { useSettings } from "@/services/settings";
import { organizationName } from "@/services/mock";
import type { Recommendation } from "@/types";
import {
  PageHeading,
  DemoNotice,
  Panel,
  Pill,
  formatDate,
  Empty,
} from "@/components/common/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
export function ResultDetail({ id }: { id: string }) {
  const { data } = useSuspenseQuery(resultsQuery);
  const client = useQueryClient();
  const settings = useSettings();
  const result = data.find((r) => r.id === id);
  const [modal, setModal] = useState<{ type: "edit" | "comment"; rec?: Recommendation } | null>(
    null,
  );
  const [text, setText] = useState("");
  const [context, setContext] = useState("");
  const [generating, setGenerating] = useState(false);
  const [busy, setBusy] = useState(false);
  async function update(rec: Recommendation, status: Recommendation["status"]) {
    setBusy(true);
    try {
      await api.updateRecommendation(id, rec.id, status, undefined, "", settings.name);
      await client.invalidateQueries({ queryKey: ["results"] });
      toast.success("Рекомендация обновлена; действие добавлено в историю");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      if (modal?.type === "edit" && modal.rec)
        await api.updateRecommendation(
          id,
          modal.rec.id,
          "edited",
          text,
          "Специалист изменил пример рекомендации.",
          settings.name,
        );
      else await api.addComment(id, text, settings.name);
      await client.invalidateQueries({ queryKey: ["results"] });
      setModal(null);
      toast.success("Изменения сохранены");
    } finally {
      setBusy(false);
    }
  }
  const mark = async (action: string) => {
    if (
      !result ||
      !confirm(
        action === "verify"
          ? "Данные и применённые поправки сверены с источником? Анкета вернётся в распределение по приоритетам без пересчёта баллов."
          : action === "recheck"
            ? "Снова отложить приоритет и вернуть анкету на проверку?"
            : action === "archive"
              ? "Убрать анкету из сводок? Её можно восстановить из архива."
              : "Восстановить анкету?",
      )
    )
      return;
    setBusy(true);
    try {
      await post("spt/mark", { ids: [id], action, user: settings.name });
      await client.invalidateQueries({ queryKey: ["results"] });
    } catch (e) {
      toast.error(String(e));
    } finally {
      setBusy(false);
    }
  };
  if (!result)
    return (
      <>
        <PageHeading title="Результат не найден" />
        <Empty />
        <Button asChild>
          <Link to="/results">К результатам</Link>
        </Button>
      </>
    );
  return (
    <>
      <Link
        to="/results"
        className="inline-flex items-center gap-2 text-muted-foreground text-xs mb-5"
      >
        <ArrowLeft size={14} />
        Все результаты СПТ
      </Link>
      <PageHeading title={result.code} subtitle={`Индивидуальный результат · ${result.id}`}>
        <Pill value={result.status} />
        {(["docx", "pdf", "xlsx"] as const).map((f) => (
          <Button
            key={f}
            variant="outline"
            onClick={async () => {
              try {
                await exportReport(f, "Индивидуальный отчёт", [result]);
              } catch {
                toast.error("Не удалось экспортировать файл");
              }
            }}
          >
            {f === "docx" ? "Скачать Word" : f.toUpperCase()}
          </Button>
        ))}
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => mark(result.archived ? "restore" : "archive")}
        >
          {result.archived ? "Восстановить" : "В архив"}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setText("");
            setModal({ type: "comment" });
          }}
        >
          <MessageSquare />
          Добавить комментарий
        </Button>
      </PageHeading>
      <DemoNotice />
      <div className="panel mb-4 p-4 flex flex-wrap gap-3 items-center">
        <strong className="text-sm">Попытки в этой организации</strong>
        {data
          .filter((r) => r.organizationId === result.organizationId && r.code === result.code)
          .map((r, i) => (
            <Link
              to="/results/$id"
              key={r.id}
              params={{ id: r.id }}
              className={r.id === id ? "text-primary font-bold text-xs" : "text-xs underline"}
            >
              {r.cycle} ·{" "}
              {r.createdAt ? new Date(r.createdAt).toLocaleString("ru-RU") : formatDate(r.date)}
              {r.archived ? " · архив" : ""}
              {r.id === id ? " · открыта" : ""}
            </Link>
          ))}
      </div>
      {result.archived && (
        <p className="panel p-5 mb-4">Анкета в архиве. В сводке не учитывается.</p>
      )}
      {result.review && (
        <Panel
          title={pending(result) ? "На проверку · приоритет отложен" : "Проверено специалистом"}
        >
          <div className="section-content">
            <p className="mb-3">{result.review}</p>
            {pending(result) && (
              <>
                <ol className="review-steps">
                  <li>
                    Сопоставьте код, учебный год, форму, пол и категорию ОВЗ с исходной выгрузкой.
                  </li>
                  <li>
                    Сверьте пропуски, баллы и стэны по указанной таблице. Если превышен порог шкалы
                    коррекции, уточните у оператора СПТ, применены ли поправки по действующей
                    методике.
                  </li>
                  <li>
                    Если данные нельзя подтвердить, оставьте анкету на проверке и добавьте
                    комментарий. При ошибке загрузите исправленную анкету как новую попытку.
                  </li>
                </ol>
                <p className="small-note mb-4">
                  Подтверждение открывает план беседы и включает последнюю активную попытку в
                  распределение приоритетов. Баллы и прогноз остаются прежними.
                </p>
              </>
            )}
            {!pending(result) && !result.archived && (
              <Button variant="outline" disabled={busy} onClick={() => mark("recheck")}>
                Вернуть на проверку
              </Button>
            )}
            {pending(result) && !result.archived && (
              <Button disabled={busy} onClick={() => mark("verify")}>
                Подтвердить сверку анкеты
              </Button>
            )}
          </div>
        </Panel>
      )}
      {!pending(result) && !result.archived && result.grounds.includes("CatBoost") && (
        <Panel
          title="План беседы"
          subtitle="Ответ появится под кнопкой. Каждая версия сохраняется в рекомендациях."
        >
          <div className="section-content">
            <textarea
              className="w-full border rounded-lg p-3 text-sm mb-3"
              maxLength={1200}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Дополнительные наблюдения без имён и контактов (необязательно)"
            />
            <Button
              disabled={busy}
              onClick={async () => {
                setGenerating(true);
                setBusy(true);
                try {
                  await generatePlan(id, context);
                  await client.invalidateQueries({ queryKey: ["results"] });
                  setContext("");
                  toast.success("План добавлен в рекомендации");
                  setTimeout(
                    () =>
                      document
                        .getElementById("generated-plan")
                        ?.scrollIntoView({ block: "center" }),
                    180,
                  );
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Проверьте Ollama");
                } finally {
                  setGenerating(false);
                  setBusy(false);
                }
              }}
            >
              {generating ? "Qwen готовит план…" : "Сформировать план с Qwen"}
            </Button>
            {result.analysis.recommendations
              .filter((r) => r.title.includes("черновик ИИ"))
              .slice(-1)
              .map((r) => (
                <div key={r.id} id="generated-plan" className="mt-5 bg-accent rounded-lg p-5">
                  <strong>
                    Ответ Qwen ·{" "}
                    {r.status === "rejected"
                      ? "отклонён"
                      : r.status === "edited"
                        ? "отредактирован"
                        : r.status === "confirmed"
                          ? "подтверждён"
                          : "требует проверки"}
                  </strong>
                  <p className="whitespace-pre-wrap my-3">{r.description}</p>
                  <p className="small-note">{r.source}</p>
                  <Button
                    className="mt-3"
                    variant="outline"
                    onClick={() => {
                      setText(r.description);
                      setModal({ type: "edit", rec: r });
                    }}
                  >
                    Изменить план
                  </Button>
                </div>
              ))}
          </div>
        </Panel>
      )}
      <Panel
        title="Общая информация"
        action={
          pending(result) ? (
            <Pill value="additional" label="На проверку" />
          ) : (
            <Pill value={result.priority} />
          )
        }
      >
        <dl className="info-grid">
          {[
            ["Образовательная организация", organizationName(result.organizationId)],
            ["Класс / группа", result.group],
            ["Возрастная категория", result.age],
            ["Дата импорта", formatDate(result.date)],
            ["Цикл тестирования", result.cycle],
            ["Код учащегося", result.code],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <div className="detail-grid my-6">
        <Panel
          title="Результаты анализа"
          subtitle={
            result.grounds.includes("CatBoost")
              ? "Стэны из файла · 1–10. Сверка не меняет исходные данные."
              : "Пример"
          }
        >
          <div className="section-content">
            <p className="small-note mb-5">
              {result.grounds}. Значения не используются для постановки диагноза или определения
              официальной категории.
            </p>
            {result.analysis.indicators.map((i) => (
              <div key={i.id} className="py-4 border-t border-border">
                <div className="flex justify-between text-xs mb-3">
                  <strong>{i.name}</strong>
                  <strong className="text-primary">{i.value}</strong>
                </div>
                <progress
                  className="w-full h-1.5 accent-primary"
                  max={result.grounds.includes("CatBoost") ? 10 : 100}
                  value={i.value}
                  aria-label={i.name}
                />
                <p className="small-note mt-3">{i.explanation}</p>
              </div>
            ))}
          </div>
        </Panel>
        <Panel
          title={pending(result) ? "Ожидается сверка данных" : "Рекомендации для специалиста"}
          subtitle="Шаблоны и история черновиков · требуется решение специалиста"
        >
          {!pending(result) &&
            result.analysis.recommendations.map((rec) => (
              <article key={rec.id} className="recommendation">
                <Pill value={rec.status} />
                <h3>{rec.title}</h3>
                <p
                  className={
                    rec.title.includes("черновик ИИ")
                      ? "ai-plan whitespace-pre-wrap"
                      : "whitespace-pre-wrap"
                  }
                >
                  {rec.description}
                </p>
                <div className="small-note mt-3 flex gap-2 items-start">
                  <BookOpen size={14} className="shrink-0 mt-1" />
                  <span>{rec.source}</span>
                </div>
                <div className="recommendation-actions">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || rec.status === "confirmed"}
                    onClick={() => update(rec, "confirmed")}
                  >
                    <Check />
                    Подтвердить рекомендацию
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setText(rec.description);
                      setModal({ type: "edit", rec });
                    }}
                  >
                    <Pencil />
                    Отредактировать
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy || rec.status === "rejected"}
                    onClick={() => update(rec, "rejected")}
                  >
                    <X />
                    Отклонить
                  </Button>
                </div>
              </article>
            ))}
        </Panel>
      </div>
      <Panel
        title="История изменений"
        subtitle="Все действия специалиста в демонстрационном хранилище"
      >
        {result.analysis.history.map((h, i) => (
          <div className="history-item" key={`${h.date}-${i}`}>
            <div className="flex flex-wrap justify-between gap-2">
              <strong>{h.action}</strong>
              <span className="text-muted-foreground">
                {h.date} · {h.user}
              </span>
            </div>
            {h.comment && <p>{h.comment}</p>}
          </div>
        ))}
      </Panel>
      <div className="mb-6" />
      <Dialog
        open={modal !== null}
        onOpenChange={(v) => {
          if (!v) setModal(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {modal?.type === "edit"
              ? "Редактирование примера рекомендации"
              : "Добавить комментарий"}
          </DialogTitle>
          <DialogDescription>Изменение будет записано в историю результата.</DialogDescription>
          <textarea
            aria-label="Текст изменения"
            className="modal-textarea"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button disabled={!text.trim() || busy} onClick={save}>
            Сохранить изменения
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
