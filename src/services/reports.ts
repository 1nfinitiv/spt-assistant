import columns from "./columns.json";
import { settingsStore } from "./settings";
import type { StudentResult } from "@/types";
import { organizationName, priorityLabels } from "./mock";
export function reportLines(type: string, data: StudentResult[]) {
  const spec = settingsStore.get();
  const unique = (values: string[]) => [...new Set(values)].sort();
  const list = (values: string[]) => {
    const a = unique(values);
    return a.slice(0, 8).join(", ") + (a.length > 8 ? " и ещё " + (a.length - 8) : "");
  };
  const header = [
    "СПТ Ассистент   /   Для специалиста",
    type,
    ...(data.some(
      (r) =>
        r.grounds.includes("Демонстрацион") ||
        r.analysis.recommendations.some((v) => v.source.includes("Демонстрацион")),
    )
      ? ["ДЕМОНСТРАЦИОННЫЙ ОТЧЁТ"]
      : []),
    list(data.map((r) => organizationName(r.organizationId))),
    "Учебный год · " +
      list(data.map((r) => r.cycle)) +
      "     Классы и группы · " +
      list(data.map((r) => r.group)),
    spec.name + "   ·   " + spec.role + "   ·   " + new Date().toLocaleDateString("ru-RU"),
  ];
  const footer = ["Конфиденциально. Окончательное решение принимает педагог-психолог."];
  if (type === "Индивидуальный отчёт") {
    const r = data[0]!;
    return [
      ...header,
      "01   Обучающийся",
      r.code + "   ·   " + r.age + "   ·   " + priorityLabels[r.priority],
      r.grounds,
      "02   Профиль по шкалам",
      ...r.analysis.indicators.map(
        (i) =>
          i.value +
          " / 10     " +
          i.name +
          (i.explanation.endsWith("проверить") ? "   ·   обратить внимание" : ""),
      ),
      "03   План работы",
      ...r.analysis.recommendations
        .filter((v) => v.status !== "rejected")
        .flatMap((v) => [
          v.title +
            "   ·   " +
            {
              rejected: "отклонено",
              confirmed: "подтверждено",
              edited: "отредактировано",
              example: "черновик",
            }[v.status],
          ...v.description.split("\n"),
          v.source,
        ]),
      "04   Заключение специалиста",
      "________________________________________________________",
      ...footer,
    ];
  }
  const counts = columns
    .slice(6, 22)
    .map((name, j) => {
      let available = 0,
        marked = 0;
      for (const r of data) {
        const v = r.analysis.indicators.find((i) => i.name === name)?.value;
        if (v) {
          available++;
          if (j < 8 ? v >= 8 : v <= 3) marked++;
        }
      }
      return { name, available, marked };
    })
    .filter((v) => v.marked)
    .sort((a, b) => b.marked - a.marked);
  const groups = ["низкая", "высокая", "высочайшая"].map(
    (level) =>
      level +
      "   ·   " +
      data.filter((r) => r.grounds.startsWith("Группа риска по выгрузке — " + level + ".")).length,
  );
  return [
    ...header,
    "01   Состав выборки",
    "Последних активных анкет   ·   " + data.length,
    "Группа риска по выгрузке",
    ...groups,
    "Предварительная оценка без исходной группы   ·   " +
      data.filter((r) => r.grounds.startsWith("Предварительная")).length,
    "02   Приоритет работы",
    ...Object.entries(priorityLabels).map(([k, label]) => {
      const n = data.filter((r) => r.priority === k).length;
      return label + "   ·   " + n + "   (" + ((100 * n) / data.length).toFixed(1) + " %)";
    }),
    "03   Основания для внимания",
    "Риск 8–10 или защита 1–3. Одна анкета может учитываться по нескольким шкалам.",
    ...counts.map((v) => v.name + "   ·   " + v.marked + " из " + v.available),
    ...(!counts.length ? ["Крайних значений по доступным шкалам нет."] : []),
    "04   Следующие шаги",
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
          ...Object.fromEntries(r.analysis.indicators.map((i) => ["Стэн · " + i.name, i.value])),
          Приоритет: priorityLabels[r.priority],
          Основания: r.grounds,
          Действия: r.analysis.recommendations
            .filter((rec) => rec.status !== "rejected")
            .map((rec) => rec.description)
            .join("\n"),
          Примечание: "Конфиденциально · для специалиста",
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
    const { Document, Packer, Paragraph, TextRun } = await import("docx");
    const doc = new Document({
      sections: [
        {
          children: lines.map(
            (line, i) =>
              new Paragraph({
                children: [
                  new TextRun({
                    text: line,
                    font: "Calibri",
                    color: i <= 1 || /^0\d /.test(line) ? "13675F" : "243449",
                    bold: i <= 1 || /^0\d /.test(line),
                    size: i === 1 ? 36 : /^0\d /.test(line) ? 27 : 22,
                  }),
                ],
                keepNext: i <= 1 || /^0\d /.test(line),
                spacing: { before: /^0\d /.test(line) ? 260 : 0, after: 100 },
              }),
          ),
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
  let y = 76;
  let page = 0;
  const start = () => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#263849";
    ctx.font = "22px Manrope";
    y = 76;
  };
  const flush = () => {
    ctx.fillStyle = "#526775";
    ctx.font = "18px Manrope";
    ctx.fillText(
      "СПТ Ассистент     /     Для специалиста                                         " +
        (page + 1),
      80,
      1700,
    );
    if (page > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297);
    page++;
  };
  start();
  for (const line of lines) {
    const heading = /^0\d /.test(line) || line === type;
    if (heading && y > 1510) {
      flush();
      start();
    }
    if (heading) y += 18;
    ctx.fillStyle = heading ? "#13675F" : "#263849";
    ctx.font = heading ? "bold 30px Manrope" : "22px Manrope";
    const words = line.split(" ");
    let current = "";
    for (const word of words) {
      if (ctx.measureText(`${current} ${word}`).width > 1080) {
        if (y > 1640) {
          flush();
          start();
        }
        ctx.fillText(current, 80, y);
        y += 32;
        current = word;
      } else current = current ? `${current} ${word}` : word;
    }
    if (y > 1640) {
      flush();
      start();
    }
    ctx.fillText(current, 80, y);
    y += heading ? 46 : 33;
  }
  flush();
  pdf.save(name);
}
