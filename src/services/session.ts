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
    return true;
  });
}
export function pending(r: StudentResult) {
  return !!r.review && !r.verified;
}
export function post<T>(path: string, body: unknown) {
  return request<T>("/api/" + path, { method: "POST", body: JSON.stringify(body) });
}
