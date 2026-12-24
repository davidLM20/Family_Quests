# Reglas Globales del Proyecto (Family Quests)

1. **Fuente de verdad:** Lee `docs/PROJECT_CONTEXT.md`, `docs/ARCHITECTURE.md` y `docs/specs/FAM-XX.md` antes de modificar código; nunca inventes requisitos fuera de alcance.
2. **Gestor de paquetes:** Usa exclusivamente `pnpm` (prohibido `npm` o `yarn`).
3. **Contratos y empaquetado:** Validaciones y lógica de puntos en `packages/shared` con Zod y TypeScript puro; cero tipos duplicados entre `apps/web` y `apps/api`; excluye archivos `*.test.*` de `dist/`.
4. **Seguridad y entorno web/CI:** Nunca subas `.env` reales ni credenciales; solo placeholders en `.env.example`; `VITE_` solo para variables públicas; todos los tests unitarios y el CI deben pasar sin Docker ni servicios externos reales (mockear o inyectar auth y DB).
5. **Cero "AI slop" en UI:** Respeta `docs/DESIGN_SYSTEM.md` (Tactile Playful UI, múltiplos estrictos de 4px, regla de 1-tap, contraste WCAG AA y `prefers-reduced-motion`).
6. **Git y PRs:** Una rama por ticket (`tipo/FAM-XX-descripcion`) y título obligatorio `tipo(FAM-XX): descripción corta`.
7. **Verificación obligatoria:** Pasar `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build`.
