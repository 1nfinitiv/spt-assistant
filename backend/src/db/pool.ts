import pg from "pg";
import { config } from "../config.ts";

export const pool = new pg.Pool({
  options: ["1", "check"].includes(process.env.SPT_DEMO || "")
    ? process.env.SPT_DEMO === "check"
      ? "-c search_path=spt_rehearsal"
      : "-c search_path=spt_show"
    : undefined,
  connectionString: config.databaseUrl,
});
