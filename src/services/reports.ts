import columns from "./columns.json";
import { settingsStore } from "./settings";
import type { StudentResult } from "@/types";
import { organizationName, priorityLabels } from "./mock";
export function showSource(source: string) {
  return Boolean(source) && !source.includes("вопросы составлены командой");
}
const sectionTitles = new Set([
  "1. Обучающийся",
  "2. Профиль по шкалам",
  "3. План работы",
  "4. Заключение специалиста",
  "1. Состав выборки",
  "2. Приоритет работы",
  "3. Основания для внимания",
  "4. Выраженные факторы защиты",
  "5. Классы и группы",
  "6. Работа специалиста",
  "7. Следующие шаги",
]);
export function sectionTitle(line: string) {
  return sectionTitles.has(line);
}
export function reportLines(type: string, data: StudentResult[]) {
  return buildReport(type, data).map((line) =>
    line.replace(/\s*·\s*/g, " - ").replaceAll(" — ", " - "),
  );
}
function buildReport(type: string, data: StudentResult[]) {
  const spec = settingsStore.get();
  const unique = (values: string[]) => [...new Set(values)].sort();
  const list = (values: string[]) => {
    const a = unique(values);
    return a.slice(0, 8).join(", ") + (a.length > 8 ? " и ещё " + (a.length - 8) : "");
  };
  const header = [
    "СПТ Ассистент - Для специалиста",
    type,
    ...(data.some(
      (r) =>
        r.grounds.includes("Демонстрацион") ||
        r.analysis.recommendations.some((v) => v.source.includes("Демонстрацион")),
    )
      ? ["ДЕМОНСТРАЦИОННЫЙ ОТЧЁТ"]
      : []),
    list(data.map((r) => organizationName(r.organizationId))),
    "Учебный год - " +
      list(data.map((r) => r.cycle)) +
      " - Классы и группы - " +
      list(data.map((r) => r.group)),
    spec.name + " - " + spec.role + " - " + new Date().toLocaleDateString("ru-RU"),
  ];
  const footer = ["Конфиденциально. Окончательное решение принимает педагог-психолог."];
  if (type === "Индивидуальный отчёт") {
    const r = data[0]!;
    return [
      ...header,
      "1. Обучающийся",
      r.code + " - " + r.age + " - " + priorityLabels[r.priority],
      r.grounds,
      "2. Профиль по шкалам",
      ...r.analysis.indicators.map(
        (i) =>
          i.value +
          " / 10     " +
          i.name +
          (i.explanation.endsWith("проверить") ? " - обратить внимание" : ""),
      ),
      "3. План работы",
      ...r.analysis.recommendations
        .filter((v) => v.status !== "rejected")
        .flatMap((v) => [
          v.title +
            " - " +
            {
              rejected: "отклонено",
              confirmed: "подтверждено",
              edited: "отредактировано",
              example: "черновик",
            }[v.status],
          ...v.description.split("\n"),
          ...(showSource(v.source) ? [v.source] : []),
        ]),
      "4. Заключение специалиста",
      "________________________________________________________",
      ...footer,
    ];
  }
  const classes = new Map<
    string,
    { name: string; first: number; additional: number; none: number }
  >();
  const stages = new Map<string, number>();
  for (const r of data) {
    const key = JSON.stringify([r.organizationId, r.cycle, r.group]);
    const entry = classes.get(key) ?? {
      name: [organizationName(r.organizationId), r.cycle, r.group].join(" - "),
      first: 0,
      additional: 0,
      none: 0,
    };
    entry[r.priority]++;
    classes.set(key, entry);
    const stage = r.workState || "Не рассмотрено";
    stages.set(stage, (stages.get(stage) ?? 0) + 1);
  }
  const measures = columns.slice(6, 22).map((name, j) => {
    let available = 0,
      marked = 0,
      resource = 0;
    for (const r of data) {
      const v = r.analysis.indicators.find((i) => i.name === name)?.value;
      if (v) {
        available++;
        if (j >= 8 && v >= 8) resource++;
        if (j < 8 ? v >= 8 : v <= 3) marked++;
      }
    }
    return { name, available, marked, resource };
  });
  const resources = measures.filter((v) => v.resource).sort((a, b) => b.resource - a.resource);
  const counts = measures.filter((v) => v.marked).sort((a, b) => b.marked - a.marked);
  const groups = ["низкая", "высокая", "высочайшая"].map(
    (level) =>
      level +
      " - " +
      data.filter((r) => r.grounds.startsWith("Группа риска по выгрузке — " + level + ".")).length,
  );
  return [
    ...header,
    "1. Состав выборки",
    "Последних активных анкет - " + data.length,
    "Группа риска по выгрузке",
    ...groups,
    "Предварительная оценка без исходной группы - " +
      data.filter((r) => r.grounds.startsWith("Предварительная")).length,
    "2. Приоритет работы",
    ...Object.entries(priorityLabels).map(([k, label]) => {
      const n = data.filter((r) => r.priority === k).length;
      return label + " - " + n + "   (" + ((100 * n) / data.length).toFixed(1) + " %)";
    }),
    "3. Основания для внимания",
    "Риск 8–10 или защита 1–3. Одна анкета может учитываться по нескольким шкалам.",
    ...counts.map((v) => v.name + " - " + v.marked + " из " + v.available),
    ...(!counts.length ? ["Крайних значений по доступным шкалам нет."] : []),
    "4. Выраженные факторы защиты",
    ...resources.map((v) => v.name + " (8–10 стэнов) - " + v.resource + " из " + v.available),
    ...(!resources.length ? ["Среди доступных шкал защиты нет значений 8–10."] : []),
    "5. Классы и группы",
    ...Array.from(classes.values())
      .sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true }))
      .map(
        (g) =>
          g.name +
          " - всего " +
          (g.first + g.additional + g.none) +
          ", первоочередное внимание - " +
          g.first +
          ", дополнительное - " +
          g.additional +
          ", без дополнительных оснований - " +
          g.none +
          ".",
      ),
    "6. Работа специалиста",
    ...Array.from(stages, ([stage, n]) => stage + " - " + n),
    "7. Следующие шаги",
    ...(data.some((r) => r.priority === "first")
      ? [
          "В первую очередь рассмотрите индивидуальные результаты с высокой и высочайшей оценкой риска.",
        ]
      : []),
    counts.length
      ? "Сопоставьте отдельные показатели с ресурсами обучающихся. При планировании групповой работы рассмотрите темы по шкалам «" +
        counts
          .slice(0, 3)
          .map((v) => v.name)
          .join("», «") +
        "»."
      : "Уточните актуальные запросы обучающихся.",
    "Обсуждайте индивидуальные результаты конфиденциально. Для групповой работы используйте обобщённые данные.",
    ...footer,
  ];
}
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function exportReport(
  format: "docx" | "pdf" | "xlsx",
  type: string,
  data: StudentResult[],
) {
  const name = `СПТ_${data.length === 1 ? data[0]?.id : "выборка_" + data.length}.${format}`;
  if (format === "xlsx") {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.map((r) => ({
          "Код учащегося": r.code,
          Организация: organizationName(r.organizationId),
          Класс: r.group,
          Возраст: r.age,
          Специалист: settingsStore.get().name,
          Цикл: r.cycle,
          Этап: r.workState,
          ...Object.fromEntries(r.analysis.indicators.map((i) => ["Стэн - " + i.name, i.value])),
          Приоритет: priorityLabels[r.priority],
          Основания: r.grounds,
          Действия: r.analysis.recommendations
            .filter((rec) => rec.status !== "rejected")
            .map((rec) => rec.description)
            .join("\n"),
          Примечание: "Конфиденциально - для специалиста",
        })),
      ),
      "Анкеты",
    );
    const sheet = wb.Sheets["Анкеты"]!;
    sheet["!cols"] = Array.from({ length: 32 }, (_, i) => ({
      wch: i === 1 ? 46 : i >= 23 ? 54 : 24,
    }));
    sheet["!autofilter"] = { ref: sheet["!ref"]! };
    const overview = XLSX.utils.aoa_to_sheet(reportLines(type, data).map((line) => [line]));
    overview["!cols"] = [{ wch: 115 }];
    XLSX.utils.book_append_sheet(wb, overview, "Отчёт");
    wb.SheetNames.reverse();
    XLSX.writeFile(wb, name);
    return;
  }
  const lines = reportLines(type, data);
  if (format === "docx") {
    const {
      Document,
      Packer,
      Paragraph,
      TextRun,
      Footer,
      PageNumber,
      AlignmentType,
      convertMillimetersToTwip: mm,
    } = await import("docx");
    const doc = new Document({
      sections: [
        {
          properties: {
            titlePage: true,
            page: {
              size: { width: mm(210), height: mm(297) },
              margin: { left: mm(20), right: mm(10), top: mm(20), bottom: mm(20), footer: mm(10) },
            },
          },
          footers: {
            first: new Footer({ children: [new Paragraph("")] }),
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      font: "Times New Roman",
                      size: 24,
                      color: "000000",
                      children: [PageNumber.CURRENT],
                    }),
                  ],
                }),
              ],
            }),
          },
          children: lines.map((line, i) => {
            const title = i === 1,
              heading = sectionTitle(line);
            const keepHeading = i <= 1 || heading;
            return new Paragraph({
              alignment: AlignmentType.LEFT,
              children: [
                new TextRun({
                  text: line,
                  font: "Times New Roman",
                  color: "000000",
                  bold: title || heading,
                  size: title || heading ? 28 : 24,
                }),
              ],
              keepNext:
                keepHeading || line === "Группа риска по выгрузке" || line.includes(" - черновик"),
              widowControl: true,
              keepLines: line.length < 450,
              spacing: { before: heading ? 210 : 0, after: heading || title ? 140 : 70, line: 276 },
            });
          }),
        },
      ],
    });
    save(await Packer.toBlob(doc), name);
    return;
  }
  const { jsPDF } = await import("jspdf");
  await document.fonts.ready;
  const pdf = new jsPDF({ compress: true });
  const canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Не удалось создать PDF");
  // A4 at 150 dpi. Keep the same margins and type scale as in Word.
  const mm = canvas.width / 210;
  const left = 20 * mm,
    width = canvas.width - left - 10 * mm,
    bottom = canvas.height - 20 * mm;
  const font = (points: number, bold = false) =>
    (bold ? "bold " : "") + (points * 150) / 72 + 'px "Times New Roman", serif';
  let y = 0,
    page = 0;
  function startPage() {
    if (page > 0) {
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297);
      pdf.addPage();
    }
    page++;
    ctx!.fillStyle = "white";
    ctx!.fillRect(0, 0, canvas.width, canvas.height);
    ctx!.fillStyle = "black";
    ctx!.textBaseline = "top";
    ctx!.font = font(12);
    ctx!.textAlign = "center";
    if (page > 1) {
      ctx!.textBaseline = "bottom";
      ctx!.fillText(String(page), canvas.width / 2, canvas.height - 10 * mm);
      ctx!.textBaseline = "top";
    }
    y = 20 * mm;
  }
  startPage();
  lines.forEach((line, i) => {
    const heading = sectionTitle(line),
      title = i === 1;
    const face = font(title || heading ? 14 : 12, heading || title);
    const height = title || heading ? 39 : 33;
    ctx.font = face;
    const parts: string[] = [];
    let part = "";
    for (const word of line.split(/\s+/)) {
      if (part && ctx.measureText(part + " " + word).width > width) {
        parts.push(part);
        part = "";
      }
      if (part) part += " ";
      if (ctx.measureText(word).width <= width) part += word;
      else
        for (const ch of word) {
          if (ctx.measureText(part + ch).width > width) {
            parts.push(part);
            part = "";
          }
          part += ch;
        }
    }
    if (part) parts.push(part);
    if (heading) y += 20;
    const required = height * parts.length + (heading ? 90 : 0);
    if (y + required > bottom && required < bottom - 20 * mm) startPage();
    for (const text of parts) {
      if (y + height > bottom) startPage();
      ctx.font = face;
      ctx.textAlign = "left";
      ctx.fillText(text, left, y);
      y += height;
    }
    y += heading || title ? 14 : 7;
  });
  pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297);
  pdf.save(name);
}
