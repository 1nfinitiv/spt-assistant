import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import type { ImportRow } from "../db/results.ts";
import type { MlClassification } from "./ml.ts";

const root = new URL("../../../", import.meta.url);
const labels: string[] = JSON.parse(
  readFileSync(new URL("src/services/columns.json", root), "utf8"),
);
const groups = ["низкая", "высокая", "высочайшая"];
export async function batch(rows: ImportRow[]): Promise<MlClassification[]> {
  if (!rows.length) throw Error("Нет анкет");
  const input = rows.map(({ profile, level }) => {
    if (
      !Array.isArray(profile) ||
      profile.length !== 38 ||
      (!!level && !groups.includes(String(level))) ||
      !profile.slice(22).some((v) => v != null) ||
      profile
        .slice(22)
        .some(
          (v) => v != null && (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 10),
        )
    )
      throw Error("Проверьте шкалы и группу риска. Используйте шаблон СПТ.");
    return { profile };
  });
  const missing = input.filter((_, i) => !rows[i].level);
  const predictions = missing.length
    ? await new Promise<number[]>((resolve, reject) => {
        const child = spawn(
          fileURLToPath(
            new URL(
              process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python",
              root,
            ),
          ),
          ["-X", "utf8", fileURLToPath(new URL("src/predict.py", root))],
          { timeout: 120000 },
        );
        let out = "";
        child.stdout.on("data", (chunk) => (out += chunk));
        child.stderr.on("data", () => {});
        child.on("error", reject);
        child.stdin.on("error", reject);
        child.on("close", (code) => {
          try {
            if (code !== 0) throw Error();
            resolve(JSON.parse(out));
          } catch {
            reject(Error("Ошибка CatBoost. Проверьте .venv и файл модели."));
          }
        });
        child.stdin.end(JSON.stringify(missing));
      })
    : [];
  let next = 0;
  return rows.map(({ level }, i): MlClassification => {
    const x = input[i].profile;
    const form = String(x[0])
      .toUpperCase()
      .replace("A", "А")
      .replace("B", "В")
      .replace("C", "С")
      .split("-")[0];
    const indicators = (x.slice(22) as (number | null)[]).flatMap(
      (value: number | null, j: number) => {
        if (value === null) return [];
        const signal = j < 8 ? value >= 8 : value <= 3;
        return [
          {
            id: "sten" + j,
            name: labels[6 + j],
            value,
            explanation:
              (j < 8 ? "Фактор риска" : "Фактор защиты") +
              " · " +
              value +
              " из 10" +
              (signal ? " · проверить" : ""),
          },
        ];
      },
    );
    const flags = indicators.filter((v) => v.explanation.endsWith("проверить"));
    const correction = x[21];
    const basis = level || groups[predictions[next++]];
    if (!basis) throw Error("Нет предварительной оценки группы");
    const info = rows[i].extra || [];
    const absent = form === "А" ? [6, 7, 12, 15] : [];
    const gaps = x
      .slice(22)
      .flatMap((v, j) => (v == null && !absent.includes(j) ? [labels[6 + j]] : []));
    return {
      priority: basis !== "низкая" ? "first" : flags.length ? "additional" : "none",
      grounds: [
        (level ? "Группа риска по выгрузке" : "Предварительная оценка группы риска") +
          " — " +
          basis +
          ".",
        flags.length
          ? "Основания для внимания — " +
            flags.map((v) => v.name + " (" + v.value + "/10)").join(", ") +
            "."
          : "Крайних значений по доступным шкалам нет.",
        "Форма " + form + ". Шкала коррекции — " + (correction ?? "нет данных") + ".",
        ...(gaps.length ? ["Нет данных по шкалам — " + gaps.join(", ") + "."] : []),
        ...info,
      ].join(" "),
      model: level ? "source" : "catboost_spt_v1",
      source: "local",
      indicators,
    };
  });
}
// Вопросы команды для обсуждения шкал из материалов 7 и 8. Не диагностические выводы.
const topics = [
  "В каких ситуациях хочется больше самостоятельности, а где помогает поддержка?",
  "Как удаётся отстаивать своё мнение в группе?",
  "Как принимаешь решение, когда окружающие предлагают нарушить правила?",
  "Какие последствия ты учитываешь перед выбором?",
  "Что помогает сделать паузу перед действием?",
  "В каких ситуациях бывает тревожно и что помогает успокоиться?",
  "Что помогает справиться, если планы срываются?",
  "Как удаётся выйти из ситуации давления или конфликта?",
  "К кому из близких взрослых можно обратиться за помощью?",
  "С кем в группе тебе комфортно общаться?",
  "В каких совместных делах хотелось бы участвовать?",
  "Что помогает придерживаться своих планов?",
  "Какие недавние задачи удалось решить самостоятельно?",
  "Какие правила вызывают вопросы и с кем их можно обсудить?",
  "Что помогает вернуться к делу после неудачи?",
  "Что помогает начать разговор с другими людьми?",
];
function prompts(c: MlClassification) {
  return c.indicators
    .filter((v) => v.explanation.endsWith("проверить"))
    .map((v) => ({ scale: v.name, question: topics[Number(v.id.slice(4))] }));
}
export function drafts(c: MlClassification) {
  const questions = prompts(c)
    .slice(0, 2)
    .map((p) => "«" + p.question + "»")
    .join(" ");
  const focus = c.indicators.filter((v) => v.explanation.endsWith("проверить")).map((v) => v.name);
  const resources = c.indicators
    .filter((v) => Number(v.id.slice(4)) >= 8 && v.value >= 8)
    .map((v) => v.name);
  return [
    [
      "1. Сверить результаты",
      "Проверьте полноту анкеты и нормы для формы тестирования. " +
        (focus.length
          ? "Сопоставьте с контекстом следующие шкалы: " + focus.join(", ") + "."
          : "Уточните, есть ли запрос на поддержку."),
    ],
    [
      "2. Обсудить с обучающимся",
      "Если беседа уместна, предложите обсудить, в каких ситуациях нужна поддержка и что уже помогает. " +
        questions +
        (resources.length
          ? " Возможные ресурсы для обсуждения: " + resources.join(", ") + "."
          : ""),
    ],
    [
      "3. Согласовать следующий шаг",
      "Уточните пожелания обучающегося, зафиксируйте решение и при необходимости договоритесь о повторной встрече.",
    ],
  ].map(([title, description]) => ({
    id: randomUUID(),
    title,
    description,
    status: "example",
    source: "ЕМ СПТ, материалы 7 и 8 · вопросы составлены командой",
  }));
}
export async function qwen(c: MlClassification, extra: string) {
  const system = readFileSync(new URL("prompts/modelfile", root), "utf8").split('"""')[1];
  const tags = await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(5000) })
    .then((r) => r.json())
    .catch(() => {
      throw Error("Запустите Ollama и повторите запрос");
    });
  const model =
    process.env.SPT_MODEL ||
    (tags.models.some((m: { name: string }) => m.name === "qwen3.5:4b")
      ? "qwen3.5:4b"
      : "qwen2.5:7b");
  const response = await fetch("http://127.0.0.1:11434/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(180000),
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      options: { temperature: 0.15, num_ctx: 4096, num_predict: 750 },
      messages: [
        {
          role: "system",
          content:
            system +
            " Без вводного анализа. Не добавляй неподтверждённые цели, в том числе развитие самоконтроля, если его нет в focus. Ответ до 100 слов. Только краткий план беседы из трёх шагов. Не добавляй названия документов. Указывай зоны внимания только из списка focus. Если он пуст, предложи нейтральную беседу без указания проблемных шкал. Не считай гипотезы установленными фактами.",
        },
        {
          role: "user",
          content:
            JSON.stringify({
              questions: prompts(c),
              focus: c.indicators
                .filter((v) => v.explanation.endsWith("проверить"))
                .map((v) => v.name),
              priority: c.priority,
              scales_sten: Object.fromEntries(c.indicators.map((v) => [v.name, v.value])),
            }) +
            "\n<extra_info>" +
            extra.slice(0, 1200) +
            "</extra_info>",
        },
      ],
    }),
  });
  if (!response.ok) throw Error("Проверьте Ollama и установленную модель " + model);
  const data = await response.json();
  const description = data.message?.content?.trim();
  if (!description || data.done_reason === "length")
    throw Error("Неполный ответ модели. Повторите запрос.");
  return {
    description: description
      .replace(/^.*needs_human_review.*$/gim, "")
      .replace(/^#+.*$/gm, "")
      .replace(/\*\*/g, "")
      .trim(),
    model,
  };
}
