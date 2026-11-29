# Backend СПТ Ассистент

Node.js + Express + PostgreSQL. Каркас API для загрузки результатов СПТ, классификации (ML) и рекомендаций (LLM).

## Схема взаимодействия

```
Frontend (React) → REST API (Express) → PostgreSQL
                         ↓
              ML-модуль (HTTP или заглушка)
                         ↓
              LLM-модуль (HTTP или заглушка)
```

Если `ML_SERVICE_URL` / `LLM_SERVICE_URL` пустые, используются локальные заглушки с тем же контрактом, что и внешние сервисы (`POST /classify`, `POST /recommend`).

## Запуск

Нужны Docker и Node.js.

```sh
cd backend
docker compose up -d
cp .env.example .env
npm i
npm run dev
```

Проверка: http://localhost:4000/health

PostgreSQL слушает порт **5433**, чтобы не пересекаться с локальным Postgres на 5432.

## API

| Метод | Путь | Назначение |
| --- | --- | --- |
| GET | `/health` | Проверка сервиса |
| GET | `/api/organizations` | Организации |
| GET | `/api/spt/results` | Список результатов (фильтры query) |
| GET | `/api/spt/results/:id` | Карточка результата |
| GET | `/api/spt/results/:id/classification` | Результат ML-классификации |
| GET | `/api/spt/results/:id/recommendations` | Рекомендации LLM |
| POST | `/api/spt/results/:id/analyze` | Повторный запуск ML + LLM |
| PATCH | `/api/spt/results/:id/recommendations/:recId` | Статус рекомендации |
| POST | `/api/spt/results/:id/comments` | Комментарий специалиста |
| GET/POST/PATCH | `/api/spt/jobs` | Журнал загрузок |
| POST | `/api/spt/import` | Загрузка строк СПТ → ML → LLM → БД |

Пример загрузки:

```sh
curl -X POST http://localhost:4000/api/spt/import -H "Content-Type: application/json" -d "{\"organizationId\":\"school1\",\"fileName\":\"demo.xlsx\",\"rows\":[{\"Код учащегося\":\"ДЕМО-100\",\"Класс / группа\":\"9А\",\"Возрастная категория\":\"15–16 лет\"}]}"
```
