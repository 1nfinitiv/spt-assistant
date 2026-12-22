import { organizations } from "./mock";
import type { ImportJob, StudentResult } from "@/types";
import type { mock } from "./mock";

function apiBase() {
  return String(import.meta.env.VITE_API_URL || "http://localhost:4000").replace(/\/$/, "");
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase()}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = await response.text();
    if (body.startsWith("{")) throw Error(JSON.parse(body).error);
    throw new Error(body || `API ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const httpApi: typeof mock = {
  getResults: async () => {
    const [list, schools] = await Promise.all([
      request<StudentResult[]>("/api/spt/results"),
      request<typeof organizations>("/api/organizations"),
    ]);
    if (typeof window !== "undefined") organizations.splice(0, organizations.length, ...schools);
    return list.map((r) =>
      /^1[АБ]$/.test(r.group) && r.grounds.includes("С-170")
        ? { ...r, group: "Группа " + r.group }
        : r,
    );
  },
  getJobs: () => request<ImportJob[]>("/api/spt/jobs"),
  updateRecommendation: async (
    id,
    recId,
    status,
    description,
    comment = "",
    user = "Специалист",
  ) => {
    await request(
      `/api/spt/results/${encodeURIComponent(id)}/recommendations/${encodeURIComponent(recId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status, description, comment, user }),
      },
    );
    return request<StudentResult[]>("/api/spt/results");
  },
  addComment: async (id, comment, user = "Специалист") => {
    await request(`/api/spt/results/${encodeURIComponent(id)}/comments`, {
      method: "POST",
      body: JSON.stringify({ comment, user }),
    });
  },
  addJob: async (job) => {
    await request("/api/spt/jobs", { method: "POST", body: JSON.stringify(job) });
  },
  progressJob: async (id, progress) => {
    await request(`/api/spt/jobs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ progress }),
    });
  },
  importResults: async (rows, organizationId) => {
    await request("/api/spt/import", {
      method: "POST",
      body: JSON.stringify({ organizationId, rows, fileName: "Импорт из интерфейса" }),
    });
  },
};

export function generatePlan(id: string, extra: string) {
  return request("/api/spt/results/" + encodeURIComponent(id) + "/draft", {
    method: "POST",
    body: JSON.stringify({ extra }),
  });
}
