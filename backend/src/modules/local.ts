import { checkStens } from "./normcheck.ts";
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
export async function batch(rows: ImportRow[]) {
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
  const predictions = await new Promise<number[]>((resolve, reject) => {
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
    child.stdin.end(JSON.stringify(input));
  });
  return rows.map(({ level }, i): MlClassification => {
    const x = input[i].profile;
    const form = String(x[0])
      .toUpperCase()
      .replace("A", "А")
      .replace("B", "В")
      .replace("C", "С")
      .split("-")[0];
    const threshold = form === "В" ? 39 : 38;
    const check = checkStens(x, form, threshold);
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
              (check.notes[j] ? " · " + check.notes[j] : "") +
              (signal ? " · проверить" : ""),
          },
        ];
      },
    );
    const flags = indicators.filter((v) => v.explanation.endsWith("проверить"));
    const correction = x[21];
    const absent = form === "А" ? [6, 7, 12, 15] : [];
    const missing = x.slice(22).filter((v, j) => v == null && !absent.includes(j)).length;
    const reasons = [...check.reasons];
    if (!["А", "В", "С"].includes(form)) reasons.push("Неизвестная форма");
    if (correction == null) reasons.push("Нет шкалы коррекции");
    else if (Number(correction) >= threshold)
      reasons.push(
        "Шкала коррекции " +
          correction +
          " при пороге " +
          threshold +
          " для формы " +
          form +
          ". Сверьте, применены ли поправки. Это не доказывает неискренность ответов",
      );
    if (missing) reasons.push("Не заполнены ожидаемые шкалы: " + missing);
    const predicted = groups[predictions[i]];
    const mismatch = !!level && predicted !== level;
    const basis = level || predicted;
    return {
      review: reasons.join(". "),
      priority:
        basis === "высочайшая"
          ? "first"
          : basis === "высокая" || flags.length || mismatch
            ? "additional"
            : "none",
      grounds:
        "Группа из файла — " +
        (level || "не указана") +
        ". Прогноз CatBoost — " +
        predicted +
        (mismatch ? " (расхождение, нужна сверка)" : "") +
        ". Форма " +
        x[0] +
        ". " +
        (flags.length
          ? "Проверить: " + flags.map((v) => v.name + " (" + v.value + ")").join(", ")
          : "Крайних значений по доступным шкалам нет") +
        ". Шкала коррекции: " +
        (correction ?? "нет данных") +
        ". Сверка нормативов: " +
        check.source +
        ". Пропущено ожидаемых шкал: " +
        missing,
      model: "catboost_spt_v1",
      source: "local",
      indicators,
    };
  });
}
export function drafts(c: MlClassification) {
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
      "Если беседа уместна, предложите обсудить, в каких ситуациях нужна поддержка и что уже помогает." +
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
    source: "Рабочий шаблон команды · требуется проверка психологом",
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
            " Ответ до 130 слов. Только краткий план беседы из трёх шагов. Не добавляй названия документов. Указывай зоны внимания только из списка focus. Если он пуст, предложи нейтральную беседу без указания проблемных шкал. Не считай гипотезы установленными фактами.",
        },
        {
          role: "user",
          content:
            JSON.stringify({
              summary: c.grounds,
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
      .replace(/\*\*/g, "")
      .trim(),
    model,
  };
}
