# FAM-03: Motor de Cálculo de Puntos, Bonos de Compañero y Desempate Semanal

## 1. Objetivo
Implementar en `packages/shared` un motor determinista de gamificación en TypeScript puro (sin dependencias externas) que calcule puntos con bono de compañero, progreso y bono de cierre de misiones compuestas, ordenamiento de ranking semanal con desempate y progresión de XP/nivel.
Exponer contratos Zod coherentes en `packages/shared` y una suite completa de pruebas unitarias con Vitest que corra sin base de datos, Docker ni red, para reutilizarse en optimistic UI (`apps/web`) y persistencia (`apps/api`).

## 2. Archivos a crear/modificar
- `packages/shared/src/points-engine.ts`
- `packages/shared/src/points-engine.test.ts`
- `packages/shared/src/gamification.ts`
- `packages/shared/src/gamification.test.ts`
- `packages/shared/src/index.ts`

## 3. Contratos/Tipos
- **Motor puro (`packages/shared/src/points-engine.ts` — cero imports de terceros, TypeScript puro):**
  - Constantes: `TASK_CATEGORIES = ["Cocina", "Limpieza", "Compras", "Otros"] as const`, `COMPANION_AFFINITIES = ["Cocina", "Limpieza", "Compras"] as const`, `DEFAULT_COMPANION_BONUS_RATE = 0.2`, `DEFAULT_COMPOUND_CLOSURE_BONUS_RATE = 0.25`, `POINTS_TO_XP_RATIO = 1`, `XP_PER_LEVEL = 100`.
  - `calculateTaskPoints({ basePoints, taskCategory, companionAffinity, bonusRate = 0.2 })`: valida `basePoints` entero `>= 0` y `bonusRate` finito `>= 0` (`RangeError` si es inválido). Aplica bono solo si `companionAffinity != null && companionAffinity === taskCategory` (`"Otros"` nunca activa bono). Calcula `pointsEarned = Math.round(basePoints * (1 + appliedBonusRate))`, `bonusPoints = pointsEarned - basePoints` y `coinsEarned = pointsEarned`. Retorna `{ basePoints, appliedBonusRate, bonusApplied, bonusPoints, pointsEarned, coinsEarned }`.
  - `calculateCompoundMissionProgress({ basePoints, items, closureBonusRate = 0.25 })`: recibe `items: ReadonlyArray<{ completedBy: string | null }>` y valida `basePoints` entero `>= 0` y `closureBonusRate` finito `>= 0`. Calcula `totalItems`, `completedItems`, `percentage = totalItems === 0 ? 0 : Math.round((completedItems / totalItems) * 100)`, `isCompleted = totalItems > 0 && completedItems === totalItems`, `itemBasePoints = basePoints === 0 || totalItems === 0 ? 0 : Math.max(1, Math.round(basePoints / totalItems))` y `contributorIds` (IDs únicos con `completedBy !== null`, en orden de primera aparición). Si `isCompleted`, calcula `closureBonusTotal = Math.round(basePoints * closureBonusRate)`, `bonusPerContributor = Math.round(closureBonusTotal / contributorIds.length)` y `payouts: Array<{ memberId: string; bonusPoints: number }>`; si no está completa, `closureBonusTotal = 0`, `bonusPerContributor = 0` y `payouts = []`.
  - `rankWeeklyLeaderboard(entries)`: recibe `ReadonlyArray<{ memberId: string; totalPoints: number; lastLogAt: string | null }>` (valida `totalPoints` entero `>= 0` y `lastLogAt` parseable con `Date.parse` cuando no es `null`). No muta la entrada y devuelve `RankedLeaderboardEntry[]` (`rank` 1-indexado) ordenado por: 1) `totalPoints` descendente; 2) en empate exacto, `lastLogAt !== null` antes que `null`, ganando el timestamp más temprano (`Date.parse` ascendente); 3) empate terciario determinista por `memberId` ascendente (`localeCompare`).
  - `pointsToXp(points)` y `calculateMemberProgress(totalXp, xpPerLevel = 100)`: validan enteros (`>= 0` para puntos/XP, `> 0` para `xpPerLevel`). `pointsToXp` aplica razón `1:1`; `calculateMemberProgress` retorna `{ totalXp, level: Math.floor(totalXp / xpPerLevel) + 1, currentLevelXp: totalXp % xpPerLevel, xpForNextLevel: xpPerLevel, xpToNextLevel: xpPerLevel - (totalXp % xpPerLevel), progressPercentage: Math.floor(((totalXp % xpPerLevel) / xpPerLevel) * 100) }`.
- **Esquemas Zod (`packages/shared/src/gamification.ts`, re-exportados en `packages/shared/src/index.ts` junto con `points-engine.js`):**
  - `taskCategorySchema` (`z.enum(TASK_CATEGORIES)`), `companionAffinitySchema` (`z.enum(COMPANION_AFFINITIES)`).
  - `calculateTaskPointsInputSchema`, `taskPointsResultSchema`.
  - `compoundMissionItemInputSchema`, `compoundMissionProgressInputSchema`, `compoundMissionPayoutSchema`, `compoundMissionProgressResultSchema`.
  - `weeklyLeaderboardInputSchema`, `rankedLeaderboardEntrySchema`.
  - `memberProgressSchema`.
- **Drizzle / Base de datos / Servicios externos:** Sin cambios en Drizzle, sin consultas a DB, sin endpoints ni UI (fuera de alcance). El motor y los tests corren 100% en memoria sin Docker ni red.

## 4. Criterios de aceptación verificables
- [ ] `packages/shared/src/points-engine.ts` no importa ninguna dependencia externa (ni siquiera `zod`, TypeScript puro).
- [ ] `calculateTaskPoints` cumple `Math.round(basePoints * (1 + bono))` con `+20%` solo cuando categoría y afinidad coinciden (`0` sin compañero, con afinidad distinta o categoría `"Otros"`).
- [ ] `calculateCompoundMissionProgress` calcula puntos por ítem, porcentaje de avance, estado `isCompleted` y reparte el bono de cierre únicamente al alcanzar 100% entre contribuidores únicos (sin duplicar si un miembro marcó varios ítems).
- [ ] `rankWeeklyLeaderboard` ordena por `totalPoints` descendente, desempata por `lastLogAt` más temprano y nunca muta el array recibido.
- [ ] `pointsToXp` y `calculateMemberProgress` convierten puntos a XP y nivel de forma determinista conservando la progresión entre semanas.
- [ ] `packages/shared/src/index.ts` exporta funciones, tipos y esquemas Zod; `packages/shared/dist/` excluye cualquier archivo `*.test.*`.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build` pasan en verde sin Docker ni conexión externa.

## 5. Tests requeridos (Vitest)
- **`packages/shared/src/points-engine.test.ts`:**
  - `calculateTaskPoints`: afinidad coincidente (`+20%`), afinidad distinta (`0%`), sin compañero (`null`/`undefined`), categoría `"Otros"`, `basePoints = 0`, redondeos (`12 -> 14`, `13 -> 16`, `15 -> 18`) y `RangeError` en valores negativos o no enteros.
  - `calculateCompoundMissionProgress`: lista vacía (`0%`, `isCompleted: false`, `payouts: []`), avance parcial (sin bono de cierre), 100% con 1 contribuidor, 100% con múltiples contribuidores (un miembro con varios ítems no duplica bono), recálculo al añadir un ítem pendiente y `RangeError` en entradas inválidas.
  - `rankWeeklyLeaderboard`: orden descendente por puntos, empate exacto resuelto por `lastLogAt` más temprano, empate entre `lastLogAt` definido vs `null`, empate total resuelto por `memberId`, lista vacía, inmutabilidad del array de entrada y `RangeError` en fecha inválida o puntaje negativo.
  - `pointsToXp` y `calculateMemberProgress`: `0 XP` (nivel 1, `0%`, `100` para subir), frontera exacta (`99 XP` nivel 1 vs `100 XP` nivel 2, `250 XP` nivel 3 con `50%`) y `RangeError` en entradas negativas o `xpPerLevel <= 0`.
- **`packages/shared/src/gamification.test.ts`:**
  - Valida payloads correctos de categorías, entradas/salidas del motor, misiones compuestas, ranking semanal y progreso de nivel.
  - Rechaza categorías o afinidades inválidas (`"Otros"` en `companionAffinitySchema`), puntos negativos/decimales y fechas ISO inválidas en `lastLogAt`.
