# FAM-06: Misiones Compuestas (Hacer Mercado) con Checklist de Ítems

## 1. Objetivo
Implementar misiones compuestas colaborativas con la tabla Drizzle `task_items`, contratos Zod en `packages/shared` y endpoints para crear misiones con ítems iniciales, añadir ítems y marcar/desmarcar ítems individuales reutilizando `calculateCompoundMissionProgress` y `calculateTaskPoints` (puntos parciales por ítem y cierre automático con bono al llegar al 100%).
Integrar en `apps/web` un checklist desplegable táctil (creación de misión con ítems iniciales, tachado rápido en 1-tap, alta de nuevos ítems con recálculo inmediato de progreso y micro-feedback no bloqueante) con tests en memoria vía Vitest sin Docker ni red.

## 2. Archivos a crear/modificar
- `packages/shared/src/task.ts`
- `packages/shared/src/task.test.ts`
- `packages/shared/src/index.ts`
- `apps/api/src/db/schema.ts`
- `apps/api/src/repositories/task.ts`
- `apps/api/src/routes/tasks.ts`
- `apps/api/src/tasks.test.ts`
- `apps/web/src/api/tasks.ts`
- `apps/web/src/api/tasks.test.ts`
- `apps/web/src/hooks/useTasks.ts`
- `apps/web/src/hooks/useTasks.test.ts`
- `apps/web/src/lib/task-view.ts`
- `apps/web/src/lib/task-view.test.ts`
- `apps/web/src/components/CompoundMissionChecklist.tsx`
- `apps/web/src/components/CompoundMissionChecklist.test.tsx`
- `apps/web/src/components/TaskPoolSection.tsx`
- `apps/web/src/components/TaskPoolSection.test.tsx`
- `apps/web/src/components/HouseholdView.tsx`

## 3. Contratos/Tipos, Drizzle e Inyección de Dependencias
- **`packages/shared/src/task.ts`** (re-exportado en `packages/shared/src/index.ts`):
  - `taskItemSchema`: `z.object({ id: z.string().uuid(), taskId: z.string().uuid(), label: z.string().min(1).max(120), completedBy: z.string().uuid().nullable(), completedAt: z.string().datetime().nullable(), createdAt: z.string().datetime() })`.
  - `createTaskItemInputSchema`: `z.object({ label: z.string().trim().min(1).max(120) })`.
  - `toggleTaskItemInputSchema`: `z.object({ completed: z.boolean() })`.
  - Extender `taskSchema` con `items: z.array(taskItemSchema).optional()` (retrocompatible; las tareas `compound` devueltas por API incluyen `items` ordenados por `createdAt` ascendente).
  - Extender `createTaskInputSchema` con `items: z.array(createTaskItemInputSchema).max(50).optional()`, rechazando `items` no vacíos cuando `type === "simple"` vía `.superRefine` (mantiene `items` opcional en `compound` por retrocompatibilidad).
  - Respuestas: `addTaskItemResponseSchema` (`{ task: taskSchema, item: taskItemSchema, progress: compoundMissionProgressResultSchema }`) y `toggleTaskItemResponseSchema` (`{ task: taskSchema, item: taskItemSchema, progress: compoundMissionProgressResultSchema, points: taskPointsResultSchema.nullable(), member: memberSchema }`).
  - Tipos inferidos: `TaskItem`, `CreateTaskItemInput`, `ToggleTaskItemInput`, `AddTaskItemResponse`, `ToggleTaskItemResponse`.
- **Drizzle ORM (`apps/api/src/db/schema.ts`):**
  - Nueva tabla `task_items`: `id` (uuid PK defaultRandom), `task_id` (uuid FK → `tasks.id` `onDelete: "cascade"` notNull), `label` (text notNull), `completed_by` (uuid FK → `members.id` `onDelete: "set null"` nullable), `completed_at` (timestamp withTimezone nullable), `rewarded_at` (timestamp withTimezone nullable, guardia interna antifarming que evita acreditar puntos duplicados al desmarcar/remarcar un ítem sin generar saldos negativos), `created_at` (timestamp withTimezone defaultNow notNull). Índice `task_items_task_id_idx` en `(task_id)`.
- **Endpoints y Repositorio (`apps/api`):**
  - Todas las rutas cuelgan de `/tasks` (ya protegidas por `authMiddleware` y CORS con `PATCH`). Validación estricta de UUIDs (`400`), membresía de hogar (`403`) y aislamiento por `household_id` (`404` sin filtrar existencia).
  - `GET /tasks`: hidrata `items` de todas las tareas `compound` en una sola consulta `inArray(taskItems.taskId, compoundIds)` ordenada por `(createdAt, id)` ascendente (cero N+1).
  - `POST /tasks`: cuando `type === "compound"`, inserta `tasks` y sus `items` iniciales (si vienen) en una transacción atómica y devuelve `task` con `items`.
  - `POST /tasks/:id/items`: valida `createTaskItemInputSchema` (`400`). Dentro de una transacción con bloqueo `FOR UPDATE` sobre `tasks`, verifica `type === "compound"` y `status === "active"` (`409` en otro caso), inserta el ítem, recalcula `progress` con `calculateCompoundMissionProgress` y responde `201` con `addTaskItemResponseSchema`.
  - `PATCH /tasks/:id/items/:itemId`: valida `:id`, `:itemId` y `toggleTaskItemInputSchema` (`400`). Dentro de una transacción con bloqueo `FOR UPDATE` sobre `tasks`:
    - Rechaza `409` si la tarea no es `compound` o `status !== "active"`; `404` si la tarea o el ítem no pertenecen al hogar/tarea (`TaskItemNotFoundError`).
    - Si `completed === (item.completedBy !== null)` (idempotente), retorna `200` sin mutar ni otorgar puntos (`points: null`).
    - Si `completed === false`, limpia `completed_by` y `completed_at` manteniendo `rewarded_at` intacto (`points: null`).
    - Si `completed === true`, asigna `completed_by = member.id` y `completed_at = now`. Calcula `progress = calculateCompoundMissionProgress({ basePoints: task.basePoints, items })`. Si `rewarded_at === null`, calcula puntos parciales con `calculateTaskPoints({ basePoints: progress.itemBasePoints, taskCategory: task.category, companionAffinity, bonusRate })`, registra `task_logs`, incrementa `xp`/`coins` del miembro y fija `rewarded_at = now`.
    - Si `progress.isCompleted` (100%): cambia `tasks.status = "completed"`, y por cada `{ memberId, bonusPoints }` en `progress.payouts` con `bonusPoints > 0`, inserta `task_logs` e incrementa atómicamente `members.xp` (`pointsToXp`) y `members.coins` de cada contribuidor único. Responde `200` con `toggleTaskItemResponseSchema`.
- **Inyección / Mocking (sin Docker ni red) y UI (`apps/web`):**
  - `TaskRepository` añade `addItemForUser` y `toggleItemForUser` (más `TaskItemNotFoundError`). `createInMemoryTaskRepository` replica la lógica exacta en memoria y expone `getMemberById(memberId)` y `listTaskLogs(taskId?)` para verificar bonos de cierre en todos los contribuidores sin DB.
  - `apps/web/src/api/tasks.ts`: añade `addTaskItem` y `toggleTaskItem` con `fetchImpl = fetch` inyectable y parseo Zod.
  - `apps/web/src/hooks/useTasks.ts`: añade helpers optimistas (`applyOptimisticAddTaskItem`, `applyOptimisticToggleTaskItem`, `reconcileTask`) y mutaciones `addTaskItemMutation`/`toggleTaskItemMutation` con rollback ante error; cuando cierra al 100%, retira la misión de la lista activa y actualiza saldos de los contribuidores vía `onBalanceChange`.
  - `apps/web/src/lib/task-view.ts`: añade `buildCompoundItemFeedback` reutilizando `CompletionFeedbackToast` (muestra puntos parciales, reacción de compañero y/o bono de cierre).
  - `CompoundMissionChecklist.tsx` + `TaskPoolSection.tsx` + `HouseholdView.tsx` (pasa `members={detail.members}`): el formulario `+ Nueva tarea` permite elegir `simple` o `compound` con lista inicial de ítems; cada misión compuesta muestra barra de progreso (`role="progressbar"`, `tabular-nums`) y checklist desplegable (`aria-expanded`, ítems táctiles `min-h-[44px]` con `aria-pressed` y nombre de quien lo tachó, alta rápida de ítems). Cumple `docs/DESIGN_SYSTEM.md`: sin `shadow-lg`/`shadow-xl`, sin tarjetas anidadas, múltiplos de 4px, WCAG AA y `motion-reduce:*`.
  - **Fuera de alcance:** escaneo de facturas, precios por producto o división de gastos.

## 4. Criterios de aceptación verificables
- [ ] Varios miembros del mismo hogar pueden tachar ítems distintos de una misma misión compuesta, acreditando puntos parciales (`itemBasePoints` + afinidad del compañero) al miembro que los marca y registrando cada `TaskLog`.
- [ ] Desmarcar y volver a marcar un mismo ítem en una misión abierta actualiza `completedBy`/`completedAt` y el progreso, pero no duplica puntos ni deja saldos negativos.
- [ ] Al marcar el último ítem pendiente (100%), la misión pasa atómicamente a `status = "completed"`, reparte el bono de cierre entre todos los contribuidores únicos (`xp`, `coins` y `task_logs`) y rechaza (`409`) nuevas modificaciones o altas de ítems.
- [ ] Al añadir un ítem a una misión abierta (`POST /tasks/:id/items`), el progreso (`totalItems`, `percentage`, `itemBasePoints`) se recalcula correctamente tanto en API como en UI.
- [ ] Todos los endpoints de ítems exigen JWT válido (`401`), membresía (`403`) y aislamiento estricto por `household_id` (`404` a usuarios de otro hogar).
- [ ] La UI permite crear misiones compuestas con ítems iniciales, desplegar el checklist, tachar/desmarcar ítems en 1-tap y añadir ítems respetando `docs/DESIGN_SYSTEM.md` (WCAG AA, `>= 44x44px`, `tabular-nums`, sin `shadow-lg`/`shadow-xl`, `prefers-reduced-motion`).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build` pasan sin Docker ni red y sin `*.test.*` en `dist/`.

## 5. Tests requeridos (Vitest)
- **`packages/shared/src/task.test.ts`:**
  - Valida `taskItemSchema`, `createTaskItemInputSchema`, `toggleTaskItemInputSchema`, `createTaskInputSchema` (con `type: "compound"` e `items` iniciales y sin `items`), `addTaskItemResponseSchema` y `toggleTaskItemResponseSchema`.
  - Rechaza `items` no vacíos cuando `type === "simple"`, etiquetas vacías o >120 chars, más de 50 ítems iniciales y `completed` no booleano.
- **`apps/api/src/tasks.test.ts`:**
  - `401`, `403`, `400` (UUIDs/payloads inválidos) y aislamiento entre hogares (`404` desde Hogar B) en `POST /tasks/:id/items` y `PATCH /tasks/:id/items/:itemId`.
  - Crear misión `compound` con ítems iniciales (`POST /tasks`) y verificar que `GET /tasks` devuelve los ítems ordenados.
  - Flujo colaborativo multi-miembro: Miembro A1 y Miembro A2 (con afinidad `Compras` +20%) tachan ítems distintos; al añadir un ítem pendiente a la misión abierta se recalcula `percentage` e `itemBasePoints`; al marcar el último ítem, la misión pasa a `completed` y ambos contribuidores reciben el bono de cierre exacto en `xp`, `coins` y `task_logs`.
  - Antifarming: desmarcar y volver a marcar un ítem ya recompensado no otorga puntos adicionales; intentar añadir o marcar ítems en tarea `simple`, `completed` o `archived` responde `409`.
- **`apps/web/src/api/tasks.test.ts`, `apps/web/src/hooks/useTasks.test.ts` y `apps/web/src/lib/task-view.test.ts`:**
  - Cliente HTTP mockeado valida contratos Zod para `createTask` (`compound` + `items`), `addTaskItem` y `toggleTaskItem`.
  - Helpers optimistas actualizan ítems/progreso/saldo y revierten el snapshot exacto al fallar la petición; `buildCompoundItemFeedback` formatea feedback parcial, bono de compañero y bono de cierre.
- **`apps/web/src/components/CompoundMissionChecklist.test.tsx` y `apps/web/src/components/TaskPoolSection.test.tsx` (`happy-dom` + `fetchImpl` mockeado):**
  - Crear una misión compuesta con ítems iniciales desde `+ Nueva tarea`.
  - Expandir checklist, tachar/desmarcar un ítem, añadir un ítem recalculando la barra de progreso y completar el último ítem verificando el cierre (desaparece de activas) y el toast con bono de cierre.
  - Verifica accesibilidad y diseño: `aria-expanded`, `aria-pressed`, `role="progressbar"`, sin botones anidados y sin `shadow-lg`/`shadow-xl`.
