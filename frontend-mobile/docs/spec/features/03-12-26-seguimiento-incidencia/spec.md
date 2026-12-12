# 2026-12-03 — Especificación: seguimiento visual del estado de una incidencia (Issue #174)

- Desarrollador responsable: Sofía Villalba Jiménez.
- Asistente de IA: Claude Code (agente organizador).
- Modelo de IA que creó la especificación: Claude Sonnet 5.5 (claude-sonnet-5-5).

- Rama: feature/174-seguimiento-incidencia-mobile.
- Última actualización: 2026-12-03.
- Estado: borrador; implementación y verificación pendientes.
- Plan: [Plan de implementación](./plan.md#confirmación-de-implementación).
- Referencias: Issue #174 ("que el ciudadano pueda ver un seguimiento de su incidencia, como cuando esperas un paquete"); plan aprobado por la usuaria; `backend/src/incidents/incidents.service.ts` (transiciones de estado, solo lectura).

## Objetivo y decisiones vigentes

El ciudadano ve en el detalle de su incidencia un seguimiento visual del estado: puntos por estado unidos por una línea que se rellena hasta el estado actual, con texto explicativo por paso y una tarjeta resumen arriba.

- Alcance confirmado: seguimiento integrado en `src/app/incidents/[id].tsx`; tarjeta resumen con icono, etiqueta, "Paso X de 6" y mini barra; línea de tiempo vertical con punto actual animado (reanimated, respeta `useReducedMotion()`); texto explicativo por paso; ramas especiales `rejected` y `reopened`; accesibilidad por paso.
- Decisiones confirmadas: sin rutas nuevas; sin fechas por paso (el backend no expone `status_changes` al ciudadano), solo `createdAt` en "Reportada"; `IncidentStatusBadge` se conserva (lo usa la lista).
- Suposiciones por validar: (1) en `rejected` el resumen muestra "Paso 2 de 2" (flujo mostrado: Reportada + Rechazada); (2) en `reopened` el resumen muestra "Paso 3 de 6" (Asignada, siguiente paso). Efecto: solo el texto de la tarjeta; se confirma con la usuaria al revisar.
- Fuera de alcance: fechas por paso/historial (requiere endpoint de backend), mini barra en "Mis incidencias", cambios en servicios, `db.json` o backend.

## Contexto verificado

- Implementación actual: `src/app/incidents/[id].tsx` línea 87 muestra solo `<IncidentStatusBadge status={incident.status} />`. `STATUS_LABELS` está en `src/components/incident-status-badge.tsx`; `IncidentStatusColors` en `src/constants/theme.ts:35`; `IncidentStatus` en `src/types/incident.ts:3`.
- Contratos y referencias del dominio: camino principal `reported → validated → assigned → in_progress → resolved → closed`; `rejected` es rama terminal tras `reported`; `reopened` sigue a `resolved`/`closed`.
- Configuración y dependencias disponibles: expo ^58.0.17, react-native-reanimated 4.7.1 (ya usado en `incident-map-sheet.tsx`), expo-symbols ~58.0.4, @expo/vector-icons ^15.0.2. Sin dependencias nuevas.
- Diferencia entre estado actual y propuesto: de una pastilla de texto a tarjeta resumen + sección "Seguimiento" con línea de tiempo.

## Contrato de datos (backend real + mock)

Esta feature no consume ni simula ningún endpoint nuevo: usa `incident.status` y `incident.createdAt` que ya llegan de `GET /incidents/:id` (real y mock) a través de los servicios existentes. No se toca `db.json`, ni servicios, ni backend.

## Contrato de UI y navegación

- Pantallas/rutas afectadas en `src/app/`: `src/app/incidents/[id].tsx` (única).
- Ubicación: pantalla de detalle ya existente empujada desde el Stack raíz.
- Componentes nuevos: `incident-tracking-summary`, `incident-tracking-timeline`, `incident-tracking-current-dot`. Reutilizados: `STATUS_LABELS`, `IncidentStatusColors`, `IncidentStatusBadge` (sin cambios).
- Estados explícitos de carga/error: sin acciones asíncronas nuevas; se mantienen los de la pantalla.

## Tipos y datos mock

| Tipo nuevo o reutilizado (src/types/) | Campos y tipos | Relaciones, nulabilidad y valores iniciales |
| --- | --- | --- |
| `IncidentTrackingStepState` (nuevo, `incident-tracking.ts`) | `'done' \| 'current' \| 'pending' \| 'rejected'` | Sin nulabilidad |
| `IncidentTrackingStep` (nuevo) | `{ status: IncidentStatus; state: IncidentTrackingStepState }` | Reutiliza `IncidentStatus` |
| `IncidentTrackingProgress` (nuevo) | `{ currentStepNumber: number; totalSteps: number }` | Enteros >= 1 |

- Estrategia de medios: no aplica.
- Almacenamiento de esta fase: ninguno; todo se deriva de `status` en render.
- Ciclo de vida: sin persistencia.

## Diseño mínimo

Lógica pura en `src/utils/incident-tracking.ts` (`INCIDENT_TRACKING_STEPS`, `buildIncidentTrackingSteps`, `getIncidentTrackingProgress`); textos en `src/constants/incident-tracking-messages.ts`; tres componentes presentacionales en `src/components/`. Pasos fijos (<= 6) renderizados con `.map()` sin `ScrollView` propio (no es lista dinámica). Estilos con NativeWind (`className`); `Animated.View` usa `StyleSheet` como en `incident-map-sheet.tsx`. Comentarios en español, identificadores en inglés, cero `any`.

## Criterios de aceptación

1. Con cada uno de los 6 estados del camino principal, la línea de tiempo muestra 6 pasos: anteriores `done`, actual `current`, posteriores `pending`; la tarjeta indica "Paso X de 6" correcto y la mini barra proporcional.
2. Con `rejected` se muestran solo "Reportada" (hecho) y un paso final rojo "Rechazada" con su texto explicativo; no aparecen los demás pasos.
3. Con `reopened` se muestra el aviso morado "Tu incidencia se ha reabierto"; Reportada y Validada `done`, Asignada como siguiente paso y el resto `pending`.
4. Solo "Reportada" muestra fecha (`createdAt` con `toLocaleDateString('es-ES')`); ningún otro paso muestra fecha.
5. El punto actual anima halo pulsante y, con reduce-motion activo, se muestra estático.
6. Cada paso tiene `accessibilityLabel` con el formato "Paso 3 de 6, Asignada, completado/actual/pendiente".
7. `IncidentStatusBadge` sigue exportado y usado en la lista; `pnpm test`, `pnpm tsc --noEmit` y `pnpm expo lint` sin errores.

## Estrategia de verificación

Tests unitarios en `src/__tests__/utils/incident-tracking.test.ts` (8 estados, sobre todo `rejected` y `reopened`) y `src/__tests__/components/` (timeline, summary, current-dot con reduce-motion), más ajuste del test del detalle si comprobaba la pastilla. Verificación manual con `pnpm run mock` editando `status` en `db.json` local (no versionado) en tema claro y oscuro. No hay e2e ni conexión al backend real.

Los resultados reales, decisiones de ejecución, pendientes y confirmación de implementación se registran únicamente en [el mismo plan](./plan.md#confirmación-de-implementación).
