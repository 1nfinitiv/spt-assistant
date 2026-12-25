import { describe, it, expect } from "vitest";
import { latest } from "@/services/session";
import { createResult } from "@/services/mock";
import { checkStens } from "../../backend/src/modules/normcheck";
describe("СПТ · попытки и нормативы", () => {
  it("учитывает только последнюю активную попытку в организации и цикле", () => {
    const a = createResult(1),
      older = { ...a, id: "old" };
    expect(latest([a, older])).toEqual([a]);
    expect(latest([{ ...a, archived: true }, older])).toEqual([older]);
    expect(
      latest([a, { ...older, cycle: "2000–2001" }, { ...older, organizationId: "org" }]),
    ).toHaveLength(3);
  });
  it("архив класса не возвращает предыдущую попытку", () => {
    const a = createResult(1);
    expect(latest([{ ...a, classArchived: true }, a])).toEqual([]);
  });
  it("отличает нормы формы А для слуха и общие нормы и пропускает требующие коррекции баллы", () => {
    const x = Array(38).fill(null);
    x[2] = "Женский";
    x[4] = "С нарушениями слуха (слабослышащие)";
    x[5] = 12;
    x[21] = 15;
    x[22] = 2;
    expect(checkStens(x, "А", 38).notes[0]).toContain("по таблице 2");
    x[4] = "Нормотипичный";
    expect(checkStens(x, "А", 38).notes[0]).toContain("по таблице 1");
    x[21] = 38;
    expect(checkStens(x, "А", 38).notes[0]).toContain("вручную");
  });
});
import * as XLSX from "xlsx";
import columns from "@/services/columns.json";
import { validateFile } from "@/services/import-file";

it("не принимает 1А как школьный класс и отличает учебную группу формы С", async () => {
  const row = (code: string, form: string, group: string) => [
    code,
    form,
    form === "А-130" ? 13 : 18,
    "Женский",
    group,
    "Нормотипичный",
    ...Array(16).fill(38),
    15,
    ...Array(16).fill(5),
  ];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      columns,
      row("a", "А-130", "1А"),
      row("b", "С-170", "Группа 201"),
      row("c", "А-130", "7А"),
    ]),
    "Проверка",
  );
  const bytes = XLSX.write(book, { type: "array", bookType: "xlsx" });
  const parsed = await validateFile(
    { name: "sample.xlsx", arrayBuffer: async () => bytes } as File,
    [],
  );
  expect(parsed.errors).toBe(1);
  expect(parsed.valid.map((r) => r["Код учащегося"])).toEqual(["b", "c"]);
});

import { reportLines } from "@/services/reports";
it("в сводном отчёте нет кодов учеников", () => {
  const a = createResult(1);
  const text = reportLines("Отчёт по выборке", [a]).join(" ");
  expect(text).not.toContain(a.code);
  expect(text).toContain("Приоритет работы");
  expect(reportLines("Индивидуальный отчёт", [a]).join(" ")).toContain(a.code);
});

it("сводка показывает этап и ресурс по классу, а служебная подпись скрыта", () => {
  const a = createResult(1);
  a.workState = "В работе";
  a.analysis.indicators = [
    { id: "sten8", name: "Принятие родителями", value: 9, explanation: "Фактор защиты" },
  ];
  a.analysis.recommendations[0]!.source = "ЕМ СПТ, материалы 7 и 8 · вопросы составлены командой";
  const lines = reportLines("Отчёт по выборке", [a]).join(" ");
  expect(lines).toContain("В работе - 1");
  expect(lines).toContain(a.group + " - всего 1");
  expect(lines).toContain("Принятие родителями (8–10 стэнов) - 1 из 1");
  expect(reportLines("Индивидуальный отчёт", [a]).join(" ")).not.toContain(
    "вопросы составлены командой",
  );
});

it("оформляет разделы обоих отчётов и сохраняет исходную группу", () => {
  const a = createResult(1);
  a.grounds = "Группа риска по выгрузке — низкая. Форма А.";
  for (const type of ["Индивидуальный отчёт", "Отчёт по выборке"]) {
    const lines = reportLines(type, [a]);
    expect(lines.join(" ")).not.toContain("·");
    expect(lines).toContain(
      type === "Индивидуальный отчёт" ? "1. Обучающийся" : "1. Состав выборки",
    );
    if (type === "Отчёт по выборке") expect(lines).toContain("низкая - 1");
  }
});
