import { createFileRoute } from "@tanstack/react-router";
import { Analytics } from "@/features/analytics/analytics";
import { resultsQuery } from "@/services/api";
import { pageHead } from "@/services/head";
export const Route = createFileRoute("/analytics")({
  head: () =>
    pageHead(
      "Аналитика СПТ",
      "Интерактивные диаграммы демонстрационных результатов и динамики обработки.",
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(resultsQuery),
  component: Analytics,
});
