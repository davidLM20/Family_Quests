# Contexto del Proyecto: Family Quests

## Visión
Aplicación web gamificada para organizar tareas del hogar en familia. Combina un pool compartido de tareas en **1-tap**, misiones compuestas colaborativas (como hacer mercado), ranking semanal y compañeros pasivos (estilo *Palworld*) que incentivan la participación sin interrumpir el objetivo principal.

## Principios de Producto (No negociables)
1. **Regla del 1-tap:** Marcar una tarea diaria nunca abre modales obligatorios ni agrega pasos extra.
2. **Compañero pasivo:** Se equipa 1 vez por semana y aplica bonos automáticos en segundo plano. No exige microgestión diaria.
3. **Capa de juego secundaria:** La pantalla principal es siempre la lista activa de tareas del hogar. Compañeros, ranking y recompensas viven en vistas secundarias.

## Reglas de Negocio (MVP v1)
- **Categorías de tareas:** `Cocina`, `Limpieza`, `Compras`, `Otros`.
- **Fórmula de puntos:** `puntos_ganados = Math.round(puntos_base * (1 + bono_compañero))`
  - `bono_compañero` = `0.20` si la categoría de la tarea coincide con la afinidad del compañero equipado; `0` en caso contrario.
- **Misiones compuestas ("Hacer mercado"):** Tienen ítems (`TaskItem`). Cada ítem tachado otorga puntos parciales a quien lo marcó. Al completar el 100% de los ítems, la misión se cierra automáticamente y reparte un bono de cierre entre quienes aportaron al menos un ítem.
- **Compañeros base (3):** 1 por afinidad (`Cocina`, `Limpieza`, `Compras`). Cada miembro equipa 1 y solo puede cambiarlo 1 vez por semana.
- **Ranking semanal (lunes a domingo):** Ordenado por `total_puntos` descendente. En caso de empate exacto, gana quien tenga el `ultimo_registro_at` más temprano. Al cambiar de semana se reinicia el puntaje semanal, pero se conserva el XP acumulado y el nivel.
- **Recompensas:** Canjeables con monedas mediante transacción atómica (prohibido saldo negativo o doble gasto).

## Fuera de Alcance en MVP (Post-MVP v2)
- Múltiples hogares por usuario o roles restringidos para niños.
- Rotación automática de tareas o penalizaciones de vida (HP).
- Escaneo de facturas, precios de mercado o división de gastos.
- Evoluciones, captura, crianza, fatiga o habilidades activas de compañeros.
- Tienda de cosméticos o historial anual complejo.
