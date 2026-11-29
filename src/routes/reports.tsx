import { createFileRoute } from "@tanstack/react-router";
import { Reports } from "@/features/reports/reports";
import { resultsQuery } from "@/services/api";
import { pageHead } from "@/services/head";
export const Route = createFileRoute("/reports")({
  head: () => pageHead("Отчёты СПТ", "Формирование демонстрационных отчётов в DOCX, PDF и XLSX."),
  loader: ({ context }) => context.queryClient.ensureQueryData(resultsQuery),
  component: Reports,
});
