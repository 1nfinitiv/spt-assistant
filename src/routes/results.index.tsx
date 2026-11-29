import { createFileRoute } from "@tanstack/react-router";
import { Results } from "@/features/results/results";
import { resultsQuery } from "@/services/api";
import { pageHead } from "@/services/head";
export const Route = createFileRoute("/results/")({
  head: () =>
    pageHead("Результаты СПТ", "Поиск и просмотр обезличенных демонстрационных результатов СПТ."),
  loader: ({ context }) => context.queryClient.ensureQueryData(resultsQuery),
  component: Results,
});
