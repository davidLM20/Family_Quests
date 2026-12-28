# FAM-07: Catálogo de 3 Compañeros Base y Pantalla de Equipamiento

## 1. Objetivo
Implementar el catálogo y semilla idempotente de los 3 compañeros base (`emberwolf`, `mossowl`, `irondrake`, +20% en `Cocina`, `Limpieza` y `Compras`), sus contratos Zod y tipos de sprites en `packages/shared`, y los endpoints autenticados `GET /companions` y `PATCH /companions/equip` con restricción de 1 cambio por semana calendario (lunes–domingo UTC).
Crear el componente ligero `CompanionSprite` animado únicamente con CSS (`steps(4)`, `background-position`, `image-rendering: pixelated` forzado para pixel art chunky y respeto a `prefers-reduced-motion`) y la vista secundaria de equipamiento en `apps/web`, verificable con Vitest sin Docker ni red.

## 2. Archivos a crear/modificar
- `packages/shared/src/companion.ts`
- `packages/shared/src/companion.test.ts`
- `packages/shared/src/index.ts`
- `apps/api/package.json`
- `apps/api/src/db/seed-companions.ts`
- `apps/api/src/repositories/companion.ts`
- `apps/api/src/routes/companions.ts`
- `apps/api/src/app.ts`
- `apps/api/src/companions.test.ts`
- `apps/web/src/index.css`
- `apps/web/src/api/companions.ts`
- `apps/web/src/api/companions.test.ts`
- `apps/web/src/hooks/useCompanions.ts`
- `apps/web/src/components/CompanionSprite.tsx`
- `apps/web/src/components/CompanionSprite.test.tsx`
- `apps/web/src/components/CompanionsSection.tsx`
- `apps/web/src/components/CompanionsSection.test.tsx`
- `apps/web/src/components/TaskPoolSection.tsx`
- `apps/web/src/components/HouseholdView.tsx`
- `apps/web/src/components/HouseholdView.test.tsx`
- `apps/web/src/App.tsx`

## 3. Contratos/Tipos, Drizzle e Inyección de Dependencias
- **`packages/shared/src/companion.ts`** (re-exportado en `packages/shared/src/index.ts`; reutiliza `companionSummarySchema` y `memberSchema` de `./household.js` y `DEFAULT_COMPANION_BONUS_RATE` de `./points-engine.js`, cero tipos duplicados):
  - `COMPANION_SLUGS = ["emberwolf", "mossowl", "irondrake"] as const`, `companionSlugSchema = z.enum(COMPANION_SLUGS)`.
  - `BASE_COMPANIONS` (catálogo canónico alineado con `apps/web/public/sprites/sprites.json`):
    - `{ slug: "emberwolf", name: "Lobo de brasas", affinityCategory: "Cocina", bonusRate: 0.2 }`
    - `{ slug: "mossowl", name: "Búho de musgo", affinityCategory: "Limpieza", bonusRate: 0.2 }`
    - `{ slug: "irondrake", name: "Dragón de hierro", affinityCategory: "Compras", bonusRate: 0.2 }`
  - Sprites: `SPRITE_ANIMATION_STATES = ["idle", "celebrate"] as const`, `spriteAnimationStateSchema`, `spriteDefinitionSchema` (`{ id, name, src, frameWidth, frameHeight, frames, fps }` con enteros positivos y `fps` finito > 0) y `spriteManifestSchema` (`{ sprites: z.array(spriteDefinitionSchema).min(1) }`).
  - API: `companionListResponseSchema` (`{ companions: z.array(companionSummarySchema) }`), `equipCompanionInputSchema` (`{ companionId: z.string().uuid() }`) y `equipCompanionResponseSchema` (`{ member: memberSchema, companion: companionSummarySchema, nextChangeAllowedAt: z.string().datetime() }`).
  - Regla semanal pura (lunes `00:00:00.000Z` a domingo `23:59:59.999Z` UTC, compartida por backend y UI): `getWeekStartUtc(date)`, `getNextCompanionChangeAt(changedAt)` y `canChangeCompanion({ currentCompanionId, targetCompanionId, companionChangedAt, now })` → `{ allowed, isSameCompanion, nextChangeAllowedAt }`. Equipar el mismo compañero es idempotente (`allowed: true, isSameCompanion: true`, sin alterar `companionChangedAt`); equipar sin historial previo (`companionChangedAt === null`) está permitido y fija `companionChangedAt = now`; cambiar a otro compañero en la misma semana UTC se bloquea (`allowed: false`, `nextChangeAllowedAt` = próximo lunes `00:00:00.000Z`) y vuelve a permitirse desde ese lunes.
- **Drizzle ORM y Seed (`apps/api`):**
  - **Sin cambios de esquema Drizzle:** `companions` y `members.companion_id` / `members.companion_changed_at` ya existen en `apps/api/src/db/schema.ts`.
  - `apps/api/src/db/seed-companions.ts`: exporta `seedBaseCompanions(db)` con upsert idempotente (`onConflictDoUpdate` sobre `companions.slug`) a partir de `BASE_COMPANIONS`, y punto de entrada CLI (`"db:seed": "tsx src/db/seed-companions.ts"` en `apps/api/package.json`) protegido para no ejecutarse al importar el módulo.
- **Endpoints, Repositorio e Inyección (`apps/api`, sin Docker ni red):**
  - Montar `authMiddleware` en `/companions` y `/companions/*` en `apps/api/src/app.ts` (`PATCH` ya está habilitado en CORS) e inyectar `companionRepo?: CompanionRepository` en `CreateAppOptions`.
  - `GET /companions`: exige JWT válido (`401`) y responde `200` con `companionListResponseSchema` ordenado por `slug` ascendente.
  - `PATCH /companions/equip`: valida JSON y `equipCompanionInputSchema` (`400`), exige JWT (`401`) y membresía (`403` reutilizando `HouseholdMembershipRequiredError` de `./task.js`). En `createDrizzleCompanionRepository(getDb, now = () => new Date())`, bloquea la fila `members` del `userId` con `FOR UPDATE` dentro de una transacción para prevenir condiciones de carrera: responde `404` (`CompanionNotFoundError`) si no existe `companionId`, `409` (`CompanionChangeCooldownError` con `{ error, nextChangeAllowedAt }`) si `canChangeCompanion` rechaza el cambio en la misma semana, o `200` con `equipCompanionResponseSchema` actualizando `companion_id` y `companion_changed_at` (no-op si es el mismo compañero).
  - `createInMemoryCompanionRepository({ now?, companions?, onMemberUpdated? })`: precarga los 3 `BASE_COMPANIONS` con UUIDs deterministas, reloj inyectable `now` para probar cambios de semana sin esperas reales, `seedMember(member)` y callback opcional `onMemberUpdated` para verificar integración directa con `createInMemoryTaskRepository`.
- **Sprites, `CompanionSprite` y Vista Secundaria (`apps/web`):**
  - Los 3 PNG `512x128px` y `apps/web/public/sprites/sprites.json` ya existen en `main` y se consumen tal cual (sin modificarlos).
  - `apps/web/src/api/companions.ts` y `apps/web/src/hooks/useCompanions.ts`: `getSpriteManifest`, `listCompanions` y `equipCompanion` con `fetchImpl = fetch` inyectable y validación Zod (`EquipCompanionError` conserva `nextChangeAllowedAt` en `409`). `GET /companions` se consulta solo al montar `CompanionsSection` (vista secundaria) para no agregar tráfico a la vista principal de tareas.
  - `apps/web/src/components/CompanionSprite.tsx` + `apps/web/src/index.css`: anima la tira horizontal solo con CSS (`steps(var(--sprite-frames), end)` y `background-position` con `--sprite-size`, `--sprite-frames`, `--sprite-fps` para alineación exacta por frame al escalar). **Forzar `image-rendering: pixelated`** tanto en `.companion-sprite` (CSS) como en estilo inline (`imageRendering: "pixelated"`) para conservar nítido el pixel art chunky. Soporta `state="idle"` (bucle infinito) y `state="celebrate"` (reproducción única ~1s); bajo `@media (prefers-reduced-motion: reduce)` aplica `animation: none` y `background-position: 0 0` mostrando estáticamente el frame 0.
  - `CompanionsSection.tsx`, `HouseholdView.tsx`, `TaskPoolSection.tsx` y `App.tsx`: la vista principal sigue siendo `Tareas` por defecto; un conmutador táctil (`Tareas` / `Compañeros`, `min-h-[44px]`) abre la vista secundaria con los 3 compañeros (`CompanionSprite` en `idle`, afinidad con `CATEGORY_BADGE_CLASSES`, `+20% pts`, aviso de disponibilidad semanal y botón `Equipar` / `Equipado` / bloqueado). Al equipar, `onMemberChange` actualiza `currentMember` en `App.tsx` para aplicar el bono `+20%` inmediatamente en `TaskPoolSection`. En el encabezado de `HouseholdView`, el compañero equipado se muestra con `CompanionSprite` (`idle`) y ejecuta `celebrate` (~1s) mediante `onTaskCelebration` al completar una tarea o misión. Cumple `docs/DESIGN_SYSTEM.md` (sin `shadow-lg`/`shadow-xl`, sin tarjetas anidadas, múltiplos de 4px, WCAG AA, `tabular-nums`, sin scroll horizontal).
  - **Fuera de alcance:** evoluciones, captura, crianza, fatiga, habilidades activas o tienda de cosméticos.

## 4. Criterios de aceptación verificables
- [ ] Existen exactamente 3 compañeros base (`emberwolf` → `Cocina`, `mossowl` → `Limpieza`, `irondrake` → `Compras`, `+20%`), sembrables de forma idempotente en DB (`db:seed`) y consistentes con `apps/web/public/sprites/sprites.json`.
- [ ] `GET /companions` y `PATCH /companions/equip` exigen JWT válido (`401`); `PATCH /companions/equip` exige membresía (`403`), valida UUID (`400`), responde `404` si el compañero no existe e impide cambiar de compañero más de una vez en la misma semana calendario UTC (`409` con `nextChangeAllowedAt`), permitiendo el cambio a partir del lunes siguiente.
- [ ] `CompanionSprite` anima `idle` y `celebrate` solo con CSS (`steps(4)` y `background-position`), fuerza `image-rendering: pixelated` para pixel art chunky nítido y muestra estáticamente el frame 0 bajo `prefers-reduced-motion: reduce`.
- [ ] El usuario puede abrir la vista secundaria `Compañeros`, equipar uno de los 3 compañeros, ver su animación `idle`, volver a `Tareas` y completar una tarea de la categoría afín recibiendo inmediatamente el bono `+20%` y la animación `celebrate`.
- [ ] La UI cumple `docs/DESIGN_SYSTEM.md` (contraste WCAG AA, `>= 44x44px`, múltiplos de 4px, `tabular-nums`, sin `shadow-lg`/`shadow-xl`, sin tarjetas anidadas, sin scroll horizontal).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build` pasan sin Docker ni red y sin `*.test.*` en `dist/`.

## 5. Tests requeridos (Vitest)
- **`packages/shared/src/companion.test.ts`:**
  - Valida `BASE_COMPANIONS` (3 slugs únicos, 3 afinidades distintas, `bonusRate = 0.2`), `spriteManifestSchema`, `companionListResponseSchema`, `equipCompanionInputSchema` y `equipCompanionResponseSchema`; rechaza slugs/UUIDs/fps/dimensiones inválidos.
  - Verifica `canChangeCompanion` y `getNextCompanionChangeAt`: primer equipamiento permitido, re-equipar mismo compañero idempotente, bloqueo dentro de la misma semana (incluyendo domingo `23:59:59Z`) y habilitación exacta el lunes `00:00:00Z` siguiente.
- **`apps/api/src/companions.test.ts`:**
  - `401` sin JWT o token inválido en `GET /companions` y `PATCH /companions/equip`; `403` sin hogar; `400` JSON/UUID inválido; `404` compañero inexistente.
  - `GET /companions` devuelve los 3 compañeros base ordenados; `PATCH /companions/equip` equipa el primero (`200`), permite re-equipar el mismo sin error, rechaza (`409` con `nextChangeAllowedAt`) un cambio a otro compañero en la misma semana y permite el cambio al avanzar el reloj inyectado al lunes siguiente.
  - Integración inmediata: tras `PATCH /companions/equip` con `emberwolf` (`Cocina`), completar una tarea de `Cocina` vía `POST /tasks/:id/complete` acredita inmediatamente el bono `+20%`.
  - Verifica que `seedBaseCompanions` ejecuta upsert idempotente con los 3 `BASE_COMPANIONS` usando un mock de DB.
- **`apps/web/src/api/companions.test.ts`:**
  - Valida que el archivo real `apps/web/public/sprites/sprites.json` cumple `spriteManifestSchema` y cubre todos los slugs de `BASE_COMPANIONS`.
  - Valida `getSpriteManifest`, `listCompanions` y `equipCompanion` con `fetchImpl` mockeado (incluyendo `Authorization: Bearer`, parseo Zod y `EquipCompanionError` en `409`).
- **`apps/web/src/components/CompanionSprite.test.tsx` (`happy-dom`):**
  - Verifica `image-rendering: pixelated` aplicado en el elemento del sprite, `backgroundImage`, variables CSS de frames/fps/tamaño, clases de estado `idle` y `celebrate`, y accesibilidad (`role="img"` con `aria-label` o `aria-hidden="true"`).
- **`apps/web/src/components/CompanionsSection.test.tsx` y `apps/web/src/components/HouseholdView.test.tsx` (`happy-dom` + `fetchImpl` mockeado):**
  - Renderiza los 3 compañeros con `CompanionSprite` (`image-rendering: pixelated`), equipa uno (`PATCH /companions/equip`), muestra el estado de cooldown semanal y maneja errores `409` con alerta accesible (`role="alert"`).
  - Flujo en `HouseholdView`: la vista inicial sigue siendo `Tareas`; navegar a `Compañeros`, equipar `Lobo de brasas` (`Cocina`), volver a `Tareas`, ver su sprite `idle` en el encabezado y completar una tarea de `Cocina` en 1-tap aplicando `+20%` inmediato y activando `celebrate`; verifica ausencia de botones anidados y de `shadow-lg`/`shadow-xl`.
