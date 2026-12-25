import { batch, drafts, qwen } from "../modules/local.ts";
import type { PoolClient } from "pg";
import { createHash, randomUUID } from "node:crypto";
import { pool } from "./pool.ts";
import { type MlClassification } from "../modules/ml.ts";

export interface ImportRow {
  profile?: unknown[];
  extra?: string[];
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
          `SELECT id, title, description, source, status FROM recommendations WHERE result_id = $1 ORDER BY created_at,title`,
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
    group: row.display_name ?? row.group_name,
    originalGroup: row.group_name,
    classArchived: row.class_hidden,
    workState: row.work_state,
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
    add("display_name = ?", filters.group);
    add("cycle = ?", filters.cycle);
    add("status = ?", filters.status);
    add("priority = ?", filters.priority);
    if (filters.search) {
      values.push(`%${filters.search.toLowerCase()}%`);
      where.push(`LOWER(coalesce(student_code,code)) LIKE $${values.length}`);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    if (filters.compact === "1") {
      const records = await client.query(
        `SELECT v.*,c.payload->'indicators' AS measures FROM (SELECT * FROM visible_results ${clause}) v LEFT JOIN classifications c ON c.result_id=v.id ORDER BY v.created_at DESC,v.priority='first' DESC,v.priority='additional' DESC,v.student_code`,
        values,
      );
      return Promise.all(
        records.rows.map((r) =>
          mapResult(r, [
            (r.measures || []).map((i: { id: string; name: string; value: number }) => ({
              id: i.id,
              name: i.name,
              value: i.value,
            })),
            [],
            [],
          ]),
        ),
      );
    }
    const result = await client.query(
      `SELECT * FROM visible_results ${clause} ORDER BY created_at DESC, CASE priority WHEN 'first' THEN 0 WHEN 'additional' THEN 1 ELSE 2 END,code`,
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
    const result = await client.query(`SELECT * FROM visible_results WHERE id = $1`, [id]);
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
    `SELECT id, title, description, source, status FROM recommendations WHERE result_id = $1 ORDER BY created_at,title`,
    [id],
  );
  return result.rows;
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
  if (state.archived) throw Error("Сначала восстановите анкету из архива");
  const { description } = await qwen(saved.payload, extra);
  await pool.query(
    "INSERT INTO recommendations (id,result_id,title,description,source,status) VALUES ($1,$2,$3,$4,$5,'example')",
    [
      randomUUID(),
      id,
      "План беседы · черновик ИИ",
      description,
      "ИИ-ассистент · локально · проверьте перед использованием",
    ],
  );
  return { ok: true };
}
function identity(r: ImportRow) {
  const code = String(r["Код учащегося"] ?? "").trim();
  const cycle = r.cycle || "2025–2026";
  if (!code || !Array.isArray(r.profile) || r.profile.length !== 38)
    throw Error("Некорректная строка СПТ");
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([r.profile, r.level || "", r.extra || []]))
    .digest("hex");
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
    if (
      inFile.has(k) ||
      seen.get(k)?.has(fingerprint) ||
      seen.get(k)?.has(createHash("sha256").update(JSON.stringify(r.profile)).digest("hex"))
    )
      return "duplicate";
    inFile.add(k);
    return seen.has(k) ? "repeat" : "new";
  });
}
export async function importRows(organizationId: string, rows: ImportRow[], fileName?: string) {
  if (rows.length > 10000) throw Error("За одну загрузку принимается до 10 000 анкет");
  const client = await pool.connect();
  const created: string[] = [];
  const batchId = randomUUID();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE spt_results IN SHARE ROW EXCLUSIVE MODE");
    const aliases = await client.query(
      "SELECT cycle,label,original FROM class_settings WHERE organization_id=$1 AND label<>original",
      [organizationId],
    );
    const used = new Set(aliases.rows.map((r) => JSON.stringify([r.cycle, r.label.toLowerCase()])));
    if (
      rows.some((r) =>
        used.has(JSON.stringify([r.cycle, String(r["Класс / группа"]).toLowerCase()])),
      )
    )
      throw Error(
        "Название в файле совпадает с переименованной группой. Проверьте исходные названия в настройках.",
      );
    const states = await inspectRows(organizationId, rows, client);
    const accepted = rows.filter(
      (r, i) => states[i] === "new" || (states[i] === "repeat" && r.repeat),
    );
    const predictions = accepted.length ? await batch(accepted) : [];
    for (let i = 0; i < accepted.length; i += 250) {
      const records = accepted.slice(i, i + 250).map((row, j) => {
        const id = "СПТ-" + randomUUID();
        created.push(id);
        const c = predictions[i + j];
        return {
          ...identity(row),
          id,
          grp: row["Класс / группа"],
          age: row["Возрастная категория"],
          c,
          recs: drafts(c),
        };
      });
      const base =
        "WITH items AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id text,code text,cycle text,fingerprint text,grp text,age text,c jsonb,recs jsonb)) ";
      const json = JSON.stringify(records);
      await client.query(
        base +
          `INSERT INTO spt_results(id,code,organization_id,group_name,age,date,cycle,status,priority,grounds,student_code,fingerprint,batch_id)
        SELECT id,id,$2,grp,age,to_char(current_date,'YYYY-MM-DD'),cycle,'done',c->>'priority',c->>'grounds',code,fingerprint,$3 FROM items`,
        [json, organizationId, batchId],
      );
      await client.query(
        base +
          `INSERT INTO classifications(id,result_id,priority,grounds,model,payload)
        SELECT id,id,c->>'priority',c->>'grounds',c->>'model',c FROM items`,
        [json],
      );
      await client.query(
        base +
          `INSERT INTO spt_indicators(id,result_id,name,value,explanation)
        SELECT id||'-'||(v->>'id'),id,v->>'name',(v->>'value')::int,v->>'explanation' FROM items CROSS JOIN jsonb_array_elements(c->'indicators') v`,
        [json],
      );
      await client.query(
        base +
          `INSERT INTO recommendations(id,result_id,title,description,source,status)
        SELECT v->>'id',id,v->>'title',v->>'description',v->>'source',v->>'status' FROM items CROSS JOIN jsonb_array_elements(recs) v`,
        [json],
      );
      await client.query(
        "INSERT INTO history_entries(id,result_id,user_name,action) SELECT id,id,'Система','Анализ завершён' FROM unnest($1::text[]) id",
        [records.map((r) => r.id)],
      );
    }
    if (!created.length) throw Error("Новых записей нет. Проверьте историю попыток и архив.");
    await client.query(
      "INSERT INTO import_jobs(id,name,count,status,progress) VALUES($1,$2,$3,'Завершён',100)",
      [batchId, fileName || "СПТ", created.length],
    );
    await client.query("COMMIT");
    return { count: created.length, ids: created, batchId };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function markRows(ids: string[], action: string, user: string) {
  if (!Array.isArray(ids) || !ids.length || !["restore", "archive"].includes(action))
    throw Error("Неверное действие");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      "UPDATE spt_results SET archived=$1 WHERE id=ANY($2::text[]) RETURNING id",
      [action === "archive", ids],
    );
    await client.query(
      "INSERT INTO history_entries(id,result_id,user_name,action) SELECT gen_random_uuid()::text,id,$2,$3 FROM spt_results WHERE id=ANY($1::text[])",
      [ids, user || "Специалист", action === "archive" ? "В архиве" : "Восстановлено"],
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

export async function classSettings({
  org,
  cycle,
  original,
  label,
  hidden,
}: {
  org: string;
  cycle: string;
  original: string;
  label: string;
  hidden: boolean;
}) {
  const clean = String(label || "").trim();
  if (!clean || clean.length > 100 || typeof hidden !== "boolean")
    throw Error("Проверьте название группы");
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("LOCK TABLE class_settings IN SHARE ROW EXCLUSIVE MODE");
    const result = await db.query(
      `INSERT INTO class_settings(organization_id,cycle,original,label,hidden)
 SELECT $1,$2,$3,$4,$5 WHERE EXISTS(SELECT 1 FROM visible_results WHERE organization_id=$1 AND cycle=$2 AND group_name=$3)
 AND NOT EXISTS(SELECT 1 FROM visible_results WHERE organization_id=$1 AND cycle=$2 AND group_name<>$3 AND (lower(display_name)=lower($4) OR lower(group_name)=lower($4)))
 ON CONFLICT(organization_id,cycle,original) DO UPDATE SET label=EXCLUDED.label,hidden=EXCLUDED.hidden`,
      [org, cycle, original, clean, hidden],
    );
    if (!result.rowCount) throw Error("Группа не найдена или название занято");
    await db.query("COMMIT");
    return { ok: true };
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
export async function workState(id: string, state: string, user: string) {
  if (
    ![
      "Не рассмотрено",
      "В работе",
      "Запланирована беседа",
      "Повторное наблюдение",
      "Завершено",
    ].includes(state)
  )
    throw Error("Неизвестный статус");
  const q = await pool.query(
    `WITH changed AS (UPDATE spt_results SET work_state=$2 WHERE id=$1 AND NOT archived RETURNING id)
 INSERT INTO history_entries(id,result_id,user_name,action) SELECT gen_random_uuid()::text,id,$3,$2 FROM changed`,
    [id, state, user || "Специалист"],
  );
  if (!q.rowCount) throw Error("Анкета недоступна");
  return { ok: true };
}
