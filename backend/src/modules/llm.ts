import type { MlClassification } from "./ml.ts";

export interface LlmRecommendation {
  id: string;
  title: string;
  description: string;
  source: string;
  status: "example";
}

export interface LlmResult {
  recommendations: LlmRecommendation[];
  model: string;
  source: "http" | "stub";
}

function stubRecommend(resultId: string, classification: MlClassification): LlmResult {
  const extra =
    classification.priority === "first"
      ? "При наличии оснований для первоочередного внимания сохранить конфиденциальность и действовать по внутреннему регламенту организации."
      : classification.priority === "additional"
        ? "Имеет смысл уточнить контекст у педагога-психолога и не делать выводов только по числовым шкалам."
        : "Достаточно зафиксировать результат в журнале обработки и продолжить плановую работу.";
  return {
    model: "spt-llm-stub-v1",
    source: "stub",
    recommendations: [
      {
        id: `${resultId}-rec1`,
        title: "Рассмотреть результат в индивидуальном контексте",
        description: `Проверить полноту анкеты и сопоставить результат с доступной специалисту информацией. ${extra}`,
        source: "LLM-модуль (заглушка) · официальный методический источник не подключён",
        status: "example",
      },
      {
        id: `${resultId}-rec2`,
        title: "Определить необходимость дополнительного внимания",
        description:
          "Обсудить дальнейшие действия со специалистом. Решение принимает педагог-психолог, система только предлагает формулировки.",
        source: "LLM-модуль (заглушка) · не официальная рекомендация СПТ",
        status: "example",
      },
    ],
  };
}

export async function generateRecommendations(
  resultId: string,
  classification: MlClassification,
  serviceUrl: string,
): Promise<LlmResult> {
  if (!serviceUrl) return stubRecommend(resultId, classification);
  const response = await fetch(`${serviceUrl.replace(/\/$/, "")}/recommend`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ resultId, classification }),
  });
  if (!response.ok) {
    throw new Error(`LLM-сервис вернул ${response.status}`);
  }
  return { ...((await response.json()) as LlmResult), source: "http" };
}
