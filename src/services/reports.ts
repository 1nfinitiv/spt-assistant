import type { StudentResult } from "@/types";
import { organizationName, priorityLabels } from "./mock";
export function reportLines(type: string, data: StudentResult[]) {
  return [
    "СПТ Ассистент",
    type,
    "ДЕМОНСТРАЦИОННЫЙ ОТЧЁТ",
    `Дата формирования: ${new Date().toLocaleDateString("ru-RU")}`,
    `Количество анкет: ${data.length}`,
    "Результаты не являются официальными заключениями СПТ.",
    "СПТ не является медицинским диагностическим инструментом.",
    "Окончательное решение принимает педагог-психолог.",
    "",
    ...data.flatMap((r) => [
      `${r.code} · ${organizationName(r.organizationId)} · ${r.group}`,
      priorityLabels[r.priority],
      ...(type === "Индивидуальный отчёт"
        ? r.analysis.recommendations.flatMap((rec) => [`${rec.title} (пример)`, rec.description])
        : []),
      "",
    ]),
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
  const name = `СПТ_демо_отчёт.${format}`;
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
          "Приоритет (демо)": priorityLabels[r.priority],
          Примечание: "Демонстрационные значения, не официальные результаты СПТ",
        })),
      ),
      "Демо-результаты",
    );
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
                children: [new TextRun({ text: line, bold: i < 3, size: i === 0 ? 32 : 22 })],
                spacing: { after: 120 },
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
  const style = getComputedStyle(document.documentElement);
  const bg = style.getPropertyValue("--card");
  const fg = style.getPropertyValue("--foreground");
  let y = 90;
  let page = 0;
  const start = () => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = fg;
    ctx.font = "22px Manrope";
    y = 90;
  };
  const flush = () => {
    if (page > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297);
    page++;
  };
  start();
  for (const line of lines) {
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
    y += 34;
  }
  flush();
  pdf.save(name);
}
