# Arquitectura del Sistema

## Estructura del Monorepo (`pnpm` Workspaces)
- `apps/web`: Frontend en React + TypeScript + Vite + Tailwind CSS + TanStack Query.
- `apps/api`: Backend REST en Node.js + TypeScript + Hono + Drizzle ORM + Docker.
- `packages/shared`: Fuente única de verdad para contratos **Zod**, tipos de sprites y funciones puras de gamificación (cálculo de puntos, desempate y XP).

## Decisiones Técnicas (ADRs)
1. **TypeScript de punta a punta:** Reduce errores de contexto en agentes y permite compartir lógica exacta entre optimistic UI (web) y persistencia (api).
2. **Contratos estrictos en `packages/shared`:** Ningún endpoint ni petición de frontend puede definir tipos duplicados fuera de este paquete.
3. **Autenticación delegada:** Supabase Auth maneja registro/login en `apps/web`; `apps/api` valida el JWT en middleware y aísla todos los datos por `household_id`.
4. **Calidad determinista antes de IA:** Biome (lint/format), `tsc --noEmit` y Vitest corren primero en local y CI antes de cualquier revisión de PR.

## Entidades Base (PostgreSQL / Drizzle)
- `households` (`id`, `name`, `invite_code`, `created_at`)
- `members` (`id`, `household_id`, `user_id`, `display_name`, `companion_id`, `companion_changed_at`, `xp`, `coins`)
- `companions` (`id`, `slug`, `name`, `affinity_category`, `bonus_rate`)
- `tasks` (`id`, `household_id`, `title`, `category`, `type`, `base_points`, `status`)
- `task_items` (`id`, `task_id`, `label`, `completed_by`, `completed_at`)
- `task_logs` (`id`, `task_id`, `member_id`, `points_earned`, `coins_earned`, `completed_at`)
- `rewards` (`id`, `household_id`, `title`, `coin_cost`, `active`)
- `reward_redemptions` (`id`, `reward_id`, `member_id`, `redeemed_at`)

## Topología de Entornos ($0)
- **Local:** Vite (`5173`) + Hono API + PostgreSQL vía `docker-compose.yml`.
- **Preview / Staging:** Preview URL por PR en Vercel + API staging en Render/Koyeb + Supabase de pruebas.
- **Producción (`main`):** Vercel + API prod en Render/Koyeb + Supabase prod + Sentry + PostHog.
