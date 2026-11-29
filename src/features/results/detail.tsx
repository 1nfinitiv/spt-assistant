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
      <Panel title="Общая информация" action={<Pill value={result.priority} />}>
        <dl className="info-grid">
          {[
            ["Образовательная организация", organizationName(result.organizationId)],
            ["Класс / группа", result.group],
            ["Возрастная категория", result.age],
            ["Дата тестирования", formatDate(result.date)],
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
        <Panel title="Результаты анализа" subtitle="Демонстрационные значения шкал">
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
                  max={100}
                  value={i.value}
                  aria-label={i.name}
                />
                <p className="small-note mt-3">{i.explanation}</p>
              </div>
            ))}
          </div>
        </Panel>
        <Panel
          title="Рекомендации для специалиста"
          subtitle="Примеры, а не реальные методические заключения"
        >
          {result.analysis.recommendations.map((rec) => (
            <article key={rec.id} className="recommendation">
              <Pill value={rec.status} />
              <h3>{rec.title}</h3>
              <p>{rec.description}</p>
              <div className="small-note mt-3 flex gap-2 items-start">
                <BookOpen size={14} className="shrink-0 mt-1" />
                <span>{rec.source}</span>
              </div>
              <p className="mt-2">
                Основание: демонстрационное отображение результатов анкеты; официальные правила не
                применяются.
              </p>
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
