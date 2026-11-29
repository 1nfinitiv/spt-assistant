# СПТ Ассистент

Помощь педагогам-психологам в анализе результатов социально-психологического тестирования.

Состав:

- `src/` — интерфейс на React и TypeScript
- `backend/` — API на Node.js, Express и PostgreSQL

## Запуск

Нужны Node.js, npm и Docker.

```sh
cd backend
docker compose up -d
npm i
npm run dev
```

Во втором терминале:

```sh
cp .env.example .env
npm i
npm run dev
```

- UI: http://localhost:3000
- API: http://localhost:4000/health

Без PostgreSQL интерфейс можно поднять на демо-данных: в `.env` указать `VITE_USE_MOCK=true`.
