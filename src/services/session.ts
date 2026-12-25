import type { StudentResult, Organization } from "@/types";
import { useQuery } from "@tanstack/react-query";
import { request } from "./http-api";
import { organizations } from "./mock";
export function useSchools() {
  const q = useQuery({
    queryKey: ["schools"],
    queryFn: () => request<Organization[]>("/api/organizations"),
    enabled: typeof window !== "undefined" && import.meta.env.VITE_USE_MOCK !== "true",
    retry: false,
  });
  return q.data ?? organizations;
}
export function latest(all: StudentResult[]) {
  const seen = new Set<string>();
  return all.filter((r) => {
    const k = JSON.stringify([r.organizationId, r.code, r.cycle]);
    if (r.archived || seen.has(k)) return false;
    seen.add(k);
    return !r.classArchived;
  });
}
import { useState, useEffect } from "react";
// Состояние фильтров живёт только в этой вкладке до перезагрузки.
const choices = new Map<string, unknown>();
export function useChoice<T>(key: string, initial: T) {
  const state = useState<T>(() => (choices.has(key) ? (choices.get(key) as T) : initial));
  const value = state[0];
  useEffect(() => {
    choices.set(key, value);
  }, [key, value]);
  return state;
}
export function clearGroups() {
  for (const key of choices.keys())
    if (key.endsWith(".filters") || key === "dashboard.group") choices.delete(key);
}
export function post<T>(path: string, body: unknown) {
  return request<T>("/api/" + path, { method: "POST", body: JSON.stringify(body) });
}

export const workOptions = [
  "Не рассмотрено",
  "В работе",
  "Запланирована беседа",
  "Повторное наблюдение",
  "Завершено",
].map((value) => ({ value, label: value }));
export function showImport(id: string) {
  for (const key of choices.keys()) if (key.startsWith("results.")) choices.delete(key);
  choices.set("results.batch", id);
  choices.set("results.view", "history");
}
