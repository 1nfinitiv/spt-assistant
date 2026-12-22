export type MlPriority = "first" | "additional" | "none";

export interface MlClassification {
  review?: string;
  priority: MlPriority;
  grounds: string;
  indicators: Array<{ id: string; name: string; value: number; explanation: string }>;
  model: string;
  source: "http" | "stub" | "local";
}

interface ClassifyInput {
  code: string;
  group: string;
  age: string;
  scores?: Record<string, number>;
}

const GROUNDS: Record<MlPriority, string> = {
  first: "Сочетание показателей требует первоочередного внимания специалиста",
  additional: "Отдельные показатели требуют дополнительного рассмотрения",
  none: "Дополнительных оснований не выявлено",
};

function stubClassify(input: ClassifyInput): MlClassification {
  const seed = [...input.code].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const priority: MlPriority = seed % 16 === 0 ? "first" : seed % 5 === 0 ? "additional" : "none";
  const acceptance = 38 + (seed % 30);
  const control = 42 + (seed % 35);
  const activity = 50 + (seed % 25);
  return {
    priority,
    grounds: GROUNDS[priority],
    model: "spt-ml-stub-v1",
    source: "stub",
    indicators: [
      {
        id: "a",
        name: "Принятие",
        value: input.scores?.acceptance ?? acceptance,
        explanation:
          "Значение шкалы для демонстрации классификации. Официальные пороги не применяются.",
      },
      {
        id: "b",
        name: "Самоконтроль",
        value: input.scores?.control ?? control,
        explanation: "Пример показателя, не психологическое заключение.",
      },
      {
        id: "c",
        name: "Социальная активность",
        value: input.scores?.activity ?? activity,
        explanation: "Значение приведено для маршрутизации в LLM-модуль.",
      },
    ],
  };
}

export async function classifyResult(
  input: ClassifyInput,
  serviceUrl: string,
): Promise<MlClassification> {
  if (!serviceUrl) return stubClassify(input);
  const response = await fetch(`${serviceUrl.replace(/\/$/, "")}/classify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(`ML-сервис вернул ${response.status}`);
  }
  return { ...((await response.json()) as MlClassification), source: "http" };
}
