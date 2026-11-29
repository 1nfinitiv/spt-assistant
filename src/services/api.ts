import { queryOptions } from "@tanstack/react-query";
import { mock } from "./mock";
import { httpApi } from "./http-api";

const useMock = import.meta.env.VITE_USE_MOCK === "true";
export const api = useMock ? mock : httpApi;
export const resultsQuery = queryOptions({
  queryKey: ["results"],
  queryFn: api.getResults,
  staleTime: Infinity,
});
export const jobsQuery = queryOptions({
  queryKey: ["jobs"],
  queryFn: api.getJobs,
  staleTime: Infinity,
});
