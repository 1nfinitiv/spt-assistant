import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pool } from "./pool.ts";
import { seedIfEmpty } from "./seed.ts";

const root = path.dirname(fileURLToPath(import.meta.url));

export async function migrate() {
  const sql = await readFile(path.join(root, "schema.sql"), "utf8");
  if (["1", "check"].includes(process.env.SPT_DEMO || ""))
    await pool.query(
      process.env.SPT_DEMO === "check"
        ? "CREATE SCHEMA IF NOT EXISTS spt_rehearsal"
        : "CREATE SCHEMA IF NOT EXISTS spt_show",
    );
  await pool.query(sql);
  await seedIfEmpty();
}

const invokedDirectly = process.argv[1]?.includes("migrate.ts") ?? false;
if (invokedDirectly) {
  migrate()
    .then(async () => {
      console.log("Миграции применены");
      await pool.end();
    })
    .catch(async (error) => {
      console.error(error);
      await pool.end();
      process.exit(1);
    });
}
