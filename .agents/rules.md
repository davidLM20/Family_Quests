# Reglas Globales del Proyecto (Family Quests)

1. **Fuente de verdad:** Antes de modificar código, lee `docs/PROJECT_CONTEXT.md` y el spec del ticket en `docs/specs/FAM-XX.md`. Nunca inventes requisitos fuera del alcance del ticket.
2. **Gestor de paquetes:** Usa exclusivamente `pnpm`. Prohibido usar `npm` o `yarn`.
3. **Contratos compartidos:** Toda validación de entrada/salida y lógica de puntos vive en `packages/shared` con Zod y TypeScript puro. Nunca dupliques tipos entre `apps/web` y `apps/api`.
4. **Cero "AI slop" en UI:** Respeta `docs/DESIGN_SYSTEM.md`. Evita contenedores anidados innecesarios, wrappers redundantes, puntos decorativos en pills o íconos repetitivos. Prioriza la regla de **1-tap** y contraste WCAG AA.
5. **Git y PRs:** Una rama por ticket (`tipo/FAM-XX-descripcion`). Título del PR obligatorio: `tipo(FAM-XX): descripción corta`.
6. **Verificación obligatoria:** Ninguna tarea se considera terminada hasta ejecutar y pasar `pnpm lint`, `pnpm typecheck` y `pnpm test`.
