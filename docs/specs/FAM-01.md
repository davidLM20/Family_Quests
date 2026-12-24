# FAM-01: Walking Skeleton y Monorepo Base

## 1. Objetivo
Inicializar el monorepo `pnpm` (`packages/shared`, `apps/api`, `apps/web`) con TypeScript estricto y un endpoint `GET /health` validado con Zod de punta a punta.
Garantizar calidad determinista (Biome, typecheck, Vitest y build) en CI y entornos web/nube sin requerir Docker activo.

## 2. Archivos a crear/modificar
- `.gitignore`
- `package.json`
- `pnpm-workspace.yaml`
- `pnpm-lock.yaml`
- `tsconfig.base.json`
- `biome.json`
- `docker-compose.yml`
- `.github/workflows/ci.yml`
- `packages/shared/package.json`
- `packages/shared/tsconfig.json`
- `packages/shared/src/index.ts`
- `packages/shared/src/health.ts`
- `packages/shared/src/health.test.ts`
- `apps/api/package.json`
- `apps/api/tsconfig.json`
- `apps/api/.env.example`
- `apps/api/src/app.ts`
- `apps/api/src/index.ts`
- `apps/api/src/app.test.ts`
- `apps/web/package.json`
- `apps/web/tsconfig.json`
- `apps/web/.env.example`
- `apps/web/index.html`
- `apps/web/vite.config.ts`
- `apps/web/src/index.css`
- `apps/web/src/main.tsx`
- `apps/web/src/health.ts`
- `apps/web/src/health.test.ts`
- `apps/web/src/App.tsx`

## 3. Contratos/Tipos
- **`packages/shared/src/health.ts`:**
  - `healthResponseSchema`: `z.object({ status: z.literal("ok"), timestamp: z.string().datetime() })`
  - `HealthResponse`: `z.infer<typeof healthResponseSchema>`
- **Drizzle / Base de datos:** Sin tablas ni migraciones en este ticket. `docker-compose.yml` solo aprovisiona PostgreSQL para desarrollo local opcional; `/health`, `lint`, `typecheck`, `vitest` y `build` no deben depender de conexión a Postgres ni de Docker.

## 4. Criterios de aceptación verificables
- [ ] `pnpm install` instala el workspace sin errores usando exclusivamente `pnpm`.
- [ ] `pnpm dev` levanta en paralelo `apps/api` (Hono) y `apps/web` (Vite + React + Tailwind) en local.
- [ ] `GET /health` en `apps/api` responde HTTP `200` con `{ status: "ok", timestamp }` validado por `healthResponseSchema` de `packages/shared`.
- [ ] `apps/web` consume `GET /health` usando `VITE_API_URL`, valida la respuesta con `healthResponseSchema` y muestra el estado de conexión (conectado / cargando / error) sin duplicar tipos ni violar reglas de `DESIGN_SYSTEM.md`.
- [ ] Existen `.env.example` en `apps/api` y `apps/web`, y `docker-compose.yml` con servicio PostgreSQL local.
- [ ] `pnpm lint` (Biome), `pnpm typecheck` (`tsc --noEmit`), `pnpm test` (`vitest run`) y `pnpm build` pasan en verde en entorno web/nube **sin Docker activo**.
- [ ] `.github/workflows/ci.yml` ejecuta en `ubuntu-latest` con caché de `pnpm`: `lint`, `typecheck`, `test` y `build` en menos de 3 minutos.

## 5. Tests requeridos (Vitest)
- **`packages/shared/src/health.test.ts`:**
  - Acepta un payload válido `{ status: "ok", timestamp: "<ISO-8601>" }`.
  - Rechaza payloads con `status` distinto de `"ok"` o `timestamp` inválido/faltante.
- **`apps/api/src/app.test.ts`:**
  - `GET /health` via `app.request("/health")` retorna status `200` y JSON válido según `healthResponseSchema` sin requerir Postgres ni Docker.
- **`apps/web/src/health.test.ts`:**
  - `fetchHealth` parsea y retorna el payload válido cuando `fetch` responde `200`.
  - `fetchHealth` lanza error si la respuesta HTTP no es `ok` o el JSON incumple `healthResponseSchema`.
