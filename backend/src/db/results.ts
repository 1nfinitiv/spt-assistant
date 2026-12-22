import { batch, drafts, qwen } from "../modules/local.ts";
import type { PoolClient } from "pg";
import { createHash, randomUUID } from "node:crypto";
import { pool } from "./pool.ts";
import { type MlClassification } from "../modules/ml.ts";
import { generateRecommendations } from "../modules/llm.ts";
import { config } from "../config.ts";

export interface ImportRow {
  profile?: unknown[];
  repeat?: boolean;
  level?: string;
  cycle?: string;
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

export async function mapResult(
  row: Record<string, unknown>,
  cached?: Record<string, unknown>[][],
) {
  const id = String(row.id);
  const [indicators, recommendations, history] = cached
    ? cached.map((rows) => ({ rows }))
    : await Promise.all([
        pool.query(
          `SELECT id, name, value, explanation FROM spt_indicators WHERE result_id = $1 ORDER BY name`,
          [id],
        ),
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
    code: row.student_code ?? row.code,
    archived: row.archived,
    review: row.review_note,
    verified: row.verified,
    batchId: row.batch_id,
    createdAt: row.created_at,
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
      where.push(`LOWER(coalesce(student_code,code)) LIKE $${values.length}`);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const result = await client.query(
      `SELECT * FROM spt_results ${clause} ORDER BY created_at DESC, CASE priority WHEN 'first' THEN 0 WHEN 'additional' THEN 1 ELSE 2 END,code`,
      values,
    );
    const ids = result.rows.map((row) => row.id);
    const ind = await client.query(
      "SELECT * FROM spt_indicators WHERE result_id=ANY($1::text[]) ORDER BY name",
      [ids],
    );
    const rec = await client.query(
      "SELECT * FROM recommendations WHERE result_id=ANY($1::text[]) ORDER BY created_at,title",
      [ids],
    );
    const hist = await client.query(
      "SELECT * FROM history_entries WHERE result_id=ANY($1::text[]) ORDER BY occurred_at DESC",
      [ids],
    );
    const group = (rows: Record<string, unknown>[]) => {
      const byId = new Map<string, Record<string, unknown>[]>();
      for (const row of rows) {
        const key = String(row.result_id);
        if (!byId.has(key)) byId.set(key, []);
        byId.get(key)!.push(row);
      }
      return byId;
    };
    const a = group(ind.rows),
      b = group(rec.rows),
      c = group(hist.rows);
    return Promise.all(
      result.rows.map((row) =>
        mapResult(row, [a.get(row.id) || [], b.get(row.id) || [], c.get(row.id) || []]),
      ),
    );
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
      [
        indicator.id.startsWith(resultId) ? indicator.id : `${resultId}-${indicator.id}`,
        resultId,
        indicator.name,
        indicator.value,
        indicator.explanation,
      ],
    );
  }
  await client.query(
    `INSERT INTO classifications (id, result_id, priority, grounds, model, payload)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (result_id) DO UPDATE SET priority = EXCLUDED.priority, grounds = EXCLUDED.grounds, model = EXCLUDED.model, payload = EXCLUDED.payload, created_at = NOW()`,
    [
      randomUUID(),
      resultId,
      classification.priority,
      classification.grounds,
      classification.model,
      classification,
    ],
  );
  const llm =
    classification.source === "local"
      ? { recommendations: drafts(classification), model: "Рабочий шаблон", source: "local" }
      : await generateRecommendations(resultId, classification, config.llmServiceUrl);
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
  await client.query(
    `UPDATE spt_results SET status = 'done', priority = $2, grounds = $3 WHERE id = $1`,
    [resultId, classification.priority, classification.grounds],
  );
}

export async function analyzeResult(resultId: string) {
  const saved = await getClassification(resultId);
  if (!saved) return null;
  if (saved.payload.source === "local") return getResult(resultId);
  throw Error("Для анализа загрузите анкету со шкалами");
}

export async function generateDraft(id: string, extra: string) {
  const saved = await getClassification(id);
  if (saved?.payload?.source !== "local") throw Error("Сначала загрузите анкету СПТ");
  const state = (
    await pool.query("SELECT review_note,verified,archived FROM spt_results WHERE id=$1", [id])
  ).rows[0];
  if (state.archived || (state.review_note && !state.verified))
    throw Error("Сначала проверьте анкету или восстановите её из архива");
  const { description, model } = await qwen(saved.payload, extra);
  await pool.query(
    "INSERT INTO recommendations (id,result_id,title,description,source,status) VALUES ($1,$2,$3,$4,$5,'example')",
    [
      randomUUID(),
      id,
      "План беседы · черновик ИИ",
      description,
      model + " · локально · проверьте перед использованием",
    ],
  );
  return { ok: true };
}
function identity(r: ImportRow) {
  const code = String(r["Код учащегося"] ?? "").trim();
  const cycle = r.cycle || "2025–2026";
  if (!code || !Array.isArray(r.profile) || r.profile.length !== 38)
    throw Error("Некорректная строка СПТ");
  const fingerprint = createHash("sha256").update(JSON.stringify(r.profile)).digest("hex");
  return { code, cycle, fingerprint };
}
export async function inspectRows(
  org: string,
  rows: ImportRow[],
  db: Pick<PoolClient, "query"> = pool,
) {
  const existing = await db.query(
    "SELECT coalesce(student_code,code) AS login,cycle,fingerprint,archived FROM spt_results WHERE organization_id=$1",
    [org],
  );
  const seen = new Map<string, Set<string>>();
  for (const old of existing.rows) {
    const k = JSON.stringify([old.login, old.cycle]);
    if (!seen.has(k)) seen.set(k, new Set());
    seen.get(k)!.add(old.fingerprint);
  }
  const inFile = new Set<string>();
  return rows.map((r) => {
    const { code, cycle, fingerprint } = identity(r);
    const k = JSON.stringify([code, cycle]);
    if (inFile.has(k) || seen.get(k)?.has(fingerprint)) return "duplicate";
    inFile.add(k);
    return seen.has(k) ? "repeat" : "new";
  });
}
export async function importRows(organizationId: string, rows: ImportRow[], fileName?: string) {
  const predictions = await batch(rows);
  const client = await pool.connect();
  const created: string[] = [];
  const batchId = randomUUID();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE spt_results IN SHARE ROW EXCLUSIVE MODE");
    const states = await inspectRows(organizationId, rows, client);
    for (const [index, row] of rows.entries()) {
      if (states[index] === "duplicate" || (states[index] === "repeat" && !row.repeat)) continue;
      const { code, cycle, fingerprint } = identity(row);
      const id = "СПТ-" + randomUUID().slice(0, 12);
      const c = predictions[index];
      await client.query(
        `INSERT INTO spt_results(id,code,organization_id,group_name,age,date,cycle,status,priority,grounds,student_code,fingerprint,batch_id,review_note)
    VALUES($1,$1,$2,$3,$4,$5,$6,'processing','none','',$7,$8,$9,$10)`,
        [
          id,
          organizationId,
          row["Класс / группа"],
          row["Возрастная категория"],
          new Date().toISOString().slice(0, 10),
          cycle,
          code,
          fingerprint,
          batchId,
          c.review || "",
        ],
      );
      await persistAnalysis(client, id, c, "Система");
      created.push(id);
    }
    if (!created.length) throw Error("Новых записей нет. Проверьте историю попыток и архив.");
    await client.query(
      "INSERT INTO import_jobs(id,name,count,status,progress) VALUES($1,$2,$3,'Завершён',100)",
      [batchId, fileName || "СПТ", created.length],
    );
    await client.query("COMMIT");
    return { count: created.length, ids: created };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function markRows(ids: string[], action: string, user: string) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    !["restore", "archive", "verify", "recheck"].includes(action)
  )
    throw Error("Неверное действие");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      "UPDATE spt_results SET " +
        (action === "verify"
          ? "verified=true"
          : action === "recheck"
            ? "verified=false"
            : "archived=" + (action === "archive" ? "true" : "false")) +
        " WHERE id=ANY($1::text[])" +
        (action === "verify" || action === "recheck"
          ? " AND NOT archived AND review_note<>''"
          : "") +
        " RETURNING id",
      [ids],
    );
    for (const { id } of updated.rows)
      await client.query(
        "INSERT INTO history_entries(id,result_id,user_name,action,comment) VALUES($1,$2,$3,$4,'')",
        [
          randomUUID(),
          id,
          user || "Специалист",
          action === "verify"
            ? "Исходные данные сверены специалистом"
            : action === "recheck"
              ? "Возвращено на проверку"
              : action === "archive"
                ? "В архиве"
                : "Восстановлено",
        ],
      );
    await client.query("COMMIT");
    return { count: updated.rowCount };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function newSchool(name: string) {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length < 3 || clean.length > 160)
    throw Error("Введите название школы от 3 до 160 символов");
  const result = await pool.query(
    'INSERT INTO organizations(id,name,short_name) SELECT $1,$2,$2 WHERE NOT EXISTS (SELECT 1 FROM organizations WHERE lower(name)=lower($2)) RETURNING id,name,short_name AS "shortName"',
    [randomUUID(), clean],
  );
  if (!result.rowCount) throw Error("Такая организация уже существует");
  return result.rows[0];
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
  await pool.query(`UPDATE import_jobs SET progress = $2, status = $3 WHERE id = $1`, [
    id,
    progress,
    status,
  ]);
}

export async function listOrganizations() {
  const result = await pool.query(
    `SELECT id, name, short_name AS "shortName" FROM organizations ORDER BY name`,
  );
  return result.rows;
}
