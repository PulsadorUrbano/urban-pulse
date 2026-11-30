# 2026-11-30 — Especificación: el mapa usa los resúmenes del listado y carga las fotos bajo demanda (Issue #223)

- Desarrollador responsable: Sofía Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Sonnet 5.5 (claude-sonnet-5-5).

- Rama: feature/mejoras-mapa-frontend-mobile (desde origin/dev).
- Última actualización: 2026-11-30.
- Estado: borrador aprobado; implementación y verificación pendientes.
- Plan: [Plan de implementación](./plan.md#confirmación-de-implementación).
- Referencias: [Issue #223](https://github.com/PulsadorUrbano/urban-pulse/issues/223); [PR #218](https://github.com/PulsadorUrbano/urban-pulse/pull/218) (mapa original, ya en `dev`); [PR #224](https://github.com/PulsadorUrbano/urban-pulse/pull/224) (backend, rama `feat/include-map-limitations`, aún no integrada en `dev`); spec del backend `backend/docs/spec/features/26-11-29-mejoras-mapa/spec.md` (solo en esa rama); [spec del mapa original](../26-11-26-mapa-incidencias/spec.md); plan aprobado `~/.claude/plans/pilla-recap-de-la-piped-music-of-a0cc00f2-...md`.

## Objetivo y decisiones vigentes

La PR #218 dejó el mapa con un patrón N+1: `fetchMyMapIncidents` pide el detalle de cada incidencia (hasta 4 a la vez con `runWithConcurrency`) porque `GET /incidents` no traía `location` ni `categoryId`. El backend (PR #224) amplía cada resumen con esos datos. La ciudadanía debe ver los marcadores con solo las páginas del listado y recibir las fotos al seleccionar una incidencia.

- Alcance confirmado: marcadores montados solo con las páginas de `GET /incidents`; detalle y fotos pedidos al seleccionar una incidencia, con estados de carga, error y reintento; conservar filtros, clustering, recarga con foco, mock y aislamiento por sesión.
- Decisiones confirmadas:
  - Los campos nuevos del resumen son opcionales y nullable: `undefined` = contrato antiguo (backend sin el cambio); `null` = el dato no existe.
  - Resumen con `location === null`: se omite del mapa. Resumen con `location === undefined`: se conserva el camino N+1 actual como respaldo (regla de CLAUDE.md: si dudas, no se borra).
  - `MapIncident` deja de llevar `images`; las fotos se cargan en un hook de detalle bajo demanda.
  - 401, 403 y 5xx se propagan; solo un fallo de conexión cae al mock con aviso.
- Suposiciones por validar: el backend nuevo se integrará en `dev` con el contrato descrito en su spec; hasta entonces el respaldo N+1 mantiene el mapa funcional.
- Fuera de alcance: frontend web, incidencias de otros usuarios, filtro de assets urbanos, icono definitivo e imágenes del mock, depuración del backend.

## Contexto verificado

- Implementación actual: `fetchMyIncidentsFromMock` (`src/services/incident.service.ts:391`), `toMapIncident` (`:675`) y `fetchMyMapIncidents` (`:702`) hacen N+1; `MapIncident.images` en `src/types/incident-map.ts`; la hoja `src/components/incident-map-sheet.tsx:53` lee `incident.images`; `src/hooks/use-map-incidents.ts` ya descarta respuestas de otra identidad.
- Contratos y referencias del dominio: spec del backend citada arriba (criterios 1-5: una petición por página, ninguna de detalle por marcador, resumen sin ubicación omitido, 401/403/5xx visibles).
- Configuración y dependencias: sin dependencias nuevas.
- Diferencia entre estado actual y propuesto: de N+1 peticiones de detalle al cargar a 0 peticiones de detalle al cargar y 1 al seleccionar.

## Contrato de datos (backend real + mock)

### Backend real (consumo)

| Método y ruta | Entrada y formato | Respuesta correcta | Referencia |
| --- | --- | --- | --- |
| GET /incidents?limit=100 (+ cursor) | Cabecera de autorización; sin cuerpo | 200, lista de resúmenes `{id,title,status,createdAt,categoryId?,category?,urbanAssetId?,location?}` y cabecera `X-Next-Cursor` | Spec backend en rama `feat/include-map-limitations` (PR #224); no documentado todavía en `dev` |
| GET /incidents/:id | Cabecera de autorización | 200, detalle con fotos | Contrato existente de detalle |

- Identidad y permisos: solo incidencias propias; 401/403/5xx se muestran, no se ocultan como datos reales.
- Si el backend no responde: aviso `BACKEND_FALLBACK_NOTICE` y caída al mock.

### Mock (json-server / db.json)

| Campo | Tipo | Obligatorio | Validación y normalización | Omisión y null |
| --- | --- | --- | --- | --- |
| categoryId | string \| null | no | tal cual del registro | `undefined` = contrato antiguo; `null` admitido |
| category | string \| null | no | nombre resuelto con una sola petición a `/categories` | `null` si no se resuelve |
| urbanAssetId | string \| null | no | tal cual | `null` admitido |
| location | `{latitude:number;longitude:number}` \| null | no | sale de `latitude`/`longitude` del registro | `null` si faltan coordenadas; el mapa lo omite |

- Recurso simulado: `db.json` ya contiene las incidencias del mapa (`mapCentro01-05`, etc.); no se añaden registros nuevos.
- Errores simulados: los existentes.

## Contrato de UI y navegación

- Pantallas/rutas afectadas: `src/app/(tabs)/map.tsx` (solo conecta el hook y pasa `detail`).
- Ubicación: tab Mapa existente; sin rutas nuevas.
- Componentes nuevos vs. reutilizados: nuevo hook `use-incident-map-detail`; se modifica `incident-map-sheet`; se reutilizan `IncidentPhotoViewer`, `PrimaryButton`, `BACKEND_FALLBACK_NOTICE`.
- Estados explícitos: spinner mientras carga el detalle, mensaje de error con botón "Reintentar", fotos o "Sin fotos".

## Tipos y datos mock

| Tipo (src/types/) | Campos y tipos | Relaciones, nulabilidad y valores iniciales |
| --- | --- | --- |
| IncidentSummary (modificado) | `categoryId?`, `category?`, `urbanAssetId?`, `location?: {latitude;longitude} \| null` | opcionales y nullable; `undefined` = contrato antiguo |
| MapIncident (modificado) | se elimina `images` | resto igual |
| MapIncidentDetailState (nuevo) | `isLoading`, `errorMessage`, `images`, `retry` | estado del detalle de la incidencia seleccionada |

- Estrategia de medios: sin cambios (URL picsum en semillas; `file://` en capturas).
- Almacenamiento de esta fase: backend real + mock; el mock se conserva.
- Ciclo de vida: sin persistencia nueva.

## Diseño mínimo

- `fetchMyMapIncidents`: `fetchMyIncidents(..., {fetchAllPages:true})`, filtra con `isUnresolvedIncident`, convierte con la función pura `summaryToMapIncident` los resúmenes con `location`, omite `location === null` y aplica el respaldo N+1 solo a `location === undefined`.
- `useIncidentMapDetail(selectedIncidentId, civicId, token)`: clave = identidad + id + contador de reintentos; bandera `isActive` en el cleanup; datos guardados con la clave a la que pertenecen (patrón de `use-map-incidents.ts`).
- Sin capas especulativas.

## Criterios de aceptación

1. Con el contrato nuevo, cargar el mapa hace una petición por página del listado y 0 peticiones de detalle.
2. Al seleccionar una incidencia se hace una petición de detalle; la hoja muestra carga, error con "Reintentar", fotos o "Sin fotos".
3. `location === null` se omite; `category`/`categoryId`/`urbanAssetId` null no impiden cargar el mapa.
4. Con `location === undefined` (contrato antiguo) el mapa sigue funcionando por el respaldo N+1.
5. 401/403/5xx se propagan; solo la falta de conexión cae al mock con aviso.
6. Una respuesta tardía tras cambiar de selección o de cuenta se descarta; no se muestran datos de otra sesión.
7. Filtros, clustering y recarga con foco siguen funcionando (`map-focus-reload.test.tsx` sin cambios).

## Estrategia de verificación

Tests bajo `src/__tests__/`: `services/incident.service.test.ts` (páginas por cursor, 0 llamadas a detalle contando `fetch`, nulls, respaldo N+1, 401/5xx, mock con categoría y ubicación), `hooks/use-incident-map-detail.test.ts` (carga, error, reintento, respuesta tardía por selección y por cuenta), `components/incident-map-sheet.test.tsx` (4 estados), ajuste de `app/tabs/map-screen.test.tsx` y fixtures con `MapIncident.images`. El frontend solo verifica que la petición se envía y llega; no se depura el backend. Prueba manual con `cp db.example.json db.json` y `pnpm run mock`; Android/iOS pendientes si no hay dispositivo. Resultados reales en [plan.md](./plan.md#confirmación-de-implementación).
