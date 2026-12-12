# 2026-12-04 — Plan de implementación: acceso ciudadano al mapa global

- Desarrollador responsable: pendiente de confirmar.
- Asistente: Codex; modelo exacto no disponible en la sesión.
- Rama: feat/mapa-incidencias-ciudadania, basada en origin/dev 756780a.
- Estado: backend implementado y verificado mediante build, lint, unitarias y revisión independiente. Migración frontend fuera de alcance.

**Objetivo:** habilitar en backend la consulta ciudadana de incidencias de cualquier autor mediante GET /incidents/map.

**Arquitectura:** reutilizar el endpoint y su consulta geográfica; ampliar roles del controlador y el ámbito civic del servicio. Conservar formato y ámbitos municipales; extender filtros opcionales para respetar la selección móvil antes del agrupamiento.

**Stack:** NestJS 12, Prisma 7/PostgreSQL/PostGIS y Vitest, según las versiones declaradas del repositorio.

**Especificación:** [spec.md](spec.md). La [guía de migración futura](spec.md#migración-futura-del-frontend-documentación-para-una-issue-posterior) documenta consumidores, filtros, clusters, permisos, rollout y criterios para una issue posterior; no autoriza modificar frontend en este plan.

**Ejecución propuesta:** nativa, por el mismo agente. Aplicar superpowers:executing-plans al implementar. Consultar Context7 antes de usar APIs o comandos dependientes de bibliotecas. Cargar supabase-postgres-best-practices antes de modificar SQL para los filtros.

## Restricciones globales

- No modificar ningún archivo de frontend-mobile ni frontend-web, incluidos pruebas, mocks y configuración.
- Mantener parámetros y respuestas actuales; añadir statuses (1 a 8 estados), categoryIds (1 a 100 UUID) y since (ISO UTC inclusivo) como opcionales.
- No aplicar filtros automáticos por estado ni por autor.
- Mantener ámbitos municipales y permisos de listado, detalle, fotos, historial y escritura.
- Sin dependencias nuevas, cambios de esquema, migraciones, semillas, despliegue ni llamadas a servicios en vivo.
- Solo pruebas unitarias backend; documentación nueva en español.

## Focos de revisión

- Perfil ausente: civic sin ciudadanoId falla también al invocar el servicio directamente.
- Roles mixtos: un rol municipal con perfil ciudadano conserva su ámbito municipal.
- Autoría: el ámbito civic no añade condición por autor antes de puntos o clusters.
- Contrato: parámetros y recursos existentes se conservan; extensiones opcionales se validan y no reinterpretan parámetros antiguos.
- Datos privados: el mapa no incluye campos adicionales ni amplía permisos de otras rutas.

## Preparación

- [x] Leer flujo existente, instrucciones y ficha HTTP.
- [x] Crear rama aislada desde origin/dev preservando el cambio local del checkout original.
- [x] Revisar spec y plan para limitar el trabajo al backend según la última instrucción del usuario.
- [x] Revisar aprobación del diseño y estado de Git antes de implementar.
- [x] Comprobar versiones y baseline backend; distinguir fallos previos del cambio solicitado.

## Tarea 1: habilitar lectura ciudadana sin cambiar el recurso

**Modificar:**

- backend/src/incidents/controllers/mapa-incidencias.controller.ts: metadata de acceso y descripciones Swagger.
- backend/src/incidents/services/mapa-incidencias.service.ts: caso civic en ambitoMapa.
- backend/test/incidents/controllers/mapa-incidencias.controller.spec.ts: acceso declarado y delegación existentes.
- backend/test/incidents/services/mapa-incidencias.service.spec.ts: ámbito ciudadano y regresiones municipales.
- backend/test/incidents/guards/acceso-incidencias.guard.spec.ts: añadir casos solo si la cobertura actual no demuestra identidad/vínculo y rol municipal con perfil ciudadano.
- backend/docs/spec/endpoint/get-incidents-map/README.md: documentar el nuevo permiso al implementar.
- spec.md y plan.md en esta carpeta: decisiones y resultados reales.

**Interfaces:** conservar ambitoMapa(usuario: UsuarioIncidencias): Prisma.Sql y consultar(consulta: ConsultaMapaIncidencias, usuario: UsuarioIncidencias): Promise<RespuestaMapaIncidencias>. Mantener RespuestaMapaIncidencias. El ámbito civic válido devuelve TRUE mediante el patrón existente; sin ciudadanoId lanza ForbiddenException. La tarea 2 amplía únicamente el tipo de consulta.

**Criterios cubiertos:** 1 a 6 del spec.

- [x] Añadir prueba de metadata: civic figura entre los roles permitidos y los demás roles permanecen.
- [x] Añadir pruebas de ambitoMapa: civic vinculado devuelve ámbito global sin condición por autor; ciudadanoId null o vacío devuelve 403; cada rol municipal conserva su condición actual aun con perfil ciudadano.
- [x] Añadir prueba de consultar con doble de Prisma: respuesta con dos puntos de autores distintos se conserva sin filtrar por el solicitante; la consulta no contiene restricción de autor. Probar también el ámbito global en modo clusters. Los autores son contexto del fixture, no campos de respuesta.
- [x] Comprobar o completar pruebas del guard: identidad inexistente/inactiva, perfil ausente y perfil válido. No cambiar el guard compartido si el comportamiento actual ya es correcto.
- [x] Ejecutar desde backend: pnpm exec vitest run test/incidents/controllers/mapa-incidencias.controller.spec.ts test/incidents/services/mapa-incidencias.service.spec.ts test/incidents/guards/acceso-incidencias.guard.spec.ts. Registrar los nuevos fallos antes de implementar.
- [x] Añadir civic a la metadata; implementar únicamente su caso de ámbito con comprobación explícita de vínculo. Conservar los demás casos y la consulta geográfica.
- [x] Repetir las unitarias anteriores; exigir éxito. Reutilizar pruebas de pipe, límites, vacío, 503 y campos de respuesta como regresión; añadir cobertura únicamente si falta.
- [x] Confirmar que los parámetros antiguos mantienen sus valores por defecto y validaciones; la tarea 2 cubre las extensiones opcionales.
- [x] Ejecutar las pruebas existentes de listado, detalle y fotos con acceso ajeno; mantener sus resultados esperados. No ampliar permisos para hacer pasar pruebas.
- [x] Actualizar Swagger y ficha HTTP: civic vinculado lee todos los autores dentro de ventana/filtros; los roles municipales y las demás rutas conservan sus permisos. Eliminar únicamente la afirmación obsoleta de que civic siempre recibe 403.

## Tarea 2: preservar filtros móviles desde el backend

**Modificar:** backend/src/incidents/pipes/mapa-incidencias.pipe.ts; backend/src/incidents/types/mapa-incidencias.ts; backend/src/incidents/services/mapa-incidencias.service.ts; backend/src/incidents/controllers/mapa-incidencias.controller.ts (Swagger); backend/test/incidents/pipes/mapa-incidencias.pipe.spec.ts; backend/test/incidents/services/mapa-incidencias.service.spec.ts; backend/docs/spec/endpoint/get-incidents-map/README.md.

**Interfaces:** añadir a ConsultaMapaIncidencias statuses?: IncidentStatus[], categoryIds?: string[], since?: string; conservar filtros antiguos y RespuestaMapaIncidencias. Consumir el acceso ciudadano de la tarea 1 sin cambiar ámbitos.

**Criterio cubierto:** 4, conservando 1 a 3 y 5 a 6.

- [x] Añadir casos del pipe: listas válidas, normalización, límites 8/9 y 100/101, duplicados, valores vacíos o inválidos, fechas imposibles/no canónicas, entradas repetidas/anidadas y pares status/statuses, categoryId/categoryIds y from/since. Afirmar 400 para entradas rechazadas según el spec; comprobar since/to válido y vacío.
- [x] Añadir pruebas del servicio con doble SQL: estados y categorías se combinan por OR dentro de cada lista, dimensiones por AND, since es inclusivo y las tres condiciones se aplican antes del GROUP BY y LIMIT. Verificar los parámetros reales del SQL construido, no solo el resultado prefabricado del doble.
- [x] Cubrir el instante límite exacto de una ventana de 7 días y la diferencia frente a from a medianoche; comprobar que omitir los nuevos filtros conserva la consulta anterior y que los conteos de clusters usan las mismas condiciones que los puntos. Las pruebas son unitarias de construcción de consulta, no evidencia de ejecución real de PostGIS.
- [x] Ejecutar desde backend: pnpm exec vitest run test/incidents/pipes/mapa-incidencias.pipe.spec.ts test/incidents/services/mapa-incidencias.service.spec.ts. Registrar los nuevos fallos antes de implementar.
- [x] Extender tipo y pipe; añadir condiciones parametrizadas al servicio antes de agrupar. Mantener filtros antiguos y validación existente. No introducir filtros automáticos por estado.
- [x] Repetir las unitarias y exigir éxito; documentar formatos, ejemplos, pares excluyentes y compatibilidad hacia atrás en Swagger y ficha HTTP.

## Comprobaciones finales

| Desde | Comando o revisión | Resultado real |
| --- | --- | --- |
| backend | pnpm test | 34 suites, 481 pruebas correctas (431 en la línea base) |
| backend | pnpm run build | Correcto; genera cliente Prisma 7.10.1 y compila sin modificar esquema |
| backend | pnpm run lint | Exit 0, sin advertencias nuevas; permanecen dos previas en auth.service.spec.ts y dev-seed.service.spec.ts |
| raíz | git diff --check | Revisión documental sin errores el 2026-12-04 |
| raíz | git diff --name-only y git diff --cached --name-only | Solo backend: código, pruebas y documentación; ningún archivo de frontend |

- [x] Registrar la evidencia de cada criterio de aceptación en este plan al implementar.
- [x] Verificar que todas las rutas modificadas pertenecen al backend y que no cambió ningún archivo de frontend.
- [x] Confirmar que no hay cambios de contrato adicionales, dependencias ni escrituras a servicios externos.
- Migración frontend: fuera del alcance de esta ejecución por instrucción expresa del usuario. La guía previa permanece como referencia; no se crea issue ni se ejecutan tareas de migración.

## Confirmación de implementación

Estado: implementado y verificado en backend mediante build, lint y 481 unitarias correctas; revisión independiente aprobada sin hallazgos críticos, importantes ni menores. No se conectó PostgreSQL/PostGIS, no se ejecutaron migraciones, semillas ni servicios, y no se desplegó la aplicación. La migración frontend queda fuera de esta ejecución; no se crea su issue.

## Registro de ejecución — 2026-12-04

- Base de ejecución: commit 7d30fe0. Línea base: pnpm run build correcto y pnpm test con 34 suites / 431 pruebas correctas.
- Tarea 1: RED con 4 fallos esperados de acceso ciudadano; GREEN con 39 pruebas correctas en controlador, servicio y guard. Se añadió civic a metadata y un caso explícito con perfil vinculado en ambitoMapa. Guard compartido sin cambios.
- Tarea 2: RED con 6 fallos esperados de extensiones aún no admitidas/aplicadas; GREEN con 86 pruebas correctas de pipe y servicio. Las entradas inválidas se prueban con BadRequestException; SQL comprueba valores enlazados, casts, pertenencia a listas, corte inclusivo exacto y condiciones previas a GROUP BY/LIMIT.
- Revisión independiente de la implementación: aprobada sin hallazgos. Revisión estática y unitarias de SQL; la ejecución real PostGIS y la integración móvil quedan fuera de evaluación y alcance. No se realizó una migración frontend ni se creó su issue.
- Comprobación completa: build correcto; 34 suites / 481 pruebas correctas. Los mensajes de errores y migraciones de las unitarias proceden de dobles de prueba, no de servicios reales.
- Decisión: se reutilizan las APIs Prisma.sql y Prisma.join existentes y verificadas en el cliente instalado 7.10.1. Context7 no tenía esa versión y devolvió documentación de Prisma 8; no se migró a sus APIs ni se cambiaron dependencias.
- Decisión: el seguimiento de ejecución se registra en este plan conforme a backend/AGENTS.md, sin archivos de tareas o informes versionados separados. Salidas de pruebas temporales en .superpowers/, ignorado por Git.

| Criterio del spec | Evidencia unitaria y de alcance | Resultado |
| --- | --- | --- |
| 1: lectura global ciudadana | mapa-incidencias.service.spec.ts: dos identidades generan el mismo ámbito global y respuesta en zoom 12/16, sin condición por autor | Cumplido por construcción SQL; no prueba de DB real |
| 2: vínculo e identidad | pruebas de guard existentes/completadas y servicio con ciudadanoId null/vacío; JWT sigue siendo obligatorio en metadata | Cumplido |
| 3: roles municipales | ámbitos department/team/technician comprobados con perfil ciudadano y guard conserva rol municipal | Cumplido |
| 4: filtros y compatibilidad | pipe: CSV, límites, duplicados, exclusiones y since/to; servicio: SQL parametrizado con filtros antes de agregar; suite de filtros anteriores | Cumplido por unitarias |
| 5: permisos privados | suite completa, incluidas pruebas existentes de listado, detalle, fotos y mutaciones; proyección SQL sin campos privados nuevos | Cumplido |
| 6: documentación y alcance | ficha GET /incidents/map y Swagger actualizados; diff limitado a backend | Cumplido |

El checkout original y su modificación local de docs/adr/0003-backend-stack.md permanecen fuera del trabajo.
