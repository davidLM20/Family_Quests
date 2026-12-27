# FAM-05: Vista Principal de Tareas del Día con Micro-Feedback del Compañero

## 1. Objetivo
Reorganizar la pantalla principal de `apps/web` para priorizar la lista activa de tareas del hogar filtrable por categoría con completado real en **1-tap** (sin modales obligatorios) y micro-feedback no bloqueante (`+X pts` y reacción corta del compañero equipado cuando aplica el bono `+20%`).
Exponer el resumen del compañero equipado en el contrato compartido de miembro (`packages/shared` + `apps/api`) para que el cálculo optimista y la reacción del compañero coincidan exactamente con el backend, cumpliendo WCAG AA, `prefers-reduced-motion`, diseño limpio sin scroll horizontal y tests sin Docker ni red.

## 2. Archivos a crear/modificar
- `pnpm-lock.yaml`
- `packages/shared/src/household.ts`
- `packages/shared/src/household.test.ts`
- `packages/shared/src/index.ts`
- `apps/api/src/repositories/household.ts`
- `apps/api/src/repositories/task.ts`
- `apps/api/src/households.test.ts`
- `apps/api/src/tasks.test.ts`
- `apps/web/package.json`
- `apps/web/src/index.css`
- `apps/web/src/App.tsx`
- `apps/web/src/hooks/useTasks.ts`
- `apps/web/src/hooks/useTasks.test.ts`
- `apps/web/src/lib/task-view.ts`
- `apps/web/src/lib/task-view.test.ts`
- `apps/web/src/components/CategoryFilterBar.tsx`
- `apps/web/src/components/CompletionFeedbackToast.tsx`
- `apps/web/src/components/TaskPoolSection.tsx`
- `apps/web/src/components/TaskPoolSection.test.tsx`
- `apps/web/src/components/HouseholdView.tsx`
- `apps/web/src/components/HouseholdView.test.tsx`

## 3. Contratos/Tipos, Drizzle e Inyección de Dependencias
- **`packages/shared/src/household.ts`** (re-exportado en `packages/shared/src/index.ts`):
  - `companionSummarySchema`: `z.object({ id: z.string().uuid(), slug: z.string().min(1).max(60), name: z.string().min(1).max(80), affinityCategory: companionAffinitySchema, bonusRate: z.number().finite().nonnegative() })` y tipo inferido `CompanionSummary`.
  - Extender `memberSchema` con `companion: companionSummarySchema.nullable().optional()` (retrocompatible con payloads sin el campo y validado con Zod cuando está presente).
- **Drizzle ORM y repositorios (`apps/api`):**
  - **Sin cambios de esquema Drizzle:** las tablas `companions` y `members.companion_id` ya existen en `apps/api/src/db/schema.ts`.
  - `apps/api/src/repositories/household.ts`: en `createDrizzleHouseholdRepository`, `getByUserId` y `joinByInviteCode` hacen `leftJoin(companions, eq(members.companionId, companions.id))` para poblar `member.companion` (`CompanionSummary | null`); `createWithMember` devuelve `companion: null`. En `createInMemoryHouseholdRepository`, exponer `seedCompanion(companion)` y `assignCompanion(userId, companionId)` para tests sin DB.
  - `apps/api/src/repositories/task.ts`: `completeForUser` (Drizzle e InMemory) incluye `companion` resuelto (`CompanionSummary | null`) dentro de `CompleteTaskResponse.member` reutilizando la consulta existente de `companions`.
- **UI, helpers puros e inyección/mocking en `apps/web` (sin Docker ni red):**
  - **`apps/web/src/lib/task-view.ts`:** `TASK_CATEGORY_FILTERS = ["Todas", ...TASK_CATEGORIES] as const` (`TaskCategoryFilter`), `filterTasksByCategory`, `countTasksByCategory`, `getTaskExpectedPoints(task, companion)` (delega a `calculateTaskPoints` de `@family-quests/shared`, cero matemática duplicada) y `buildCompletionFeedback({ task, points, companion })` (genera `pointsEarned`, `bonusApplied`, `bonusLabel`, `companionReaction` corta si `bonusApplied` y `ariaAnnouncement` para `aria-live="polite"`).
  - **`apps/web/src/hooks/useTasks.ts`:** aceptar `equippedCompanion?: CompanionSummary | null` (pasando `companionAffinity` y `bonusRate` a `applyOptimisticCompleteTask`) y `fetchImpl?: typeof fetch` (default `fetch`) inyectado a `api/tasks.ts` para testear componentes sin red ni parches globales.
  - **`CategoryFilterBar.tsx`:** barra `role="group"` con pills táctiles (`Todas`, `Cocina`, `Limpieza`, `Compras`, `Otros`), `aria-pressed`, contadores `tabular-nums`, `flex-wrap`, `min-h-[44px]`, contraste WCAG AA y cero desbordamiento horizontal.
  - **`CompletionFeedbackToast.tsx`:** micro-feedback no bloqueante (`role="status"`, `aria-live="polite"`) con `+X pts`, título de la tarea y reacción breve del compañero equipado cuando aplica el bono (`+20% · <nombre>` o fallback `Bono +20%`), descartable en 1-tap y con cierre automático (~2.5s).
  - **`TaskPoolSection.tsx` y `HouseholdView.tsx`:** la lista activa "Tareas de hoy" encabeza la vista; el encabezado del hogar se compacta (nombre, nivel/XP/monedas con `calculateMemberProgress` y `tabular-nums`, pill informativo de compañero equipado si existe, botón compacto de copiar invitación y salir) y el formulario de nueva tarea inicia colapsado tras un botón `+ Nueva tarea`. En cada tarea `simple`, tocar la fila principal (`<button type="button">` táctil sin botones anidados) completa inmediatamente en **1-tap** (optimistic UI + reconciliación/rollback); `Editar` y `Archivar` quedan como acciones secundarias separadas (`min-h-[44px]`). Sin `shadow-lg`/`shadow-xl`, sin tarjetas anidadas, espaciado múltiplo de 4px, `overflow-x-clip` en `App.tsx` y animaciones desactivadas bajo `@media (prefers-reduced-motion: reduce)` en `index.css` y `motion-reduce:*`.
  - **Testing en `apps/web`:** agregar `@testing-library/react` y `happy-dom` como `devDependencies` en `apps/web/package.json` usando directiva `// @vitest-environment happy-dom` en pruebas de componentes con `fetchImpl` mockeado y `QueryClient` en memoria.
  - **Fuera de alcance:** tienda de recompensas, catálogo/seed/spritesheets/cambio semanal de compañeros (FAM-07) y checklist de misiones compuestas (FAM-06).

## 4. Criterios de aceptación verificables
- [ ] Completar una tarea `simple` requiere exactamente 1 clic/toque sobre la tarea, sin abrir modales obligatorios y con actualización optimista inmediata (y rollback ante error).
- [ ] La lista activa de tareas del hogar se filtra instantáneamente por categoría (`Todas`, `Cocina`, `Limpieza`, `Compras`, `Otros`) con contadores `tabular-nums` y estado vacío claro por filtro.
- [ ] Al completar una tarea aparece micro-feedback no bloqueante (`role="status"` / `aria-live="polite"`) indicando `+X pts` exactos y, cuando coincide la afinidad del compañero equipado, el bono `+20%` y la reacción breve del compañero.
- [ ] `GET /households/me` y `POST /tasks/:id/complete` devuelven `member.companion` validado por `companionSummarySchema` (`null` si no hay compañero equipado).
- [ ] La interfaz cumple `docs/DESIGN_SYSTEM.md`: contraste WCAG AA, objetivos táctiles `>= 44x44px`, soporte `prefers-reduced-motion`, cero `shadow-lg`/`shadow-xl`, cero contenedores redundantes y cero scroll horizontal en móvil y escritorio.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build` pasan en verde sin Docker ni red, sin `*.test.*` en `dist/`.

## 5. Tests requeridos (Vitest)
- **`packages/shared/src/household.test.ts`:**
  - Valida `companionSummarySchema` y `memberSchema` con `companion` equipado, `companion: null` y omitido (retrocompatibilidad); rechaza afinidades inválidas (`"Otros"`), `bonusRate < 0` o UUIDs malformados.
- **`apps/api/src/households.test.ts` y `apps/api/src/tasks.test.ts`:**
  - `GET /households/me` incluye `member.companion` poblado cuando el miembro tiene compañero asignado y `null` cuando no tiene.
  - `POST /tasks/:id/complete` incluye `member.companion` en `CompleteTaskResponse` tanto cuando aplica el bono `+20%` como cuando no aplica.
- **`apps/web/src/lib/task-view.test.ts` y `apps/web/src/hooks/useTasks.test.ts`:**
  - Filtrado y conteo por categoría (`Todas` y cada `TaskCategory`), cálculo de puntos esperados con/sin afinidad de compañero y generación de micro-feedback (con bono + nombre de compañero, con bono sin metadatos y sin bono).
  - `applyOptimisticCompleteTask` usa `bonusRate` y `affinityCategory` del compañero equipado para estimar puntos exactos y revierte ante error.
- **`apps/web/src/components/TaskPoolSection.test.tsx` y `apps/web/src/components/HouseholdView.test.tsx` (`happy-dom` + `fetchImpl` mockeado):**
  - 1 solo clic en una tarea dispara `POST /tasks/:id/complete` sin abrir modales, actualiza el saldo optimistamente y muestra el toast con `+X pts` y la reacción del compañero cuando aplica bono (y sin bono cuando no coincide afinidad).
  - Si `POST /tasks/:id/complete` falla, revierte el saldo y limpia el feedback optimista mostrando alerta accesible.
  - Filtrar por categoría muestra solo tareas coincidentes y muestra estado vacío con botón para volver a `Todas`.
  - Verifica accesibilidad y reglas visuales básicas: `aria-pressed`, `role="status"` / `aria-live="polite"`, ausencia de botones anidados y ausencia de `shadow-lg`/`shadow-xl`.
