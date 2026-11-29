import { createFileRoute } from "@tanstack/react-router";
import { ImportPage } from "@/features/import/import";
import { resultsQuery, jobsQuery } from "@/services/api";
import { pageHead } from "@/services/head";
export const Route = createFileRoute("/import")({
  head: () =>
    pageHead("Импорт данных", "Загрузка, проверка CSV и XLSX и демонстрационная обработка анкет."),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(resultsQuery),
      context.queryClient.ensureQueryData(jobsQuery),
    ]);
  },
  component: ImportPage,
});
