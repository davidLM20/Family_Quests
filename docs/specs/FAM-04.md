# FAM-04: CRUD de Tareas Grupales del Hogar y Marcado Diario en 1-Tap

## 1. Objetivo
Implementar las tablas Drizzle de `tasks`, `task_logs` (y definición mínima de `companions` para leer afinidad/bono) junto con los endpoints CRUD de tareas del hogar y `POST /tasks/:id/complete` integrados con el motor determinista de `packages/shared`.
Conectar el cliente de `apps/web` con contratos Zod compartidos y actualización optimista vía TanStack Query para crear, editar, archivar y completar tareas diarias en 1-tap con aislamiento estricto por `household_id` y pruebas sin Docker ni red.

## 2. Archivos a crear/modificar
- `pnpm-lock.yaml`
- `packages/shared/src/task.ts`
- `packages/shared/src/task.test.ts`
- `packages/shared/src/index.ts`
- `apps/api/src/db/schema.ts`
- `apps/api/src/repositories/task.ts`
- `apps/api/src/routes/tasks.ts`
- `apps/api/src/app.ts`
- `apps/api/src/app.test.ts`
- `apps/api/src/tasks.test.ts`
- `apps/web/package.json`
- `apps/web/src/lib/query-client.ts`
- `apps/web/src/main.tsx`
- `apps/web/src/api/tasks.ts`
- `apps/web/src/api/tasks.test.ts`
- `apps/web/src/hooks/useTasks.ts`
- `apps/web/src/hooks/useTasks.test.ts`
- `apps/web/src/components/TaskPoolSection.tsx`
- `apps/web/src/components/HouseholdView.tsx`
- `apps/web/src/App.tsx`

## 3. Contratos/Tipos, Drizzle e Inyección de Dependencias
- **`packages/shared/src/task.ts`** (re-exportado en `packages/shared/src/index.ts`):
  - `TASK_TYPES = ["simple", "compound"] as const`, `taskTypeSchema = z.enum(TASK_TYPES)`.
  - `TASK_STATUSES = ["active", "completed", "archived"] as const`, `taskStatusSchema = z.enum(TASK_STATUSES)`.
  - `taskSchema`: `z.object({ id: z.string().uuid(), householdId: z.string().uuid(), title: z.string().min(1).max(120), category: taskCategorySchema, type: taskTypeSchema, basePoints: z.number().int().min(1).max(1000), status: taskStatusSchema, createdAt: z.string().datetime(), updatedAt: z.string().datetime() })`.
  - `taskLogSchema`: `z.object({ id: z.string().uuid(), taskId: z.string().uuid(), memberId: z.string().uuid(), pointsEarned: z.number().int().nonnegative(), coinsEarned: z.number().int().nonnegative(), completedAt: z.string().datetime() })`.
  - `createTaskInputSchema`: `z.object({ title: z.string().trim().min(1).max(120), category: taskCategorySchema, basePoints: z.number().int().min(1).max(1000), type: taskTypeSchema.default("simple") })`.
  - `updateTaskInputSchema`: campos opcionales (`title`, `category`, `basePoints`, `type`, `status`) validando al menos un campo presente.
  - `listTasksQuerySchema`: `z.object({ category: taskCategorySchema.optional(), status: taskStatusSchema.default("active") })`.
  - Respuestas: `taskResponseSchema` (`{ task }`), `taskListResponseSchema` (`{ tasks }`), `completeTaskResponseSchema` (`{ task, taskLog, points: taskPointsResultSchema, member: memberSchema }`).
  - Tipos inferidos: `TaskType`, `TaskStatus`, `Task`, `TaskLog`, `CreateTaskInput` (`z.input`), `UpdateTaskInput`, `ListTasksQuery`, `TaskResponse`, `TaskListResponse`, `CompleteTaskResponse`.
- **Drizzle ORM (`apps/api/src/db/schema.ts`):**
  - `companions`: `id` (uuid PK defaultRandom), `slug` (text notNull unique), `name` (text notNull), `affinity_category` (text notNull), `bonus_rate` (real default 0.2 notNull). Referencia opcional desde `members.companion_id` (`onDelete: "set null"`). *(Semilla, catálogo y cambio semanal quedan en FAM-07).*
  - `tasks`: `id` (uuid PK defaultRandom), `household_id` (uuid FK → `households.id` cascade notNull), `title` (text notNull), `category` (text notNull), `type` (text default `"simple"` notNull), `base_points` (integer notNull), `status` (text default `"active"` notNull), `created_at` y `updated_at` (timestamp withTimeZone defaultNow notNull). Índice `(household_id, status)`.
  - `task_logs`: `id` (uuid PK defaultRandom), `task_id` (uuid FK → `tasks.id` cascade notNull), `member_id` (uuid FK → `members.id` cascade notNull), `points_earned` (integer notNull), `coins_earned` (integer notNull), `completed_at` (timestamp withTimeZone defaultNow notNull). Índices en `(task_id)` y `(member_id, completed_at)`.
- **Endpoints (`apps/api`):**
  - Montar `authMiddleware` en `/tasks` y `/tasks/*`; ampliar CORS `allowMethods` en `app.ts` a `["GET", "POST", "PATCH", "DELETE", "OPTIONS"]`.
  - Todo endpoint resuelve la membresía del `userId` autenticado (`403` si no pertenece a un hogar) y filtra estrictamente por su `household_id` (`404` si la tarea no existe o pertenece a otro hogar, sin filtrar existencia).
  - `GET /tasks`: valida query con `listTasksQuerySchema` (`400` si es inválida), retorna `200` con `taskListResponseSchema` (por defecto `status=active`).
  - `POST /tasks`: valida con `createTaskInputSchema` (`400` si es inválido), crea tarea `active` en el hogar del usuario y responde `201` con `taskResponseSchema`.
  - `PATCH /tasks/:id`: valida `:id` UUID y `updateTaskInputSchema` (`400`), actualiza tarea del hogar y responde `200` con `taskResponseSchema`.
  - `DELETE /tasks/:id`: archiva (`status = "archived"`, soft-delete para preservar `task_logs`) y responde `200` con `taskResponseSchema`.
  - `POST /tasks/:id/complete`: valida `:id` UUID (`400`). Rechaza `409` si la tarea no está `active` o es `type === "compound"` (cierre colaborativo en FAM-06). Consulta afinidad/bono del compañero equipado (`companionId`), calcula puntos y XP con `calculateTaskPoints` y `pointsToXp` de `@family-quests/shared`, y en una transacción atómica inserta `task_logs` e incrementa `members.xp` y `members.coins` (la tarea `simple` permanece `active` en el pool diario). Responde `201` con `completeTaskResponseSchema`.
- **Inyección / Mocking (sin Docker ni red en tests/CI) y Optimistic UI:**
  - `createApp({ authVerifier, householdRepo, taskRepo })` acepta `TaskRepository` inyectable (`listByUserId`, `createForUser`, `updateForUser`, `archiveForUser`, `completeForUser`) con errores de dominio (`HouseholdMembershipRequiredError`, `TaskNotFoundError`, `TaskNotCompletableError`), implementación Drizzle (`createDrizzleTaskRepository(getDb)`) e implementación en memoria (`createInMemoryTaskRepository`) con helpers de seed para miembros y compañeros en tests.
  - `apps/web/src/api/tasks.ts` acepta `fetchImpl = fetch` inyectable y valida payloads/respuestas con Zod.
  - `apps/web/src/hooks/useTasks.ts` usa `@tanstack/react-query` (`QueryClientProvider` en `main.tsx`) con helpers puros de actualización optimista y rollback ante error (en `completeTask` estima puntos con `calculateTaskPoints`/`pointsToXp` para actualizar `xp`/`coins` al instante y reconcilia con el servidor; en crear/editar/archivar actualiza el caché `["tasks", householdId]` con rollback si falla).
  - **Fuera de alcance:** rotación automática, penalizaciones HP, tabla `task_items` (FAM-06), filtros/celebración de sprites del compañero (FAM-05/FAM-07).

## 4. Criterios de aceptación verificables
- [ ] Todas las rutas `/tasks` y `/tasks/*` responden `401` sin JWT válido y `403` si el usuario autenticado aún no pertenece a un hogar.
- [ ] Cualquier miembro del hogar puede crear (`POST /tasks`), listar (`GET /tasks`), editar (`PATCH /tasks/:id`) y archivar (`DELETE /tasks/:id`) tareas de su hogar.
- [ ] `POST /tasks/:id/complete` calcula puntos usando `calculateTaskPoints` y `pointsToXp` de `@family-quests/shared` (aplicando `+20%` si coincide la afinidad del compañero equipado), inserta el `TaskLog` y actualiza atómicamente `xp` y `coins` del miembro.
- [ ] Un usuario de otro hogar no puede listar, editar, archivar ni completar tareas ajenas (`404` en operaciones por ID; ausentes en `GET /tasks`).
- [ ] `apps/web` gestiona tareas con TanStack Query + actualización optimista (con rollback ante error) y ofrece 1-tap sin modales obligatorios respetando `docs/DESIGN_SYSTEM.md` (bordes sólidos sin `shadow-lg`/`shadow-xl`, `min-h-[44px]`, `tabular-nums`, `prefers-reduced-motion`).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build` pasan sin Docker ni red, sin `*.test.*` en `dist/`.

## 5. Tests requeridos (Vitest)
- **`packages/shared/src/task.test.ts`:**
  - Valida payloads válidos de `createTaskInputSchema` (incluyendo default `type: "simple"`), `updateTaskInputSchema`, `listTasksQuerySchema` y `completeTaskResponseSchema`.
  - Rechaza títulos vacíos, categorías/tipos/estados inválidos, `basePoints <= 0` o decimales, y `updateTaskInputSchema` vacío `{}`.
- **`apps/api/src/tasks.test.ts` y `apps/api/src/app.test.ts`:**
  - Preflight CORS permite `PATCH` y `DELETE` además de `GET` y `POST`.
  - `401` sin token o token inválido y `403` para usuario autenticado sin hogar en todos los endpoints `/tasks`.
  - Flujo CRUD completo dentro del mismo hogar (crear, listar con filtros `category`/`status`, editar, archivar verificando que deja de aparecer en `status=active`).
  - `POST /tasks/:id/complete`: sin compañero (`0%`), con compañero de afinidad coincidente (`+20%`), con afinidad distinta (`0%`), categoría `"Otros"` (`0%`); verifica `TaskLog` exacto y actualización acumulada de `member.xp` y `member.coins`.
  - `409` al intentar completar una tarea archivada o de tipo `compound`; `400` en UUID inválido o payload malformado.
  - Aislamiento entre hogares: usuario del Hogar B recibe lista vacía y `404` al intentar editar, archivar o completar una tarea del Hogar A.
- **`apps/web/src/api/tasks.test.ts` y `apps/web/src/hooks/useTasks.test.ts`:**
  - Cliente `tasks.ts` con `fetch` mockeado envía `Authorization: Bearer <token>`, métodos/query correctos, valida respuestas con Zod y propaga errores HTTP/JSON inválido.
  - Helpers optimistas sobre `QueryClient` actualizan inmediatamente lista de tareas y saldo (`xp`/`coins`) y revierten el snapshot exacto al fallar la mutación.
