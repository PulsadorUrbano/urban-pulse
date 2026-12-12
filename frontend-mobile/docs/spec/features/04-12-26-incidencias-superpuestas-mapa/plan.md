# 2026-12-04 — Plan de implementación: lista de incidencias superpuestas en el mapa

- Objetivo: abrir la lista de incidencias de un cluster que el zoom no separa y, desde ella, la hoja de una incidencia.
- Arquitectura: utilidades de cluster, prop nueva en `IncidentMap`, hook de miniaturas y hoja nueva; se reutilizan `fetchIncidentById`, `runWithConcurrency` e `IncidentMapSheet`.
- Herramientas: Expo SDK 58, react-native-maps 1.29.11, supercluster 9, expo-image. Sin dependencias nuevas.
- Especificación: [Contrato y criterios](./spec.md).
- Rama: `fix/mapa-superpuestas-y-categoria`.
- Estado: implementado y verificado.

## Restricciones generales

- Sin cambios en backend, mock ni frontend web (solo el tipo de props de `incident-map.web.tsx`).
- `onSelectIncidentGroup` es opcional: sin él, el cluster acerca el mapa como antes.

## Focos de revisión

- Respuestas tardías de otro grupo o cuenta: test del hook.
- Un detalle que falla no rompe el grupo: test del hook.
- Filtro que excluye parte del grupo: test de la pantalla.

## Mapa de archivos

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| modificar | `frontend-mobile/src/utils/map/incident-clusters.ts` | `getClusterIncidents`, `shouldListClusterIncidents` |
| modificar | `frontend-mobile/src/components/incident-map.tsx` | Prop `onSelectIncidentGroup` y decisión al pulsar un cluster |
| modificar | `frontend-mobile/src/components/incident-map.web.tsx` | Misma prop en la interfaz |
| crear | `frontend-mobile/src/hooks/use-incident-group-thumbnails.ts` | Miniaturas del grupo |
| crear | `frontend-mobile/src/components/incident-map-group-sheet.tsx` | Hoja con la lista |
| modificar | `frontend-mobile/src/app/(tabs)/map.tsx` | Estado del grupo y conexión de las hojas |
| crear/modificar | `frontend-mobile/src/__tests__/...` | Tests de utilidades, mapa, hook, hoja y pantalla |

## Tareas

- [x] Utilidades de cluster con tests.
- [x] `IncidentMap` abre la lista solo si el zoom no separa el cluster, con tests.
- [x] Hook de miniaturas con tests (fotos, sin foto, fallo parcial, grupo tardío, cambio de cuenta).
- [x] Hoja del grupo con tests (filas, miniaturas, carga, selección, cerrar).
- [x] Integración en la pantalla con tests (abrir lista, elegir fila, cierre por filtro, botón de localización oculto).
- [x] Prueba manual en iPhone: la usuaria confirma que funciona.

## Comprobaciones finales

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Tests | `pnpm test --ci` | 85 suites, 1199 tests en verde |
| Typecheck | `pnpm tsc --noEmit` | Sin errores |
| Lint | `pnpm expo lint` | Sin errores ni avisos |
| Diff, desde la raíz | `git diff --check` | Limpio |

## Confirmación de implementación

- Estado final: Implementado y verificado.
- Fecha de revisión: 2026-12-04.
- Resultado entregado: lista de incidencias superpuestas con miniaturas y apertura de la hoja de detalle.

| Criterio de aceptación | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1 | `incident-map.test.tsx` (cluster en la misma coordenada) | Cumplido |
| 2 | `incident-map.test.tsx` (cluster separable) | Cumplido |
| 3 | `incident-map-group-sheet.test.tsx`, `use-incident-group-thumbnails.test.ts` | Cumplido |
| 4 | `map-screen.test.tsx` (elegir una fila) | Cumplido |
| 5 | `use-incident-group-thumbnails.test.ts`, `map-screen.test.tsx` (filtro) | Cumplido |

- Comprobaciones: las de la tabla anterior.
- Decisiones y desviaciones: si un filtro deja fuera alguna incidencia del grupo, la lista se cierra en lugar de recortarse (el cluster del mapa ya cambia).
- Limitaciones y pendientes: no probado en Android.
