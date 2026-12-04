# 2026-12-04 — Plan de implementación: mapa de toda la ciudadanía

- Desarrollador responsable: pendiente de confirmar.
- Asistente: Codex; modelo exacto no disponible en la sesión.
- Rama: `feat/mapa-incidencias-ciudadania`, basada en origin/dev `756780a`.
- Estado: borrador para revisión; ejecución pendiente de aprobación del diseño.

**Objetivo:** mostrar incidencias de cualquier ciudadano en el mapa móvil mediante la API geográfica existente.

**Arquitectura:** ampliar lectura ciudadana de GET /incidents/map y filtrar antes de agrupar. El móvil consulta la ventana visible y representa directamente puntos y clusters del servidor.

**Stack:** NestJS 12, Prisma 7/PostgreSQL/PostGIS, Expo 58, React Native 0.88, react-native-maps existente; Vitest y Jest. Son versiones declaradas, no instalaciones verificadas.

**Especificación:** [spec.md](spec.md). Este plan es una propuesta solicitada por el usuario, no aprobación del diseño ni autorización para darlo por implementado.

**Ejecución propuesta:** nativa, por el mismo agente, tarea a tarea. Antes de ejecutar, aplicar superpowers:executing-plans y consultar Context7 para las APIs de biblioteca que se utilicen o cambien; cargar supabase-postgres-best-practices antes de modificar SQL. No crear commits ni push sin solicitud.

## Restricciones globales

- Sin nuevas dependencias, migraciones, mapa anónimo ni mapa nuevo en frontend-web.
- Mantener contratos anteriores y ámbitos municipales; únicamente el mapa amplía visibilidad ciudadana.
- Estado activo: reported, validated, rejected, assigned, in_progress, reopened.
- categoryIds: máximo 100 UUID; statuses: máximo 8 estados; since ISO UTC inclusivo.
- Solo pruebas unitarias; no llamadas en vivo, semillas ni aplicación automática de migraciones.
- Documentación y nombres propios nuevos en español; conservar campos y rutas públicos.

## Focos de revisión

- Concurrencia: una respuesta vieja no reemplaza la ventana/filtro/identidad actuales; tarea 2.
- Agregación: filtros antes de contar; no filtrar clusters terminados en cliente; tareas 1 y 2.
- Permisos: acceso global al mapa no habilita detalle/fotos ni amplía ámbitos municipales; tareas 1 y 3.
- Densidad: límite aplicado a elementos y truncated visible; tareas 1 y 3.
- Coordenadas: orden lon/lat, bordes y cluster degenerado/unitario; tareas 1 y 3.

## Preparación

- [x] Leer instrucciones, catálogo HTTP y flujo actual de ambas capas.
- [x] Crear rama aislada desde origin/dev sin mover ni modificar el ADR local del checkout original.
- [ ] Aprobar las decisiones propuestas de spec.md: frontend móvil, estados activos y resumen sin detalle privado.
- [ ] Revisar estado de Git, versiones y baseline al iniciar implementación; consultar documentación actual cuando corresponda.

## Tarea 1: ampliar el contrato geográfico ciudadano

**Modificar:** backend/src/incidents/controllers/mapa-incidencias.controller.ts; services/mapa-incidencias.service.ts; pipes/mapa-incidencias.pipe.ts; types/mapa-incidencias.ts (todos bajo backend/src/incidents/); backend/docs/spec/endpoint/get-incidents-map/README.md.

**Pruebas:** backend/test/incidents/controllers/mapa-incidencias.controller.spec.ts; services/mapa-incidencias.service.spec.ts; pipes/mapa-incidencias.pipe.spec.ts; guards/acceso-incidencias.guard.spec.ts, bajo backend/test/incidents/.

**Interfaces:** conservar consultar(consulta: ConsultaMapaIncidencias, usuario: UsuarioIncidencias): Promise<RespuestaMapaIncidencias> y ambitoMapa(usuario): Prisma.Sql. Añadir a ConsultaMapaIncidencias los opcionales statuses: IncidentStatus[], categoryIds: string[], since: string. Mantener filtros antiguos en filtros y la respuesta actual sin campos nuevos.

- [ ] Añadir casos unitarios: civic vinculado obtiene ámbito global sin condición por autor; sin vínculo lanza 403; roles municipales producen sus ámbitos actuales. Probar metadata del controlador y guard con identidad activa/inactiva.
- [ ] Añadir casos del pipe: listas válidas normalizadas, duplicados, vacío, UUID inválido, incompatibilidades, límites 8/9 y 100/101, timestamp imposible/no canónico y since incompatible con to. Afirmar 400 para inválidos.
- [ ] Añadir casos del servicio con doble SQL: estados/categorías/since forman condiciones parametrizadas previas al agrupamiento; dos autores incluidos; puntos y clusters, limit+1, vacío, 503 y ausencia de campos privados. Reutilizar las comprobaciones espaciales existentes de bordes/bbox.
- [ ] Ejecutar desde backend: pnpm exec vitest run test/incidents/services/mapa-incidencias.service.spec.ts test/incidents/pipes/mapa-incidencias.pipe.spec.ts test/incidents/controllers/mapa-incidencias.controller.spec.ts test/incidents/guards/acceso-incidencias.guard.spec.ts. Registrar los fallos nuevos antes de implementar.
- [ ] Implementar la ampliación mínima, con filtros antes de agrupar; conservar guard e identidades existentes y consultas de los demás roles.
- [ ] Repetir las unitarias anteriores; exigir éxito. Actualizar Swagger y ficha HTTP con permisos y parámetros reales.

## Tarea 2: consultar ventanas desde el móvil

**Modificar:** frontend-mobile/src/services/incident.service.ts; src/hooks/use-map-incidents.ts; src/types/incident-map.ts; src/hooks/use-incident-map-filters.ts; src/app/(tabs)/map.tsx, bajo frontend-mobile/.

**Pruebas:** frontend-mobile/src/__tests__/services/incident.service.test.ts; hooks/use-map-incidents.test.ts; hooks/use-incident-map-filters.test.ts; app/tabs/map-focus-reload.test.tsx.

**Interfaces:** crear tipos ConsultaMapa { bbox: [number, number, number, number]; zoom: number; limit?: number; statuses?: IncidentStatus[]; categoryIds?: string[]; since?: string } y RespuestaMapa con la unión punto/cluster y campos de backend. Crear fetchMapIncidents(consulta: ConsultaMapa, token: AuthToken | null): Promise<{ mapa: RespuestaMapa; source: IncidentSource }>. Adaptar useMapIncidents(civicId: string | null, token: AuthToken | null, consulta: ConsultaMapa) para devolver mapa, isLoading, errorMessage, backendFallbackNotice y reload. civicId sirve para identidad, no para filtrar la consulta.

- [ ] Escribir pruebas: URL sin civicId, codificación correcta, autenticación, sin llamadas de detalle por punto, 401/403 sin mock, 503 como error. El mock lee autores distintos y devuelve una respuesta coherente sin mezclar fuentes.
- [ ] Probar con temporizadores falsos espera de 250 ms, descarte de respuestas fuera de orden, limpieza al cambiar cuenta, filtro, ventana o logout, recarga al foco y reintento. since permanece fijo por carga y mantiene el corte inclusivo exacto de 7/30/90 días.
- [ ] Ejecutar desde frontend-mobile: pnpm test -- --runInBand src/__tests__/services/incident.service.test.ts src/__tests__/hooks/use-map-incidents.test.ts src/__tests__/hooks/use-incident-map-filters.test.ts src/__tests__/app/tabs/map-focus-reload.test.tsx. Registrar fallos esperados.
- [ ] Implementar consulta de ventana, filtros antes de cargar y control de solicitudes. Dejar fetchMyIncidents y fetchIncidentById con sus contratos privados. Conservar helpers anteriores solo si mantienen consumidores.
- [ ] Repetir las pruebas y exigir éxito.

## Tarea 3: representar la respuesta y selección permitida

**Modificar:** frontend-mobile/src/components/incident-map.tsx; incident-map.web.tsx; incident-cluster-marker.tsx; incident-map-sheet.tsx, bajo la misma carpeta; frontend-mobile/src/app/(tabs)/map.tsx; frontend-mobile/src/types/incident-map.ts. Reutilizar conversiones en frontend-mobile/src/utils/map/incident-clusters.ts sin reescribir todo el módulo.

**Pruebas:** frontend-mobile/src/__tests__/components/incident-map.test.tsx; incident-map.web.test.tsx; incident-cluster-marker.test.tsx; incident-map-sheet.test.tsx, bajo la misma carpeta; frontend-mobile/src/__tests__/app/tabs/map-screen.test.tsx.

**Interfaces:** IncidentMap recibe mapa: RespuestaMapa, onViewportChange({ bbox, zoom }): void, onSelectIncident(punto): void y focusCoordinates existente. IncidentClusterMarker recibe el tipo de cluster del servidor (id string, bbox incluido); el flujo mock se adapta al mismo tipo. IncidentMapSheet recibe un punto, sin civicId ni fotos. Resolver categoría mediante el catálogo ya cargado.

- [ ] Escribir pruebas: dos puntos de autores distintos se muestran sin información de autor; clusters del servidor no se reagrupan; id string no pasa a Supercluster; cluster unitario y bbox degenerado acercan; bbox usa lon/lat y bordes válidos.
- [ ] Probar selección con título/estado/categoría; sin Ver detalle ni peticiones de fotos; selección se limpia al cambiar consulta. Probar los textos exactos de vacío y truncated de la especificación, error con reintento, y aviso web existente.
- [ ] Ejecutar desde frontend-mobile: pnpm test -- --runInBand src/__tests__/components/incident-map.test.tsx src/__tests__/components/incident-map.web.test.tsx src/__tests__/components/incident-cluster-marker.test.tsx src/__tests__/components/incident-map-sheet.test.tsx src/__tests__/app/tabs/map-screen.test.tsx. Registrar fallos nuevos.
- [ ] Implementar representación directa, notificación de ventana al finalizar movimiento, navegación de clusters y resumen. No reconstruir un mapa web ni ampliar detalle privado.
- [ ] Repetir pruebas; revisar compatibilidad de props en todos los consumidores y mocks.

## Comprobaciones finales

| Desde | Comando | Resultado real |
| --- | --- | --- |
| backend | pnpm test | Pendiente de implementación |
| backend | pnpm run build | Pendiente de implementación |
| backend | pnpm run lint | Pendiente de implementación |
| frontend-mobile | pnpm test -- --runInBand | Pendiente de implementación |
| frontend-mobile | pnpm run typecheck | Pendiente de implementación |
| frontend-mobile | pnpm run lint | Pendiente de implementación |
| raíz | git diff --check y git diff --no-index --check sobre cada documento nuevo | Sin errores de whitespace; rutas y rama comprobadas el 2026-12-04 |

- [ ] Revisar cobertura de los siete criterios del spec y registrar evidencia aquí.
- [ ] Revisar catálogo HTTP y documentos; no presentar la propuesta como endpoint activo.
- [ ] Comprobar ausencia de cambios ajenos, nuevas dependencias y escrituras externas.

## Confirmación de implementación

Estado: solo especificación y plan preparados; funcionalidad todavía no implementada. La aprobación de estas decisiones sigue pendiente. No se ejecutaron pruebas de producto, compilaciones ni servicios durante la redacción. El usuario solicitó publicar la rama con estos documentos para revisarlos desde otro dispositivo; la implementación sigue pendiente.

La rama se creó en un worktree administrado separado porque el checkout original contiene un cambio local en docs/adr/0003-backend-stack.md que impide cambiar a origin/dev sin conflicto. Ese cambio permanece intacto.
