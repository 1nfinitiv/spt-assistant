import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { pool } from "./db/pool.ts";

async function main() {
  await migrate();
  const app = createApp();
  app.listen(config.port, process.env.SPT_DEMO ? "127.0.0.1" : "localhost", () => {
    console.log(`API СПТ: http://${process.env.SPT_DEMO?"127.0.0.1":"localhost"}:${config.port}`);
    console.log("Документация эндпоинтов: GET /health");
  });
}

main().catch(async (error) => {
  console.error("Не удалось запустить backend. Проверьте PostgreSQL и DATABASE_URL.");
  console.error(error);
  await pool.end();
  process.exit(1);
});
