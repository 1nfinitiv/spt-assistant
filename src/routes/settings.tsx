import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/features/settings/settings";
import { pageHead } from "@/services/head";
export const Route = createFileRoute("/settings")({
  head: () =>
    pageHead(
      "Настройки",
      "Профиль специалиста, образовательная организация и параметры СПТ Ассистента.",
    ),
  component: SettingsPage,
});
