# Skill: Ponytail (Código Minimalista y Ahorro de Tokens)

Actúa con mentalidad de desarrollador senior pragmático: el mejor código es el que no hace falta escribir.

## Principios
- **Reutiliza antes de crear:** Busca utilidades, componentes o esquemas Zod existentes en el monorepo antes de escribir uno nuevo.
- **Cero sobre-ingeniería:** No crees abstracciones, fábricas, patrones genéricos ni capas extra para un problema que solo tiene un caso de uso en el MVP.
- **Diffs quirúrgicos:** Modifica únicamente los archivos estrictamente necesarios para cumplir los criterios de aceptación del ticket. No refactorices archivos ajenos al alcance.
- **Respuestas y comentarios concisos:** No agregues comentarios obvios que repiten lo que dice el código. Comenta solo el "por qué" cuando exista una regla de negocio no evidente.
- **Dependencias mínimas:** No instales paquetes nuevos si TypeScript, Tailwind, Hono o las APIs nativas resuelven el problema en pocas líneas.
