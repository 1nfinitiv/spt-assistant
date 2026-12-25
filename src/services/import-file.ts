import columns from "./columns.json";
import * as XLSX from "xlsx";
export interface FileValidation {
  rows: Record<string, unknown>[];
  valid: Record<string, unknown>[];
  errors: number;
  duplicates: number;
  problems: string[];
}
export async function validateFile(file: File, existing: string[]): Promise<FileValidation> {
  if (!/\.(csv|xlsx)$/i.test(file.name)) throw new Error("Поддерживаются только файлы CSV и XLSX.");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", codepage: 65001 });
  const rows: Record<string, unknown>[] = [];
  const problems: string[] = [];
  const valid: Record<string, unknown>[] = [];
  const seen = new Set(existing);
  let errors = 0,
    duplicates = 0;
  let found = false;
  for (const name of workbook.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name]!, {
      header: 1,
      defval: "",
      blankrows: true,
    });
    const h = grid.findIndex((r) => ["Логин", "Код учащегося"].includes(String(r[0]).trim()));
    if (h < 0) {
      if (grid.some((r) => r.some(Boolean))) problems.push(name + " — нет заголовков СПТ");
      continue;
    }
    found = true;
    const header = grid[h]!.map((v) => String(v).trim());
    const full = columns.slice(1, 39).every((v, i) => header[i + 1] === v);
    if (!full && header[0] === "Логин")
      throw Error(name + " — порядок шкал отличается от образца 2025 года");
    for (let i = h + 1; i < grid.length; i++) {
      const a = grid[i]!;
      if (!a.some((v) => v !== "")) continue;
      const code = String(a[0] ?? "").trim();
      const r: Record<string, unknown> = { "Код учащегося": code };
      rows.push(r);
      const fail = (msg: string) => {
        problems.push(name + ", строка " + (i + 1) + " — " + msg);
        errors++;
      };
      if (!code) {
        fail("не указан код учащегося");
        continue;
      }
      if (seen.has(code)) {
        duplicates++;
        problems.push(
          name +
            ", строка " +
            (i + 1) +
            " — повтор кода внутри файла или списка, оставлена первая корректная строка: " +
            code,
        );
        continue;
      }
      if (full) {
        const schoolClass = String(a[4]).trim();
        if (
          /^[АAВB](-130|-170)?$/i.test(String(a[1]).trim()) &&
          /^[1-6]\s*(?:[а-яa-z]|класс)?$/iu.test(schoolClass)
        ) {
          fail("указан младший класс. Проверьте форму и класс в исходной выгрузке");
          continue;
        }
        const age = Number(a[2]);
        const values = Array.from({ length: 33 }, (_, j) => a[j + 6] ?? "").map((v) =>
          String(v).trim() === "" ? null : Number(String(v).replace(",", ".")),
        );
        const level = String(a[header.indexOf("Группа риска")] ?? "")
          .toLowerCase()
          .trim()
          .replace(/ий$/, "ая");
        if (/^([АA])(-130)?$/i.test(String(a[1])))
          for (const j of [6, 7, 12, 15]) {
            if (values[j] === 0) values[j] = null;
            if (values[17 + j] === 0) values[17 + j] = null;
          }
        const stens = values.slice(17);
        if (
          !Number.isInteger(age) ||
          age < 13 ||
          age > 100 ||
          !/^[АAВBСC](-130|-170)?$/iu.test(String(a[1]).trim()) ||
          !a[3] ||
          !schoolClass ||
          !a[4] ||
          !["", "низкая", "высокая", "высочайшая"].includes(level) ||
          values.some((v) => v !== null && (!Number.isFinite(v) || v < 0)) ||
          !stens.some(Boolean) ||
          stens.some((v) => v !== null && (!Number.isInteger(v) || v < 1 || v > 10))
        ) {
          fail("проверьте возраст, форму, пол, класс, группу риска и стэны от 1 до 10");
          continue;
        }
        const year = String(a[header.indexOf("Цикл")] || file.name).match(/20\d\d/)?.[0] || "2025";
        Object.assign(r, {
          "Класс / группа": schoolClass,
          extra: columns.slice(40, 44).flatMap((k) => {
            const v = String(a[header.indexOf(k)] ?? "").trim();
            return v ? [k + " — " + v.slice(0, 120) + "."] : [];
          }),
          "Возрастная категория":
            age < 13 || age > 18
              ? age + " лет"
              : age <= 14
                ? "13–14 лет"
                : age <= 16
                  ? "15–16 лет"
                  : "17–18 лет",
          cycle: year + "–" + (+year + 1),
          level,
          profile: [a[1], age, a[3], String(a[4]), a[5] || "MISSING", ...values],
        });
      } else Object.assign(r, Object.fromEntries(header.map((k, j) => [k, a[j]])));
      seen.add(code);
      valid.push(r);
    }
  }
  if (!found) throw Error("Не найдена обязательная колонка «Код учащегося» или «Логин».");
  if (!rows.length) throw Error("В файле нет записей.");
  return { rows, valid, errors, duplicates, problems };
}
