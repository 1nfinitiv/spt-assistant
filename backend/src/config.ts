import dotenv from "dotenv";

dotenv.config();

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ?? "postgres://spt:spt@localhost:5433/spt",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  mlServiceUrl: process.env.ML_SERVICE_URL?.trim() || "",
  llmServiceUrl: process.env.LLM_SERVICE_URL?.trim() || "",
};
