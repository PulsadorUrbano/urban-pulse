# 2026-12-03 — Plan de implementación: seguimiento visual del estado de una incidencia (Issue #174)

- Objetivo: línea de tiempo con progreso, tarjeta resumen, punto actual animado y ramas rejected/reopened en el detalle de incidencia.
- Arquitectura: utils puras + constantes de textos + 3 componentes presentacionales + integración en `src/app/incidents/[id].tsx`. Se reutilizan `STATUS_LABELS`, `IncidentStatusColors`.
- Herramientas: expo ^58.0.17, react-native-reanimated 4.7.1, expo-symbols ~58.0.4 / @expo/vector-icons; sin dependencias nuevas.
- Especificación: [Contrato y criterios](./spec.md).
- Rama: feature/174-seguimiento-incidencia-mobile.
- Estado: pendiente de implementación y verificación.

## Restricciones generales

- Respetar el alcance y los valores exactos de la especificación; no añadir requisitos implícitos.
- Identificadores en inglés, comentarios en español; TypeScript estricto (cero `any`); estilos solo con NativeWind (`className`; `StyleSheet` únicamente en `Animated.View`); nada de lógica de negocio en `src/app/`.
- Dependencias nuevas: ninguna prevista; si surge, `pnpm expo install` con aprobación explícita.
- Sin cambios en servicios, `db.json`, backend ni `IncidentStatusBadge`.
- Tests en `src/__tests__/`, nunca en `src/app/`. Sin e2e. Sin commits ni push. No tocar `../backend/.dockerignore` ni `../frontend-web/.dockerignore`.
- Consultar Context7 / docs SDK 58 antes de usar APIs de reanimated (`useReducedMotion`, `withRepeat`, `withTiming`) y expo-symbols.
- Restricciones particulares: el gris de los pasos pendientes del timeline es una constante local `#B0B4BA` porque `theme.ts` no tiene token de borde; pasos fijos (<= 6) con `.map()` permitido; solo "Reportada" lleva fecha.

## Focos de revisión

- Reglas `rejected`/`reopened` mal derivadas (T1, tests de los 8 estados).
- Animación sin respetar reduce-motion o con fugas al desmontar (T2).
- Fecha mostrada en pasos que no son "Reportada" (T3).
- Aviso de reabierta ausente o "Paso X de 6" incorrecto (T4).
- Regresión del detalle o de la lista por el cambio de la pastilla (T5).

## Mapa de archivos

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | src/types/incident-tracking.ts | Tipos de paso y progreso |
| Crear | src/utils/incident-tracking.ts | `INCIDENT_TRACKING_STEPS`, `buildIncidentTrackingSteps`, `getIncidentTrackingProgress` |
| Crear | src/constants/incident-tracking-messages.ts | Frase explicativa por estado |
| Crear | src/components/incident-tracking-current-dot.tsx | Punto actual con halo pulsante |
| Crear | src/components/incident-tracking-timeline.tsx | Línea vertical de pasos |
| Crear | src/components/incident-tracking-summary.tsx | Tarjeta resumen + mini barra + aviso reabierta |
| Modificar | src/app/incidents/[id].tsx | Integrar resumen y sección "Seguimiento" |
| Crear/Modificar | src/__tests__/utils/incident-tracking.test.ts, src/__tests__/components/incident-tracking-*.test.tsx, test del detalle | Cobertura |
| Actualizar | docs/spec/features/03-12-26-seguimiento-incidencia/{spec,plan}.md, docs/2026-12-03-001-seguimiento-incidencia.md | Trazabilidad |

## Preparación

- [ ] Leer CLAUDE.md, la especificación, `src/app/incidents/[id].tsx`, `incident-map-sheet.tsx` (patrón reanimated) y el estado de Git.
- [ ] Sin endpoint nuevo: no se revisa contrato de backend.
- [ ] Consultar Context7 para reanimated 4.7.1 y expo-symbols SDK 58.
- [ ] Registrar el estado inicial de `pnpm test` (suites/tests antes de la feature).

## Tarea T1: Tipos, utils puras y textos

**Archivos:** src/types/incident-tracking.ts, src/utils/incident-tracking.ts, src/constants/incident-tracking-messages.ts, src/__tests__/utils/incident-tracking.test.ts.

**Interfaces:** `IncidentTrackingStep`, `IncidentTrackingProgress`; `buildIncidentTrackingSteps(status): IncidentTrackingStep[]`; `getIncidentTrackingProgress(status)`; `INCIDENT_TRACKING_MESSAGES: Record<IncidentStatus, string>`.

**Criterios cubiertos:** 1, 2, 3.

- [x] Definir tests: 6 estados principales (done/current/pending), `rejected` = [reported done, rejected rejected], `reopened` = [reported done, validated done, assigned pending..., resto pending], progreso de los 8 estados.
- [x] Implementar el cambio mínimo.
- [x] Ejecutar `pnpm test src/__tests__/utils/incident-tracking` y registrar resultado: 35 tests pasan; tsc y lint sin errores.
- [x] Revisar el diff y actualizar spec y plan.

## Tarea T2: Punto actual animado

**Archivos:** src/components/incident-tracking-current-dot.tsx, src/__tests__/components/incident-tracking-current-dot.test.tsx.

**Interfaces:** `IncidentTrackingCurrentDotProps { color: string }`. Depende de T1 solo en convención; independiente en código.

**Criterios cubiertos:** 5.

- [x] Definir test: renderiza; con `useReducedMotion` true no inicia animación repetida.
- [x] Implementar con reanimated (`StyleSheet` para `Animated.View`).
- [x] Ejecutar su test y registrar resultado: pasa.
- [x] Revisar el diff y actualizar spec y plan.

## Tarea T3: Línea de tiempo

**Archivos:** src/components/incident-tracking-timeline.tsx, src/__tests__/components/incident-tracking-timeline.test.tsx.

**Interfaces:** `IncidentTrackingTimelineProps { status: IncidentStatus; createdAt: string }`. Consume T1 y T2.

**Criterios cubiertos:** 1, 2, 3, 4, 6.

- [x] Definir tests: etiquetas y frases por paso, fecha solo en Reportada, paso rechazado, `accessibilityLabel` ("Paso 3 de 6, Asignada, completado").
- [x] Implementar (done relleno, current con dot, pending hueco gris, línea coloreada hasta el actual).
- [x] Ejecutar su test y registrar resultado: pasa.
- [x] Revisar el diff y actualizar spec y plan.

## Tarea T4: Tarjeta resumen

**Archivos:** src/components/incident-tracking-summary.tsx, src/__tests__/components/incident-tracking-summary.test.tsx.

**Interfaces:** `IncidentTrackingSummaryProps { status: IncidentStatus }`. Consume T1.

**Criterios cubiertos:** 1, 2, 3.

- [x] Definir tests: etiqueta, "Paso X de 6", aviso "Tu incidencia se ha reabierto" solo con `reopened`, caso `rejected`.
- [x] Implementar (icono grande del color del estado, mini barra con ancho proporcional).
- [x] Ejecutar su test y registrar resultado: pasa.
- [x] Revisar el diff y actualizar spec y plan.

## Tarea T5: Integración en el detalle

**Archivos:** src/app/incidents/[id].tsx; test existente del detalle bajo src/__tests__/app/incidents/.

**Interfaces:** sustituye `<IncidentStatusBadge/>` (línea 87) por `<IncidentTrackingSummary/>` y añade sección "Seguimiento" con `<IncidentTrackingTimeline/>` tras la descripción. Depende de T3 y T4.

**Criterios cubiertos:** 1, 7.

- [x] Ajustar el test del detalle si comprobaba la pastilla.
- [x] Implementar la integración sin tocar `IncidentStatusBadge`.
- [x] Ejecutar el test del detalle y registrar resultado.
- [x] Revisar el diff y actualizar spec y plan.

## Comprobaciones finales

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Tests | pnpm test | 83 suites, 1173 tests, todos verdes (T1: 35, T2: 16, T3: 23, T4: 31; T5 ajusta el test del detalle) |
| Typecheck | pnpm tsc --noEmit | 0 errores |
| Lint | pnpm expo lint | 0 errores y 0 avisos |
| Diff, desde la raíz | git diff --check | Sin errores de espacios (exit 0) |

- [x] Revisar que cada criterio tiene evidencia y que tipos y firmas coinciden entre tareas.
- [ ] Verificación manual con `pnpm run mock` (reported, in_progress, rejected, reopened, closed; tema claro/oscuro): pendiente de la usuaria.
- [x] Confirmar que no se tocaron archivos ajenos, servicios ni `db.json` versionado.

## Confirmación de implementación

- Estado final: Implementado con verificación manual pendiente.
- Fecha de revisión: 2026-12-03.
- Resultado entregado: tarjeta resumen, línea de tiempo con punto actual animado, ramas rejected/reopened e integración en `src/app/incidents/[id].tsx`.

| Criterio de aceptación | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1. Seis pasos y "Paso X de 6" | tests de utils, timeline y summary | Cumplido |
| 2. Rama `rejected` | tests de utils, timeline y summary | Cumplido |
| 3. Rama `reopened` y aviso morado | tests de utils y summary | Cumplido |
| 4. Fecha solo en "Reportada" | test del timeline | Cumplido |
| 5. Punto animado y reduce-motion | test del current-dot | Cumplido |
| 6. `accessibilityLabel` por paso | test del timeline | Cumplido |
| 7. Badge conservado; test/tsc/lint | pnpm test, tsc, lint sin errores | Cumplido |

- Comprobaciones: `pnpm test` (83 suites, 1173 tests), `pnpm tsc --noEmit` y `pnpm expo lint` sin errores ni avisos.
- Decisiones y desviaciones: el gris de pasos pendientes es la constante local `#B0B4BA` (sin token de borde en `theme.ts`). En el test del detalle se añadió el mock de reanimated y 2 aserciones pasaron a `getAllByText`, porque la etiqueta del estado sale ahora en la tarjeta y en el timeline.
- Limitaciones y pendientes: verificación manual en tema claro/oscuro (usuaria); colores fijos que no se adaptan al tema oscuro (`#B0B4BA` y fondo `bg-gray-200` de la mini barra); fechas por paso, que requieren un endpoint de backend sobre `status_changes`.
