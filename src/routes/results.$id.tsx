import { createFileRoute } from "@tanstack/react-router";
import { ResultDetail } from "@/features/results/detail";
import { resultsQuery } from "@/services/api";
import { pageHead } from "@/services/head";
export const Route = createFileRoute("/results/$id")({
  head: ({ params }) =>
    pageHead(
      `Результат ${params.id}`,
      "Показатели, примеры рекомендаций и история действий специалиста.",
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(resultsQuery),
  component: Detail,
});
function Detail() {
  const { id } = Route.useParams();
  return <ResultDetail key={id} id={id} />;
}
