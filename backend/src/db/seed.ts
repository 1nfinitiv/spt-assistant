import { randomUUID } from "node:crypto";
import { pool } from "./pool.ts";
import { classifyResult } from "../modules/ml.ts";
import { generateRecommendations } from "../modules/llm.ts";

const organizations = [
  { id: "school1", name: "МБОУ «Гимназия № 12»", shortName: "Гимназия № 12" },
  { id: "school2", name: "МБОУ «Средняя школа № 24»", shortName: "Средняя школа № 24" },
  { id: "school3", name: "ГБПОУ «Педагогический колледж»", shortName: "Педагогический колледж" },
];

export async function seedIfEmpty() {
  const existing = await pool.query(`SELECT COUNT(*)::int AS n FROM spt_results`);
  if (Number(existing.rows[0]?.n ?? 0) > 0) return;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const org of organizations) {
      await client.query(
        `INSERT INTO organizations (id, name, short_name) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
        [org.id, org.name, org.shortName],
      );
    }
    if (process.env.SPT_SEED_EXAMPLES !== "1" || process.env.SPT_DEMO) {
      await client.query("COMMIT");
      return;
    }
    for (let i = 0; i < 48; i += 1) {
      const id = `СПТ-${String(1024 + i).padStart(5, "0")}`;
      const code = `УЧ-${String(2401 + i).padStart(5, "0")}`;
      const classification = await classifyResult(
        {
          code,
          group: `${7 + (i % 5)}${["А", "Б", "В"][i % 3]}`,
          age: i % 3 === 0 ? "13–14 лет" : i % 3 === 1 ? "15–16 лет" : "17–18 лет",
        },
        "",
      );
      const llm = await generateRecommendations(id, classification, "");
      await client.query(
        `INSERT INTO spt_results (id, code, organization_id, group_name, age, date, cycle, status, priority, grounds)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'done', $8, $9)`,
        [
          id,
          code,
          organizations[i % 3]?.id,
          `${7 + (i % 5)}${["А", "Б", "В"][i % 3]}`,
          i % 3 === 0 ? "13–14 лет" : i % 3 === 1 ? "15–16 лет" : "17–18 лет",
          `${i % 19 === 0 ? "2025" : "2026"}-11-${String(10 + (i % 15)).padStart(2, "0")}`,
          i % 19 === 0 ? "2025–2026" : "2026–2027",
          classification.priority,
          classification.grounds,
        ],
      );
      for (const indicator of classification.indicators) {
        await client.query(
          `INSERT INTO spt_indicators (id, result_id, name, value, explanation) VALUES ($1, $2, $3, $4, $5)`,
          [`${id}-${indicator.id}`, id, indicator.name, indicator.value, indicator.explanation],
        );
      }
      await client.query(
        `INSERT INTO classifications (id, result_id, priority, grounds, model, payload) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          randomUUID(),
          id,
          classification.priority,
          classification.grounds,
          classification.model,
          classification,
        ],
      );
      for (const rec of llm.recommendations) {
        await client.query(
          `INSERT INTO recommendations (id, result_id, title, description, source, status) VALUES ($1, $2, $3, $4, $5, $6)`,
          [rec.id, id, rec.title, rec.description, rec.source, rec.status],
        );
      }
      await client.query(
        `INSERT INTO history_entries (id, result_id, user_name, action, comment) VALUES ($1, $2, $3, $4, $5)`,
        [
          randomUUID(),
          id,
          "Система",
          "Демонстрационный анализ завершён",
          "Созданы примеры показателей и рекомендаций.",
        ],
      );
    }
    await client.query(
      `INSERT INTO import_jobs (id, name, count, status, progress) VALUES
        ('j1', 'Результаты_гимназия_12.xlsx', 16, 'Завершён', 100),
        ('j2', 'СПТ_школа_24.xlsx', 16, 'Завершён', 100),
        ('j3', 'Колледж_ноябрь.csv', 16, 'Завершён с ошибками', 100)`,
    );
    await client.query("COMMIT");
    console.log("База заполнена демонстрационными результатами СПТ");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
