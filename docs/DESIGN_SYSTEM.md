# Sistema de Diseño y Reglas de UI

## Dirección Estética: Tactile Playful UI (Estilo Duolingo + Habitica)
Interfaz amigable, táctil y motivadora que combina la limpieza funcional de una lista de tareas con el *feedback* físico de un juego casual y compañeros en pixel-art/sprites.

### Reglas Anti "AI Slop" (Estrictas)
- **Cero sombras difuminadas genéricas:** Prohibido usar `shadow-lg` o `shadow-xl` borrosas en tarjetas. La profundidad se logra con bordes sólidos (`border-2`) y labios inferiores táctiles (`border-b-4`).
- **Cero contenedores redundantes:** Prohibido anidar tarjetas dentro de tarjetas, poner puntos decorativos dentro de pills o repetir íconos sin función.
- **Superficies limpias:** El 80% de la pantalla debe ser fondo neutro claro para que los colores de gamificación y los compañeros destaquen sin saturar.

## Métricas y Tokens Base (Tailwind)
### 1. Color y Semántica (Contraste mínimo WCAG AA)
- **Fondo principal (Canvas):** `#F7F8FA` o `#FFFDF9` (cálido suave, evita el blanco clínico puro).
- **Superficie (Tarjetas / Filas):** `#FFFFFF` con borde `#E5E7EB` (`border-2`).
- **Texto principal:** `#1F2937` (alto contraste, nunca negro puro `#000000`).
- **Texto secundario:** `#4B5563`.
- **Acción primaria / Completado (Verde):** `#58CC02` (labio inferior `#46A302`, texto blanco `#FFFFFF` en botones grandes o `#2E7D00` sobre fondo claro).
- **Monedas y Recompensas (Ámbar/Oro):** `#FFC800` (labio `#E5A900`, texto `#78350F` para garantizar WCAG AA).
- **XP, Niveles y Compañeros (Índigo/Violeta):** `#7C3AED` (labio `#5B21B6`).
- **Categorías (Etiquetas suaves, sin neón):**
  - *Cocina:* Naranja suave (`bg-orange-100 text-orange-800`)
  - *Limpieza:* Cian suave (`bg-sky-100 text-sky-800`)
  - *Compras:* Esmeralda suave (`bg-emerald-100 text-emerald-800`)
  - *Otros:* Gris neutro (`bg-slate-100 text-slate-700`)

### 2. Tipografía
- **Títulos, botones y badges:** Sans-serif geométrica redondeada (`Nunito` o `Fredoka`, pesos `700` y `800`).
- **Cuerpo y listas de tareas:** Sans-serif limpia (`Inter` o `Plus Jakarta Sans`, pesos `400` y `600`).
- **Contadores (puntos, monedas, ranking):** Obligatorio usar `tabular-nums` para evitar saltos visuales al actualizar números.

### 3. Geometría y Botones Táctiles ("Efecto Juicy")
- **Radios consistentes:** `rounded-2xl` (`16px`) para tarjetas y modales; `rounded-xl` (`12px`) para botones y filas de tareas; `rounded-full` para barras de progreso y pills.
- **Botón táctil estándar:** Borde inferior grueso que se comprime al hacer clic:
  `border-2 border-b-4 active:border-b-2 active:translate-y-[2px] transition-all`
- **Espaciado:** Múltiplos estrictos de `4px` (`gap-3`, `p-4`, `space-y-3`). Áreas táctiles mínimas de `44x44px` en móvil.

## Interacción 1-Tap y Micro-Feedback
- **Regla del 1-tap:** Tocar el botón de completar en una tarea simple la marca de inmediato (optimistic UI) sin abrir modales obligatorios.
- **Feedback táctil breve:** Al completar, el botón ejecuta el hundimiento físico, la fila muestra estado completado y aparece un micro-feedback no bloqueante (`+12 pts` + ícono de bono si aplicó afinidad del compañero).
- **Accesibilidad de movimiento:** Toda animación (hundimiento, rebote, barras y sprites) debe desactivarse o simplificarse bajo `prefers-reduced-motion: reduce`.

## Contrato de Spritesheets (Compañeros)
- **Ubicación:** `apps/web/public/sprites/` con manifiesto `sprites.json`.
- **Dimensiones estándar:** Tiras horizontales PNG/WebP con fondo transparente de `512x128px` (4 frames exactos de `128x128px`).
- **Estilo visual de los sprites:** Contorno limpio, colores saturados acordes a la paleta del sistema y sin sombras proyectadas en el suelo.
- **Estados del MVP:**
  - `idle`: bucle suave mientras el compañero está equipado.
  - `celebrate`: reproducción única (~1s) al completar una tarea o misión.
- **Implementación:** Componente `CompanionSprite` animado únicamente con CSS (`steps(4)` y `background-position`). Si `prefers-reduced-motion: reduce` está activo, mostrar estáticamente el frame 0.
