# FAM-02: Autenticación y Creación/Unión a un Hogar Familiar

## 1. Objetivo
Integrar autenticación con Supabase Auth en `apps/web` y validación de JWT en middleware de `apps/api`, junto con el esquema Drizzle ORM de `households` y `members`.
Habilitar los flujos de crear hogar, unirse mediante código de invitación único y listar los integrantes del hogar con contratos Zod en `packages/shared` y pruebas deterministas sin Docker ni red.

## 2. Archivos a crear/modificar
- `pnpm-lock.yaml`
- `packages/shared/src/household.ts`
- `packages/shared/src/household.test.ts`
- `packages/shared/src/index.ts`
- `apps/api/package.json`
- `apps/api/.env.example`
- `apps/api/drizzle.config.ts`
- `apps/api/src/db/schema.ts`
- `apps/api/src/db/index.ts`
- `apps/api/src/middleware/auth.ts`
- `apps/api/src/repositories/household.ts`
- `apps/api/src/routes/households.ts`
- `apps/api/src/app.ts`
- `apps/api/src/index.ts`
- `apps/api/src/app.test.ts`
- `apps/api/src/households.test.ts`
- `apps/web/package.json`
- `apps/web/.env.example`
- `apps/web/src/lib/supabase.ts`
- `apps/web/src/api/household.ts`
- `apps/web/src/api/household.test.ts`
- `apps/web/src/components/AuthForm.tsx`
- `apps/web/src/components/HouseholdOnboarding.tsx`
- `apps/web/src/components/HouseholdView.tsx`
- `apps/web/src/App.tsx`

## 3. Contratos/Tipos, Drizzle e Inyección de Dependencias
- **`packages/shared/src/household.ts`** (re-exportado en `index.ts`):
  - `householdSchema`: `z.object({ id: z.string().uuid(), name: z.string().min(1).max(80), inviteCode: z.string().min(6).max(16), createdAt: z.string().datetime() })`
  - `memberSchema`: `z.object({ id: z.string().uuid(), householdId: z.string().uuid(), userId: z.string().uuid(), displayName: z.string().min(1).max(60), companionId: z.string().uuid().nullable(), companionChangedAt: z.string().datetime().nullable(), xp: z.number().int().nonnegative(), coins: z.number().int().nonnegative() })`
  - `createHouseholdInputSchema`: `z.object({ name: z.string().trim().min(2).max(80), displayName: z.string().trim().min(1).max(60) })`
  - `joinHouseholdInputSchema`: `z.object({ inviteCode: z.string().trim().min(6).max(16), displayName: z.string().trim().min(1).max(60) })`
  - `householdDetailResponseSchema`: `z.object({ household: householdSchema, members: z.array(memberSchema) })`
  - Tipos inferidos: `Household`, `Member`, `CreateHouseholdInput`, `JoinHouseholdInput`, `HouseholdDetailResponse`.
- **Drizzle ORM (`apps/api/src/db/schema.ts`):**
  - `households`: `id` (uuid PK defaultRandom), `name` (text notNull), `invite_code` (text notNull unique), `created_at` (timestamp withTimeZone defaultNow notNull).
  - `members`: `id` (uuid PK defaultRandom), `household_id` (uuid FK → `households.id` cascade notNull), `user_id` (uuid notNull unique — 1 hogar por usuario en MVP), `display_name` (text notNull), `companion_id` (uuid nullable), `companion_changed_at` (timestamp withTimeZone nullable), `xp` (integer default 0 notNull), `coins` (integer default 0 notNull).
- **Endpoints (`apps/api`):**
  - Middleware `authMiddleware` en `/households/*`: exige `Authorization: Bearer <jwt>`, responde `401` si falta o es inválido, e inyecta `userId` en el contexto de Hono. Actualizar CORS para permitir `GET`, `POST`, `OPTIONS` y headers `Authorization`, `Content-Type`.
  - `GET /households/me`: `200` con `householdDetailResponseSchema` o `404` si el usuario aún no pertenece a un hogar.
  - `POST /households`: valida con `createHouseholdInputSchema`, crea hogar (código único de 8 caracteres alfanuméricos en mayúsculas) + primer miembro, devuelve `201` con `householdDetailResponseSchema` (`409` si el usuario ya tiene hogar, `400` si payload inválido).
  - `POST /households/join`: valida con `joinHouseholdInputSchema`, agrega miembro al hogar por `inviteCode`, devuelve `200` con `householdDetailResponseSchema` (`404` si código no existe, `409` si el usuario ya tiene hogar, `400` si payload inválido).
- **Inyección / Mocking (sin Docker ni red en tests/CI):**
  - `apps/api/src/app.ts` expone `createApp({ authVerifier, householdRepo })` además de un `app` por defecto con inicialización perezosa (lazy) para runtime.
  - `AuthVerifier`: `(token: string) => Promise<{ userId: string } | null>`. Producción valida JWT de Supabase con `jose` (`SUPABASE_JWT_SECRET`); tests inyectan un verificador mock en memoria.
  - `HouseholdRepository`: interfaz (`getByUserId`, `createWithMember`, `joinByInviteCode`) con implementación Drizzle (`postgres` + `drizzle-orm`) para runtime e implementación en memoria para tests.
  - `apps/web/src/api/household.ts`: funciones puras (`getMyHousehold`, `createHousehold`, `joinHousehold`) que aceptan `fetchImpl = fetch` inyectable y validan respuestas con `householdDetailResponseSchema`. `supabase.ts` lee `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (placeholders en `.env.example`).

## 4. Criterios de aceptación verificables
- [ ] Rutas `/households/*` responden `401` sin cabecera `Authorization: Bearer <token>` válida.
- [ ] Un usuario autenticado sin hogar puede crear uno (`POST /households`) y recibe un `inviteCode` único y su registro en `members`.
- [ ] Un segundo usuario autenticado puede unirse (`POST /households/join`) con ese `inviteCode` y ambos aparecen en `GET /households/me`.
- [ ] Un usuario que ya pertenece a un hogar recibe `409` al intentar crear o unirse a otro (fuera de alcance: múltiples hogares).
- [ ] `apps/web` ofrece pantallas mínimas (login/registro Supabase, crear o unirse a hogar, vista del hogar con código de invitación y lista de miembros) cumpliendo `docs/DESIGN_SYSTEM.md` (Tactile Playful UI, sin sombras difuminadas, `min-h-[44px]`, `prefers-reduced-motion`).
- [ ] `.env.example` actualizados con placeholders (`SUPABASE_JWT_SECRET` en api; `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en web) sin secretos reales.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build` pasan sin Docker ni conexión externa.

## 5. Tests requeridos (Vitest)
- **`packages/shared/src/household.test.ts`:**
  - Valida payloads correctos de `createHouseholdInputSchema`, `joinHouseholdInputSchema` y `householdDetailResponseSchema`.
  - Rechaza nombres vacíos, códigos de invitación demasiado cortos/largos y UUIDs inválidos.
- **`apps/api/src/households.test.ts`:**
  - `GET /households/me`, `POST /households` y `POST /households/join` devuelven `401` sin token o con token inválido.
  - Usuario A sin hogar recibe `404` en `GET /households/me`, crea hogar (`201`) y recibe `inviteCode`.
  - Usuario B se une con el `inviteCode` (`200`) y ambos aparecen en `members` al consultar `GET /households/me`.
  - Código de invitación inexistente devuelve `404`; intento de crear/unirse teniendo ya hogar devuelve `409`; payload inválido devuelve `400`.
- **`apps/web/src/api/household.test.ts`:**
  - `getMyHousehold` devuelve `null` ante `404`, parsea con Zod ante `200` y lanza error en `401`/JSON inválido.
  - `createHousehold` y `joinHousehold` envían `Authorization: Bearer <token>` y validan la respuesta con `householdDetailResponseSchema` usando `fetch` mockeado.
