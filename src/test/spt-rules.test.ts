import { describe, it, expect } from "vitest";
import { createResult, filterResults, mock } from "@/services/mock";
import { validateFile } from "@/services/import-file";
import { reportLines } from "@/services/reports";
import { settingsStore } from "@/services/settings";
describe("СПТ frontend demo rules", () => {
  it("contains at least 30 anonymous results across organizations", async () => {
    const rows = await mock.getResults();
    expect(rows.length).toBeGreaterThanOrEqual(30);
    expect(new Set(rows.map((r) => r.organizationId)).size).toBe(3);
    expect(rows.every((r) => r.code.startsWith("УЧ-"))).toBe(true);
  });
  it("does not produce diagnostic conclusions in demo recommendations", () => {
    const r = createResult(0);
    expect(
      r.analysis.recommendations.every(
        (rec) => rec.status === "example" && rec.description.includes("Пример:"),
      ),
    ).toBe(true);
  });
  it("filters by student code, age, organization and priority together", () => {
    const rows = [createResult(0), createResult(1), createResult(2)];
    expect(
      filterResults(rows, {
        search: "02401",
        organization: "school1",
        age: "13–14 лет",
        priority: "first",
      }).map((r) => r.id),
    ).toEqual(["СПТ-01024"]);
  });
  it("records confirmation in the demonstration history", async () => {
    const result = createResult(0);
    await mock.updateRecommendation(result.id, "rec1", "confirmed");
    const current = (await mock.getResults()).find((r) => r.id === result.id);
    expect(current?.analysis.recommendations[0]?.status).toBe("confirmed");
    expect(current?.analysis.history[0]?.action).toBe("Подтверждена специалистом");
  });
  it("records edits and rejection independently", async () => {
    const result = createResult(1);
    await mock.updateRecommendation(result.id, "rec1", "edited", "Пример: изменённый текст.");
    await mock.updateRecommendation(result.id, "rec2", "rejected");
    const current = (await mock.getResults()).find((r) => r.id === result.id);
    expect(current?.analysis.recommendations[0]?.description).toBe("Пример: изменённый текст.");
    expect(current?.analysis.recommendations[1]?.status).toBe("rejected");
    expect(current?.analysis.history.length).toBe(3);
  });
  it("records specialist comments", async () => {
    await mock.addComment("СПТ-01024", "Проверить полноту анкеты");
    expect(
      (await mock.getResults()).find((r) => r.id === "СПТ-01024")?.analysis.history[0]?.comment,
    ).toBe("Проверить полноту анкеты");
  });
  it("counts missing codes and duplicates without importing them", async () => {
    const bytes = new TextEncoder().encode(
      "Код учащегося,Класс / группа\nДЕМО-001,9А\nДЕМО-001,9А\n,9А\nУЧ-02401,9А\n",
    );
    const file = { name: "demo.csv", arrayBuffer: async () => bytes.buffer } as File;
    const parsed = await validateFile(file, ["УЧ-02401"]);
    expect(parsed.valid.length).toBe(1);
    expect(parsed.errors).toBe(1);
    expect(parsed.duplicates).toBe(2);
  });
  it("rejects missing mandatory student code column", async () => {
    const file = {
      name: "demo.csv",
      arrayBuffer: async () => new TextEncoder().encode("Класс\n9А").buffer,
    } as File;
    await expect(validateFile(file, [])).rejects.toThrow("Код учащегося");
  });
  it("supports only CSV and XLSX", async () => {
    await expect(validateFile({ name: "data.txt" } as File, [])).rejects.toThrow("CSV и XLSX");
  });
  it("marks generated report as demonstration and specialist-led", () => {
    const text = reportLines("Индивидуальный отчёт", [createResult(0)]).join("\n");
    expect(text).toContain("ДЕМОНСТРАЦИОННЫЙ ОТЧЁТ");
    expect(text).toContain("Окончательное решение принимает педагог-психолог.");
  });
  it("retains shared display preferences in the mock store", () => {
    settingsStore.update({ rows: 20, density: "normal" });
    expect(settingsStore.get().rows).toBe(20);
    expect(settingsStore.get().density).toBe("normal");
  });
});
