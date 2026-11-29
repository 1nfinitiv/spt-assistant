import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/features/dashboard/dashboard";
import { resultsQuery, jobsQuery } from "@/services/api";
import { pageHead } from "@/services/head";
export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Обзор результатов СПТ",
      "Сводные демонстрационные показатели и результаты тестирования для педагогов-психологов.",
    ),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(resultsQuery),
      context.queryClient.ensureQueryData(jobsQuery),
    ]);
  },
  component: Dashboard,
});
