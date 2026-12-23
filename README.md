# Family Quests (Laboratorio de Ingeniería Agéntica)

Aplicación web gamificada para gestionar tareas del hogar en familia: combina un pool compartido de tareas en **1-tap**, misiones compuestas colaborativas (como hacer mercado), ranking semanal y compañeros pasivos (estilo *Palworld*) que otorgan bonos sin interrumpir el objetivo principal.

> **Propósito del repositorio:** Validar un flujo de desarrollo profesional de extremo a extremo para un equipo de 2 personas usando Kanban automatizado, trabajo multiagente con contexto versionado, CI/CD determinista y observabilidad en capas gratuitas.

## Principios del producto (MVP v1)
1. **Regla del 1-tap:** Marcar una tarea diaria nunca abre modales obligatorios ni agrega pasos extra.
2. **Compañero pasivo:** Se equipa una vez por semana y aplica bonos automáticos por categoría (*Cocina, Limpieza, Compras*).
3. **Contratos únicos:** Toda validación de API y cálculo de puntos vive en `packages/shared` con Zod y TypeScript puro.

## Stack tecnológico
| Capa | Tecnología |
| :--- | :--- |
| **Monorepo y paquetes** | `pnpm` Workspaces + TypeScript |
| **Frontend (`apps/web`)** | React + Vite + Tailwind CSS + TanStack Query |
| **Backend (`apps/api`)** | Node.js + Hono + Drizzle ORM + Docker |
| **Contratos (`packages/shared`)** | Zod + Motor puro de puntajes |
| **Base de datos y Auth** | Supabase (PostgreSQL + Auth + Storage) |
| **Calidad y Testing** | Biome + Vitest + Playwright |
| **CI/CD y Deploy** | GitHub Actions + Vercel (Web) + Render/Koyeb (API) |
| **Observabilidad** | Sentry (errores) + PostHog (analítica y feature flags) |
| **Agentes y Assets** | Antigravity (Gemini 4 Carbon) + Gemini 4 Neon + Nano Banana 3 |

## Estructura del monorepo
```text
.
├── .agents/        # Reglas globales, roles (planner/dev/reviewer) y skill ponytail
├── .github/        # Workflows de CI/CD, CODEOWNERS y plantilla de PR
├── apps/
│   ├── web/        # Interfaz React, diseño 1-tap y spritesheets
│   └── api/        # API REST, autenticación JWT y acceso a Postgres
├── packages/
│   └── shared/     # Esquemas Zod, tipos de sprites y fórmulas de gamificación
└── docs/           # PROJECT_CONTEXT, ARCHITECTURE, DESIGN_SYSTEM y specs/
```

## Ruta del laboratorio (Fases)
- [x] **Fase 1:** Definición de la app piloto, reglas de negocio y backlog inicial (`FAM-01` a `FAM-10`).
- [x] **Fase 2:** Arquitectura monorepo, stack gratuito y reparto de herramientas.
- [ ] **Fase 3:** Configuración de repo, ramas protegidas, documentación base y automatización del Kanban.
- [ ] **Fase 4:** Instalación de `.agents/` (roles + skill `ponytail`) y archivos de contexto en `docs/`.
- [ ] **Fase 5:** Walking Skeleton (`/health`) y pipeline CI determinista en GitHub Actions.
- [ ] **Fase 6:** Desarrollo ticket por ticket con ciclo multiagente (Planificador → Desarrollador → Revisor).
- [ ] **Fase 7:** Preview deployments, pruebas E2E con Playwright y versionado automático.
- [ ] **Fase 8:** Observabilidad con Sentry, primer Feature Flag en PostHog y simulacro de hotfix.

## Arranque rápido (Local)
```bash
# 1. Instalar dependencias del monorepo
pnpm install

# 2. Levantar PostgreSQL local
docker compose up -d

# 3. Copiar variables de entorno
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# 4. Ejecutar frontend y backend en paralelo
pnpm dev
```

## Flujo de trabajo y Git
- **Ramas:** `tipo/FAM-XX-descripcion-corta` (ej. `feat/FAM-04-one-tap-task`).
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`).
- **Pull Requests:** Obligatorio vincular el ticket (`Closes #XX`), pasar CI en verde y recibir al menos 1 aprobación humana.

## Documentación clave
- [Contexto y reglas de negocio](docs/PROJECT_CONTEXT.md)
- [Decisiones de arquitectura](docs/ARCHITECTURE.md)
- [Sistema de diseño y spritesheets](docs/DESIGN_SYSTEM.md)
- [Reglas y skills de agentes](.agents/rules.md)
