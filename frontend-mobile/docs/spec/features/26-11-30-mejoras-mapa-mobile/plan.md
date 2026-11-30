# 2026-11-30 — Plan de implementación: mapa con resúmenes del listado y fotos bajo demanda (Issue #223)

- Objetivo: marcadores sin peticiones de detalle y fotos cargadas al seleccionar una incidencia.
- Arquitectura: cambios en tipos, `incident.service.ts`, nuevo hook `use-incident-map-detail`, hoja `incident-map-sheet` y conexión en `(tabs)/map.tsx`. Se reutilizan `runWithConcurrency`, `isUnresolvedIncident`, `fetchIncidentById`, `BACKEND_FALLBACK_NOTICE`, `IncidentPhotoViewer`, `PrimaryButton`.
- Herramientas: sin dependencias nuevas.
- Especificación: [Contrato y criterios](./spec.md).
- Rama: feature/mejoras-mapa-frontend-mobile.
- Estado: S1-S4 implementadas y verificadas; pendientes pruebas manuales/backend real/Android-iOS y decisiones de equipo.

## Restricciones generales

- Respetar la especificación; identificadores en inglés, comentarios en español; TypeScript estricto (cero `any`); NativeWind; sin lógica de negocio en `src/app/`.
- Sin dependencias nuevas. Real-first con fallback mock; no borrar el camino N+1 ni el mock. No depurar el backend.
- Tests en `src/__tests__/`; sin e2e. Sin commits ni push. No tocar `../backend/.dockerignore` ni `../frontend-web/.dockerignore`.
- Restricción particular: el backend de PR #224 aún no está en `dev`; el respaldo N+1 solo para `location === undefined`.

## Focos de revisión

- Respuesta tardía tras cambiar selección/cuenta (S3, tests del hook).
- `location` null vs undefined (S2, tests del servicio).
- 0 peticiones de detalle con el contrato nuevo (S2, conteo de `fetch`).
- Referencias residuales a `MapIncident.images` (S4).

## Mapa de archivos

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Modificar | src/types/incident.ts | Campos opcionales en `IncidentSummary` |
| Modificar | src/types/incident-map.ts | Quitar `images`; añadir `MapIncidentDetailState` |
| Modificar | src/services/incident.service.ts | `fetchMyIncidentsFromMock`, `summaryToMapIncident`, `fetchMyMapIncidents` |
| Crear | src/hooks/use-incident-map-detail.ts | Detalle bajo demanda |
| Modificar | src/components/incident-map-sheet.tsx | 4 estados de la zona de fotos |
| Modificar | src/app/(tabs)/map.tsx | Conectar hook y pasar `detail` |
| Modificar/Crear | tests en src/__tests__/ (servicio, hook, hoja, map-screen, fixtures) | Cobertura |
| Actualizar | docs/spec/features/26-11-30-mejoras-mapa-mobile/{spec,plan}.md, docs/2026-11-30-001-mejoras-mapa.md | Trazabilidad |

## Preparación

- [x] Leer CLAUDE.md, la especificación, los archivos afectados y el estado de Git.
- [x] Revisar la spec del backend en modo lectura (`git show origin/feat/include-map-limitations:...`).
- [x] Registrar estado inicial de tests: 77 suites, 1018 tests (antes de la feature).

## Tarea S1: Tipos
**Archivos:** src/types/incident.ts, src/types/incident-map.ts. **Criterios:** 3, 4.
- [x] Añadir campos opcionales/nullable a `IncidentSummary`; quitar `images` de `MapIncident`; crear `MapIncidentDetailState`.

## Tarea S2: Servicio
**Archivos:** src/services/incident.service.ts, src/__tests__/services/incident.service.test.ts. **Criterios:** 1, 3, 4, 5.
- [x] Tests: varias páginas, 0 detalles, nulls, respaldo N+1, 401/5xx, mock enriquecido.
- [x] Implementar `fetchMyIncidentsFromMock` ampliado, `summaryToMapIncident`, `fetchMyMapIncidents` con respaldo.

## Tarea S3: Hook de detalle
**Archivos:** src/hooks/use-incident-map-detail.ts, src/__tests__/hooks/use-incident-map-detail.test.ts. **Criterios:** 2, 6.
- [x] Tests: carga, error, reintento, descarte por selección y por cuenta, aviso mock.
- [x] Implementar el hook.

## Tarea S4: Hoja y pantalla
**Archivos:** src/components/incident-map-sheet.tsx, src/app/(tabs)/map.tsx y tests/fixtures que usan `MapIncident.images`. **Criterios:** 2, 7.
- [x] Hoja con carga/error+reintento/fotos/sin fotos; conectar en `map.tsx`; ajustar fixtures.

## Comprobaciones finales

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Tests | pnpm test --ci | 78 suites, 1068 tests, todos pasan (antes: 77 suites, 1018 tests) |
| Typecheck | pnpm tsc --noEmit | 0 errores |
| Lint | pnpm expo lint | 0 errores y 0 avisos |
| Diff, desde la raíz | git diff --check | Limpio |

- [x] Comprobaciones automáticas ejecutadas con resultado real.
- [ ] Evidencia manual de los criterios (Expo Go contra el mock) pendiente.

## Confirmación de implementación

- Estado final: S1-S4 hechas y verificadas por comprobaciones automáticas; verificación manual y de backend real pendientes.
- Fecha de revisión: 2026-11-30.
- Resultado entregado:
  - `IncidentSummary` con campos nuevos opcionales: `undefined` corresponde al contrato antiguo y `null` a dato ausente.
  - `MapIncident` ya no tiene `images`; se añade `MapIncidentDetailState`.
  - `fetchMyMapIncidents` monta los marcadores desde el listado; el respaldo N+1 se usa solo cuando `location` es `undefined`.
  - El mock resuelve las categorías con una sola petición a `/categories`; `urbanAssetId` es `null`.
  - Hook nuevo `use-incident-map-detail`, que descarta las respuestas tardías tras cambiar de selección o de cuenta.
  - La hoja muestra carga, error con Reintentar, fotos o "Sin fotos", y el aviso del mock.
  - En `map.tsx`, la pantalla pasa al hook el id seleccionado.

| Criterio de aceptación | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1-7 | Tests automáticos: servicio 144, hook 16, hoja y pantalla 46; suite completa en verde | Cumplidos a nivel automático; prueba manual pendiente |

- Comprobaciones:
  - `pnpm expo lint`: 0 errores y 0 avisos.
  - `pnpm tsc --noEmit`: 0 errores.
  - `pnpm test --ci`: 78 suites, 1068 tests, todos pasan (antes: 77 suites y 1018 tests).
  - `git diff --check`: limpio.
- Decisiones y desviaciones:
  - Respaldo N+1 conservado para `location === undefined`.
  - Se eliminaron dos tests del servicio que comprobaban que, al caer al mock, se pedían los detalles: el mock ahora trae `location` y esa cobertura pasa a los tests nuevos de la caída al mock.
- Limitaciones y pendientes (NO hechos):
  - [ ] Prueba manual en Expo Go contra el mock.
  - [ ] Prueba contra el backend real cuando se integre la PR #224.
  - [ ] Android e iOS.
  - [ ] Decisiones de equipo de la issue: incidencias ajenas, filtro de assets, icono e imágenes del mock.
  - [ ] Observación del tester (preexistente, no tocada): en el mock, un registro sin `createdAt` usa `new Date()`, lo que hace el orden no determinista.
