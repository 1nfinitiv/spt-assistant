import rawNorms from "./norms.json" with { type: "json" };
// Lower bounds in sten order. Standard 2024: A, B, C (female, male).
// OVZ tables 8–25: for each form, hearing, vision, motor (female, male).
const tables = rawNorms as Record<string, number[]>[];
const names = "ППЗ ПВГ ПАУ СР ИМ ТР ФР ДЕ ПР ПО СА СП СЭ АН ФУ ДО".split(" ");
export function checkStens(x: unknown[], form: string, threshold: number) {
  const sex = String(x[2]).trim().toLowerCase();
  const sexIndex = /^(ж|женский|девушка)$/.test(sex) ? 0 : /^(м|мужской|юноша)$/.test(sex) ? 1 : -1;
  const f = ["А", "В", "С"].indexOf(form);
  const cat = String(x[4]).trim().toLowerCase();
  const category = /нормотип|^норма$|^нет$|без овз/.test(cat)
    ? 0
    : /слух|слабослыш/.test(cat)
      ? 1
      : /зрен|слабовид/.test(cat)
        ? 2
        : /опорно|^н?ода$/.test(cat)
          ? 3
          : -1;
  const reasons: string[] = [],
    notes = Array<string>(16).fill("");
  if (f < 0 || sexIndex < 0 || category < 0)
    return {
      notes,
      reasons: ["Невозможно выбрать таблицу нормативов. Проверьте форму, пол и категорию ОВЗ"],
      source: "Таблица не выбрана",
    };
  const idx = (category === 0 ? 2 * f : 6 + 6 * f + (category - 1) * 2) + sexIndex;
  const table = tables[idx]!;
  const ref = category ? "ЕМ СПТ-ОВЗ, таблица " + (idx + 2) : "ЕМ СПТ 2024";
  const source =
    ref +
    " · " +
    form +
    " · " +
    (sexIndex ? "юноши" : "девушки") +
    " · " +
    ["общие нормы", "слух", "зрение", "ОДА"][category];
  const diffs: string[] = [],
    missing: string[] = [];
  names.forEach((name, j) => {
    const raw = x[j + 5],
      sten = x[j + 22],
      bounds = table[name];
    if (!bounds) {
      if (sten != null || raw != null)
        reasons.push("Шкала " + name + " не предусмотрена формой " + form);
      return;
    }
    if (raw == null) {
      missing.push(name);
      return;
    }
    if (raw === 0 && name === "ПР") {
      notes[j] = "нулевое значение поддержки · уточните контекст";
      return;
    }
    if (
      typeof raw !== "number" ||
      !Number.isInteger(raw) ||
      raw < 1 ||
      raw > (category ? 70 : 100)
    ) {
      reasons.push(name + ": балл вне таблицы");
      return;
    }
    if (j < 8 && (x[21] == null || Number(x[21]) >= threshold)) {
      notes[j] = "балл " + raw + " · сверьте поправку вручную";
      return;
    }
    const expected = bounds.filter((v) => raw >= v).length;
    notes[j] = "балл " + raw + " · по таблице " + expected;
    if (sten != null && sten !== expected) diffs.push(name);
  });
  if (missing.length) reasons.push("Нет баллов: " + missing.join(", "));
  if (diffs.length) reasons.push("Сверьте стэны с таблицей: " + diffs.join(", "));
  return { notes, reasons, source };
}
