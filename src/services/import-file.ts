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
  const sheet = workbook.Sheets[workbook.SheetNames[0] ?? ""];
  if (!sheet) throw new Error("Файл не содержит листов с данными.");
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  if (!rows.length) throw new Error("В файле нет записей.");
  if (!Object.keys(rows[0] ?? {}).includes("Код учащегося"))
    throw new Error("Не найдена обязательная колонка «Код учащегося». Скачайте шаблон.");
  const seen = new Set(existing);
  const valid: Record<string, unknown>[] = [];
  const problems: string[] = [];
  let errors = 0;
  let duplicates = 0;
  rows.forEach((r, i) => {
    const code = String(r["Код учащегося"]).trim();
    if (!code) {
      errors++;
      problems.push(`Строка ${i + 2}: не указан код учащегося.`);
    } else if (seen.has(code)) {
      duplicates++;
      problems.push(`Строка ${i + 2}: дубликат кода ${code}.`);
    } else {
      seen.add(code);
      valid.push(r);
    }
  });
  return { rows, valid, errors, duplicates, problems };
}
export function downloadTemplate() {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      { "Код учащегося": "ДЕМО-001", "Класс / группа": "9А", "Возрастная категория": "15–16 лет" },
      { "Код учащегося": "ДЕМО-002", "Класс / группа": "9А", "Возрастная категория": "15–16 лет" },
    ]),
    "Результаты",
  );
  XLSX.writeFile(wb, "Шаблон_СПТ.xlsx");
}
