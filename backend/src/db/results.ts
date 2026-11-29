import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { pool } from "./pool.ts";
import { classifyResult, type MlClassification } from "../modules/ml.ts";
import { generateRecommendations } from "../modules/llm.ts";
import { config } from "../config.ts";

export interface ImportRow {
  "Код учащегося"?: unknown;
  "Класс / группа"?: unknown;
  "Возрастная категория"?: unknown;
}

const recommendationLabels = {
  example: "Пример рекомендации",
  confirmed: "Подтверждена специалистом",
  rejected: "Отклонена",
  edited: "Отредактирована",
} as const;

function formatDate(value: Date) {
  return value.toLocaleString("ru-RU");
}

export async function mapResult(row: Record<string, unknown>) {
  const id = String(row.id);
  const [indicators, recommendations, history] = await Promise.all([
    pool.query(`SELECT id, name, value, explanation FROM spt_indicators WHERE result_id = $1 ORDER BY name`, [id]),
    pool.query(
      `SELECT id, title, description, source, status FROM recommendations WHERE result_id = $1 ORDER BY created_at`,
      [id],
    ),
    pool.query(
      `SELECT occurred_at, user_name, action, comment FROM history_entries WHERE result_id = $1 ORDER BY occurred_at DESC`,
      [id],
    ),
  ]);
  return {
    id,
    code: row.code,
    organizationId: row.organization_id,
    group: row.group_name,
    age: row.age,
    date: row.date,
    cycle: row.cycle,
    status: row.status,
    priority: row.priority,
    grounds: row.grounds,
    analysis: {
      indicators: indicators.rows,
      recommendations: recommendations.rows,
      history: history.rows.map((entry) => ({
        date: formatDate(entry.occurred_at as Date),
        user: entry.user_name,
        action: entry.action,
        comment: entry.comment,
      })),
    },
  };
}

export async function listResults(filters: Record<string, string | undefined>) {
  const client = await pool.connect();
  try {
    const where: string[] = [];
    const values: unknown[] = [];
    const add = (sql: string, value?: string) => {
      if (!value) return;
      values.push(value);
      where.push(sql.replace("?", `$${values.length}`));
    };
    add("organization_id = ?", filters.organization);
    add("age = ?", filters.age);
    add("group_name = ?", filters.group);
    add("cycle = ?", filters.cycle);
    add("status = ?", filters.status);
    add("priority = ?", filters.priority);
    if (filters.search) {
      values.push(`%${filters.search.toLowerCase()}%`);
      where.push(`LOWER(code) LIKE $${values.length}`);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const result = await client.query(
      `SELECT * FROM spt_results ${clause} ORDER BY date DESC, code ASC`,
      values,
    );
    return Promise.all(result.rows.map((row) => mapResult(row)));
  } finally {
    client.release();
  }
}

export async function getResult(id: string) {
  const client = await pool.connect();
  try {
    const result = await client.query(`SELECT * FROM spt_results WHERE id = $1`, [id]);
    const row = result.rows[0];
    return row ? mapResult(row) : null;
  } finally {
    client.release();
  }
}

export async function getClassification(id: string) {
  const result = await pool.query(`SELECT * FROM classifications WHERE result_id = $1`, [id]);
  return result.rows[0] ?? null;
}

export async function getRecommendations(id: string) {
  const result = await pool.query(
    `SELECT id, title, description, source, status FROM recommendations WHERE result_id = $1 ORDER BY created_at`,
    [id],
  );
  return result.rows;
}

async function persistAnalysis(
  client: PoolClient,
  resultId: string,
  classification: MlClassification,
  userName: string,
) {
  await client.query(`DELETE FROM spt_indicators WHERE result_id = $1`, [resultId]);
  for (const indicator of classification.indicators) {
    await client.query(
      `INSERT INTO spt_indicators (id, result_id, name, value, explanation) VALUES ($1, $2, $3, $4, $5)`,
      [indicator.id.startsWith(resultId) ? indicator.id : `${resultId}-${indicator.id}`, resultId, indicator.name, indicator.value, indicator.explanation],
    );
  }
  await client.query(
    `INSERT INTO classifications (id, result_id, priority, grounds, model, payload)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (result_id) DO UPDATE SET priority = EXCLUDED.priority, grounds = EXCLUDED.grounds, model = EXCLUDED.model, payload = EXCLUDED.payload, created_at = NOW()`,
    [randomUUID(), resultId, classification.priority, classification.grounds, classification.model, classification],
  );
  const llm = await generateRecommendations(resultId, classification, config.llmServiceUrl);
  await client.query(`DELETE FROM recommendations WHERE result_id = $1`, [resultId]);
  for (const rec of llm.recommendations) {
    await client.query(
      `INSERT INTO recommendations (id, result_id, title, description, source, status) VALUES ($1, $2, $3, $4, $5, $6)`,
      [rec.id, resultId, rec.title, rec.description, rec.source, rec.status],
    );
  }
  await client.query(
    `INSERT INTO history_entries (id, result_id, user_name, action, comment) VALUES ($1, $2, $3, $4, $5)`,
    [
      randomUUID(),
      resultId,
      userName,
      "Анализ завершён",
      `ML: ${classification.model} (${classification.source}); LLM: ${llm.model} (${llm.source}).`,
    ],
  );
  await client.query(`UPDATE spt_results SET status = 'done', priority = $2, grounds = $3 WHERE id = $1`, [
    resultId,
    classification.priority,
    classification.grounds,
  ]);
}

export async function analyzeResult(resultId: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(`SELECT * FROM spt_results WHERE id = $1`, [resultId]);
    const row = found.rows[0] as
      | { id: string; code: string; group_name: string; age: string }
      | undefined;
    if (!row) {
      await client.query("ROLLBACK");
      return null;
    }
    const classification = await classifyResult(
      { code: row.code, group: row.group_name, age: row.age },
      config.mlServiceUrl,
    );
    await persistAnalysis(client, resultId, classification, "Система");
    await client.query("COMMIT");
    return getResult(resultId);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function importRows(organizationId: string, rows: ImportRow[], fileName?: string) {
  const client = await pool.connect();
  const created: string[] = [];
  try {
    await client.query("BEGIN");
    const org = await client.query(`SELECT id FROM organizations WHERE id = $1`, [organizationId]);
    if (!org.rowCount) throw new Error("Организация не найдена");
    const ids = await client.query(`SELECT id FROM spt_results`);
    let nextNumber = 1000;
    for (const existing of ids.rows) {
      const numeric = Number(String(existing.id).replace(/\D/g, ""));
      if (Number.isFinite(numeric) && numeric >= nextNumber) nextNumber = numeric + 1;
    }
    const date = new Date().toISOString().slice(0, 10);
    for (const row of rows) {
      const code = String(row["Код учащегося"] ?? "").trim();
      if (!code) continue;
      const id = `СПТ-${String(nextNumber).padStart(5, "0")}`;
      nextNumber += 1;
      await client.query(
        `INSERT INTO spt_results (id, code, organization_id, group_name, age, date, cycle, status, priority, grounds)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'processing', 'none', '')
         ON CONFLICT (code) DO NOTHING`,
        [
          id,
          code,
          organizationId,
          String(row["Класс / группа"] ?? "Не указан"),
          String(row["Возрастная категория"] ?? "Не указана"),
          date,
          "2026–2027",
        ],
      );
      const stored = await client.query(`SELECT id FROM spt_results WHERE code = $1`, [code]);
      const resultId = String(stored.rows[0]?.id ?? id);
      const classification = await classifyResult(
        {
          code,
          group: String(row["Класс / группа"] ?? "Не указан"),
          age: String(row["Возрастная категория"] ?? "Не указана"),
        },
        config.mlServiceUrl,
      );
      await persistAnalysis(client, resultId, classification, "Система");
      created.push(resultId);
    }
    if (fileName) {
      await client.query(
        `INSERT INTO import_jobs (id, name, count, status, progress) VALUES ($1, $2, $3, 'Завершён', 100)`,
        [randomUUID(), fileName, created.length],
      );
    }
    await client.query("COMMIT");
    return { count: created.length, ids: created };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateRecommendation(
  resultId: string,
  recId: string,
  status: keyof typeof recommendationLabels,
  description: string | undefined,
  comment: string,
  userName: string,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      `UPDATE recommendations SET status = $3, description = COALESCE($4, description) WHERE result_id = $1 AND id = $2 RETURNING id`,
      [resultId, recId, status, description ?? null],
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      return null;
    }
    await client.query(
      `INSERT INTO history_entries (id, result_id, user_name, action, comment) VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), resultId, userName, recommendationLabels[status], comment],
    );
    await client.query("COMMIT");
    return getResult(resultId);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function addComment(resultId: string, comment: string, userName: string) {
  const exists = await pool.query(`SELECT id FROM spt_results WHERE id = $1`, [resultId]);
  if (!exists.rowCount) return null;
  await pool.query(
    `INSERT INTO history_entries (id, result_id, user_name, action, comment) VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), resultId, userName, "Добавлен комментарий", comment],
  );
  return getResult(resultId);
}

export async function listJobs() {
  const result = await pool.query(
    `SELECT id, name, occurred_at, count, status, progress FROM import_jobs ORDER BY occurred_at DESC`,
  );
  return result.rows.map((job) => ({
    id: job.id,
    name: job.name,
    date: formatDate(job.occurred_at as Date),
    count: job.count,
    status: job.status,
    progress: job.progress,
  }));
}

export async function addJob(job: {
  id: string;
  name: string;
  date?: string;
  count: number;
  status: string;
  progress: number;
}) {
  await pool.query(
    `INSERT INTO import_jobs (id, name, count, status, progress) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, count = EXCLUDED.count, status = EXCLUDED.status, progress = EXCLUDED.progress`,
    [job.id, job.name, job.count, job.status, job.progress],
  );
}

export async function progressJob(id: string, progress: number) {
  const status = progress >= 100 ? "Завершён" : "Обрабатывается";
  await pool.query(`UPDATE import_jobs SET progress = $2, status = $3 WHERE id = $1`, [id, progress, status]);
}

export async function listOrganizations() {
  const result = await pool.query(`SELECT id, name, short_name AS "shortName" FROM organizations ORDER BY name`);
  return result.rows;
}
