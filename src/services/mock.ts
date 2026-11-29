import { settingsStore } from "./settings";
import type { StudentResult, Organization, ImportJob, Filters, Recommendation } from "@/types";
export const organizations: Organization[] = [
  { id: "school1", name: "МБОУ «Гимназия № 12»", shortName: "Гимназия № 12" },
  { id: "school2", name: "МБОУ «Средняя школа № 24»", shortName: "Средняя школа № 24" },
  { id: "school3", name: "ГБПОУ «Педагогический колледж»", shortName: "Педагогический колледж" },
];
export const priorityLabels = {
  first: "Требует первоочередного внимания",
  additional: "Требует дополнительного внимания",
  none: "Дополнительных оснований не выявлено",
};
export const statusLabels = {
  done: "Обработан",
  processing: "Обрабатывается",
  pending: "Ожидает обработки",
};
export const recommendationLabels = {
  example: "Пример рекомендации",
  confirmed: "Подтверждена специалистом",
  rejected: "Отклонена",
  edited: "Отредактирована",
};
export const organizationName = (id: string) => organizations.find((o) => o.id === id)?.name ?? id;
export function createResult(i: number): StudentResult {
  const priority = i % 16 === 0 ? "first" : i % 5 === 0 ? "additional" : "none";
  return {
    id: `СПТ-${String(1024 + i).padStart(5, "0")}`,
    code: `УЧ-${String(2401 + i).padStart(5, "0")}`,
    organizationId: organizations[i % 3]?.id ?? "school1",
    group: `${7 + (i % 5)}${["А", "Б", "В"][i % 3]}`,
    age: i % 3 === 0 ? "13–14 лет" : i % 3 === 1 ? "15–16 лет" : "17–18 лет",
    date: `${i % 19 === 0 ? "2025" : "2026"}-11-${String(10 + (i % 15)).padStart(2, "0")}`,
    cycle: i % 19 === 0 ? "2025–2026" : "2026–2027",
    status: i < 1198 ? "done" : i < 1224 ? "processing" : "pending",
    priority,
    grounds:
      priority === "first"
        ? "Сочетание демонстрационных показателей"
        : priority === "additional"
          ? "Отдельные показатели требуют рассмотрения"
          : "Дополнительных оснований не выявлено",
    analysis: {
      indicators: [
        {
          id: "a",
          name: "Принятие",
          value: 38 + (i % 30),
          explanation:
            "Демонстрационное значение шкалы. Официальные пороги в прототипе не применяются.",
        },
        {
          id: "b",
          name: "Самоконтроль",
          value: 42 + (i % 35),
          explanation: "Пример отображения показателя, не психологическое заключение.",
        },
        {
          id: "c",
          name: "Социальная активность",
          value: 50 + (i % 25),
          explanation: "Значение приведено исключительно для демонстрации интерфейса.",
        },
      ],
      recommendations: [
        {
          id: "rec1",
          title: "Рассмотреть результат в индивидуальном контексте",
          description:
            "Пример: проверить полноту анкеты и сопоставить результаты с доступной специалисту информацией. Это не реальное методическое заключение.",
          source: "Демонстрационный шаблон · официальный методический источник не подключён",
          status: "example",
        },
        {
          id: "rec2",
          title: "Определить необходимость дополнительного внимания",
          description:
            "Пример: обсудить дальнейшие действия со специалистом с соблюдением конфиденциальности. Решение принимает педагог-психолог.",
          source: "Демонстрационный шаблон · не официальная рекомендация СПТ",
          status: "example",
        },
      ],
      history: [
        {
          date: "24.11.2026, 10:42",
          user: "Система",
          action: "Демонстрационный анализ завершён",
          comment: "Созданы примеры показателей и рекомендаций.",
        },
      ],
    },
  };
}
let results = Array.from({ length: 1248 }, (_, i) => createResult(i));
let jobs: ImportJob[] = [
  {
    id: "j1",
    name: "Результаты_гимназия_12.xlsx",
    date: "24.11.2026, 10:30",
    count: 416,
    status: "Завершён",
    progress: 100,
  },
  {
    id: "j2",
    name: "СПТ_школа_24.xlsx",
    date: "23.11.2026, 14:15",
    count: 416,
    status: "Завершён",
    progress: 100,
  },
  {
    id: "j3",
    name: "Колледж_ноябрь.csv",
    date: "22.11.2026, 09:20",
    count: 416,
    status: "Завершён с ошибками",
    progress: 100,
  },
];
export function filterResults(data: StudentResult[], f: Filters) {
  return data.filter(
    (r) =>
      (!f.organization || r.organizationId === f.organization) &&
      (!f.age || r.age === f.age) &&
      (!f.group || r.group === f.group) &&
      (!f.cycle || r.cycle === f.cycle) &&
      (!f.status || r.status === f.status) &&
      (!f.priority || r.priority === f.priority) &&
      (!f.search || r.code.toLowerCase().includes(f.search.toLowerCase())),
  );
}
export const mock = {
  getResults: async () => results,
  getJobs: async () => [...jobs],
  updateRecommendation: async (
    id: string,
    recId: string,
    status: Recommendation["status"],
    description?: string,
    comment = "",
    user?: string,
  ) => {
    results = results.map((r) =>
      r.id !== id
        ? r
        : {
            ...r,
            analysis: {
              ...r.analysis,
              recommendations: r.analysis.recommendations.map((rec) =>
                rec.id !== recId
                  ? rec
                  : { ...rec, status, ...(description !== undefined ? { description } : {}) },
              ),
              history: [
                {
                  date: new Date().toLocaleString("ru-RU"),
                  user: user ?? settingsStore.get().name,
                  action: recommendationLabels[status],
                  comment,
                },
                ...r.analysis.history,
              ],
            },
          },
    );
    return results;
  },
  addComment: async (id: string, comment: string, user?: string) => {
    results = results.map((r) =>
      r.id !== id
        ? r
        : {
            ...r,
            analysis: {
              ...r.analysis,
              history: [
                {
                  date: new Date().toLocaleString("ru-RU"),
                  user: user ?? settingsStore.get().name,
                  action: "Добавлен комментарий",
                  comment,
                },
                ...r.analysis.history,
              ],
            },
          },
    );
  },
  addJob: async (job: ImportJob) => {
    jobs = [job, ...jobs];
  },
  progressJob: async (id: string, progress: number) => {
    jobs = jobs.map((j) =>
      j.id === id
        ? { ...j, progress, status: progress === 100 ? "Завершён" : "Обрабатывается" }
        : j,
    );
  },
  importResults: async (rows: Record<string, unknown>[], organizationId: string) => {
    const start = results.length;
    results = [
      ...results,
      ...rows.map((row, i) => ({
        ...createResult(start + i),
        code: String(row["Код учащегося"] ?? `УЧ-${2401 + start + i}`),
        organizationId,
        cycle: "2026–2027",
        date: new Date().toISOString().slice(0, 10),
        group: String(row["Класс / группа"] ?? "Не указан"),
        age: String(row["Возрастная категория"] ?? "Не указана"),
        status: "done" as const,
        priority: "none" as const,
        grounds: "Демонстрационная обработка; официальная классификация не выполнялась",
      })),
    ];
  },
};
