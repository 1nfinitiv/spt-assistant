import express from "express";
import cors from "cors";
import { config } from "./config.ts";
import {
  generateDraft,
  classSettings,
  workState,
  addComment,
  addJob,
  analyzeResult,
  getClassification,
  getRecommendations,
  getResult,
  inspectRows,
  markRows,
  newSchool,
  importRows,
  listJobs,
  listOrganizations,
  listResults,
  progressJob,
  updateRecommendation,
} from "./db/results.ts";

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: "20mb" }));

  app.post("/api/spt/results/:id/draft", async (req, res) => {
    res.json(await generateDraft(String(req.params.id), String(req.body?.extra || "")));
  });
  app.post("/api/spt/group", async (req, res) => {
    res.json(await classSettings(req.body));
  });
  app.post("/api/spt/work", async (req, res) => {
    res.json(await workState(req.body.id, req.body.state, req.body.user));
  });
  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "spt-backend" });
  });

  app.post("/api/organizations", async (req, res) => {
    res.json(await newSchool(String(req.body.name || "")));
  });
  app.post("/api/spt/check", async (req, res) => {
    res.json(await inspectRows(req.body.organizationId, req.body.rows));
  });
  app.post("/api/spt/mark", async (req, res) => {
    res.json(await markRows(req.body.ids, req.body.action, req.body.user));
  });
  app.get("/api/organizations", async (_req, res) => {
    res.json(await listOrganizations());
  });

  app.get("/api/spt/results", async (req, res) => {
    const q = req.query as Record<string, string | undefined>;
    res.json(await listResults(q));
  });

  app.get("/api/spt/results/:id", async (req, res) => {
    const result = await getResult(String(req.params.id));
    if (!result) {
      res.status(404).json({ error: "Результат не найден" });
      return;
    }
    res.json(result);
  });

  app.get("/api/spt/results/:id/classification", async (req, res) => {
    const classification = await getClassification(String(req.params.id));
    if (!classification) {
      res.status(404).json({ error: "Классификация не найдена" });
      return;
    }
    res.json(classification);
  });

  app.get("/api/spt/results/:id/recommendations", async (req, res) => {
    const result = await getResult(String(req.params.id));
    if (!result) {
      res.status(404).json({ error: "Результат не найден" });
      return;
    }
    res.json(await getRecommendations(String(req.params.id)));
  });

  app.post("/api/spt/results/:id/analyze", async (req, res) => {
    const result = await analyzeResult(String(req.params.id));
    if (!result) {
      res.status(404).json({ error: "Результат не найден" });
      return;
    }
    res.json(result);
  });

  app.patch("/api/spt/results/:id/recommendations/:recId", async (req, res) => {
    const body = req.body as {
      status?: "example" | "confirmed" | "rejected" | "edited";
      description?: string;
      comment?: string;
      user?: string;
    };
    if (!body.status) {
      res.status(400).json({ error: "Нужно поле status" });
      return;
    }
    const result = await updateRecommendation(
      String(req.params.id),
      String(req.params.recId),
      body.status,
      body.description,
      body.comment ?? "",
      body.user ?? "Специалист",
    );
    if (!result) {
      res.status(404).json({ error: "Рекомендация не найдена" });
      return;
    }
    res.json(result);
  });

  app.post("/api/spt/results/:id/comments", async (req, res) => {
    const body = req.body as { comment?: string; user?: string };
    if (!body.comment?.trim()) {
      res.status(400).json({ error: "Нужен комментарий" });
      return;
    }
    const result = await addComment(
      String(req.params.id),
      body.comment.trim(),
      body.user ?? "Специалист",
    );
    if (!result) {
      res.status(404).json({ error: "Результат не найден" });
      return;
    }
    res.json(result);
  });

  app.get("/api/spt/jobs", async (_req, res) => {
    res.json(await listJobs());
  });

  app.post("/api/spt/jobs", async (req, res) => {
    const job = req.body as {
      id: string;
      name: string;
      count: number;
      status: string;
      progress: number;
    };
    if (!job?.id || !job.name) {
      res.status(400).json({ error: "Нужны id и name" });
      return;
    }
    await addJob(job);
    res.status(201).json(job);
  });

  app.patch("/api/spt/jobs/:id", async (req, res) => {
    const progress = Number((req.body as { progress?: number }).progress);
    if (Number.isNaN(progress)) {
      res.status(400).json({ error: "Нужно поле progress" });
      return;
    }
    await progressJob(String(req.params.id), progress);
    res.json({ ok: true });
  });

  app.post("/api/spt/import", async (req, res) => {
    const body = req.body as {
      organizationId?: string;
      fileName?: string;
      rows?: Array<Record<string, unknown>>;
    };
    if (!body.organizationId || !Array.isArray(body.rows)) {
      res.status(400).json({ error: "Нужны organizationId и rows" });
      return;
    }
    const imported = await importRows(body.organizationId, body.rows, body.fileName);
    res.status(201).json(imported);
  });

  app.use(
    (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      console.error(error);
      res
        .status(500)
        .json({ error: error instanceof Error ? error.message : "Внутренняя ошибка сервера" });
    },
  );

  return app;
}
