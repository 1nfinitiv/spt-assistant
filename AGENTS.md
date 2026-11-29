## Frontend architecture
- Keep TanStack file routing and root providers; this is the supported framework routing system.
- Put typed demo data and mutations behind services/api.ts; feature UIs use shared TanStack Query keys so changes stay consistent. The HTTP adapter in services/http-api.ts talks to backend/ Express API.
- Keep file parsing and report exports in separate service modules; browser-only export libraries are dynamically imported to keep SSR safe.
- Use semantic tokens and shared layout/common components; each leaf route owns its page metadata.
