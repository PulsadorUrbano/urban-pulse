# 2026-12-04 — Especificación: acceso ciudadano al mapa global de incidencias

- Desarrollador responsable: pendiente de confirmar.
- Asistente: Codex; modelo exacto no disponible en la sesión.
- Rama: `feat/mapa-incidencias-ciudadania`.
- Base verificada: `origin/dev`, `756780a2d24c12d676598dd043b2ac1c36ba1d76`.
- Estado: implementación backend autorizada y realizada el 2026-12-04; evidencia en el plan. Migración frontend fuera de esta ejecución.
- Plan: [plan.md](plan.md).

## Objetivo y alcance

Permitir que una persona autenticada con rol civic y perfil ciudadano vinculado consulte incidencias de cualquier ciudadano mediante GET /incidents/map, dentro de la ventana visible y los filtros existentes. La autoría no restringe esta lectura geográfica.

La última instrucción del usuario limita el plan al backend. No modificar ningún archivo de frontend-mobile ni frontend-web, incluidos componentes, servicios, hooks, tipos, mocks, pruebas, configuración y dependencias. Esta entrega no conecta el mapa móvil a la API; el frontend actual seguirá consultando sus incidencias propias hasta una integración independiente.

Propuesta: ampliar la política de lectura del mapa y añadir filtros opcionales que permitan conservar el comportamiento móvil al consumir esta API en el futuro. Mantener los parámetros, valores por defecto y recursos existentes. Sin filtros de estado se conservan todos los estados; no aplicar una exclusión automática de resolved o closed.

Fuera de alcance: toda modificación de frontend, API nueva, cambios en listado personal o detalle, permisos de fotos o escritura, datos adicionales de respuesta, filtros distintos de los descritos aquí, dependencias, esquema, migraciones y despliegue.

## Contexto verificado y alternativas

GET /incidents/map ya está implementado en backend/src/incidents/controllers/mapa-incidencias.controller.ts y services/mapa-incidencias.service.ts. Antes del cambio, la metadata del controlador no admitía civic y ambitoMapa no definía ese caso. La implementación amplía ambos puntos; cambiar solo uno no bastaba.

El endpoint usa pipes/mapa-incidencias.pipe.ts y types/mapa-incidencias.ts, bajo backend/src/incidents/. Devuelve puntos desde zoom 16 y clusters debajo de 16. PostgreSQL/PostGIS filtra por ámbito y ventana antes de agrupar. Reutilizar ese flujo, sin duplicar la API.

El frontend móvil actual usa fetchMyMapIncidents(civicId, token) y agrupación local. Su forma de datos y su flujo no equivalen a los del endpoint geográfico. Esta diferencia se documenta como limitación, sin introducir tareas de adaptación de frontend.

Alternativas consideradas:

1. Ampliar GET /incidents y GET /incidents/:id: cambia contratos privados y datos expuestos innecesariamente. Descartada.
2. Crear otra API ciudadana: duplica consultas y agrupación existentes. Descartada.
3. Ampliar únicamente el acceso a GET /incidents/map: recomendada por ser el cambio mínimo que habilita la lectura solicitada en backend.

## Contrato HTTP: diferencia exacta

La política de acceso cambia para civic: antes devolvía 403; ahora devuelve 200 con incidencias de cualquier autor si la identidad está activa, el perfil ciudadano está vinculado y la consulta es válida. No convierte el endpoint en público anónimo. Además se añaden tres filtros opcionales; las peticiones existentes mantienen su significado.

| Parte | Comportamiento que se conserva |
| --- | --- |
| Método y ruta | GET /incidents/map, sin cuerpo. |
| Obligatorios | bbox=minLon,minLat,maxLon,maxLat; zoom entre 0 y 22. |
| Opcionales | limit, status, priority, categoryId, from y to. |
| Límite | 500 por defecto; entero de 1 a 1000, aplicado a elementos. |
| Filtros | status único, categoryId único y fechas calendario AAAA-MM-DD. Todos por intersección. |
| Consulta inválida | 400 por parámetros desconocidos, repetidos, anidados, vacíos, nulos o fuera del contrato actual. |
| Respuesta | { mode, items, limit, truncated }; sin paginación por cursor. |
| Agrupación | zoom < 16: clusters; zoom >= 16: puntos; orden existente. |
| Identidad | JWT obligatorio fuera de la excepción local de desarrollo existente. |
| Almacenamiento | Lectura PostgreSQL/PostGIS; 503 si la consulta falla. |

Puntos: type, id, title, status, priority, categoryId, latitude, longitude, createdAt. Clusters: type, id de cadena, latitude, longitude, count, bbox. No añadir civicId, descripción, fotos, dirección, asignación ni auditoría. Sin resultados: items vacío y truncated false. truncated true sigue indicando que hay elementos omitidos; no significa un resultado completo.

Ejemplo ilustrativo: GET /incidents/map?bbox=-4.5,36.6,-4.3,36.8&zoom=17&limit=500. Con un ciudadano vinculado debe devolver puntos de cualquier autor dentro de esa ventana; añadir status=validated mantiene el filtro único actual.

### Identidad y permisos

Añadir civic a rolesIncidencias en el controlador. En ambitoMapa, admitir civic únicamente con usuario.ciudadanoId no vacío y devolver el mismo ámbito global de lectura geográfica que usa administración, sin filtrar por civicId. Una llamada directa al servicio con civic sin perfil también debe fallar con 403.

Conservar los ámbitos de admin, administrative, analyst, department, team y technician, así como el comportamiento de usuarios con rol municipal y perfil ciudadano. Su rol municipal no se transforma en civic para eludir restricciones. Mantener la excepción DEV_MODE existente sin ampliarla.

401: JWT inválido o ausente, identidad inexistente o inactiva. 403: ciudadano sin perfil o rol/ámbito no autorizado. La lectura global del mapa no concede lectura del detalle privado, fotos, historial, listado global ni mutaciones ajenas.

## Filtros móviles y compatibilidad

El backend puede respetar los filtros móviles sin modificar archivos del frontend en este plan. Preparar esa capacidad no conecta automáticamente el cliente existente. El consumidor futuro debe enviar los filtros al endpoint antes del agrupamiento.

| Extensión opcional | Motivo y semántica | Validación |
| --- | --- | --- |
| statuses | Seleccionar varios estados mediante OR, incluidos los seis que el móvil considera activos: reported, validated, rejected, assigned, in_progress, reopened. | CSV de 1 a 8 estados válidos únicos, sin vacíos. |
| categoryIds | Conservar selección múltiple: incluir incidencias de cualquiera de las categorías elegidas. | CSV de 1 a 100 UUID únicos, normalizados a minúsculas. |
| since | Conservar ventanas móviles exactas de 7/30/90 días, con corte inclusivo en el instante calculado por el cliente; all omite el parámetro. | ISO UTC canónico AAAA-MM-DDTHH:mm:ss.sssZ, fecha real y finita. |

Aplicar estos filtros mediante SQL parametrizado antes de contar, agrupar y limitar. Combinar dimensiones por AND; dentro de statuses y categoryIds, por OR. Los clusters no contienen fechas, categorías ni miembros individuales suficientes para reproducir estos filtros después de agrupar. Un cluster de 20 incidencias podría contener solo 3 de la categoría seleccionada; ocultarlo o conservar el contador 20 produciría resultados incorrectos.

Mantener status, categoryId y from con su semántica actual. Para evitar dos representaciones de una misma dimensión en una petición, se propone rechazar con 400 status junto con statuses, categoryId junto con categoryIds, y from junto con since. Es una elección de contrato, no una incompatibilidad técnica: también se podría definir intersección o precedencia. Rechazar evita ignorar silenciosamente un filtro y reduce casos ambiguos. since puede combinarse con to si since es anterior al inicio UTC del día siguiente a to; si no, devolver 400. Mantener validaciones de parámetros repetidos, anidados, vacíos y null.

Las extensiones son compatibles hacia atrás: los clientes actuales no necesitan enviarlas y conservan sus respuestas. Las versiones anteriores del backend las rechazan por desconocidas, de modo que un cliente que empiece a utilizarlas necesita la versión ampliada. Esto exige desplegar primero backend y después integrar el cliente; no convierte la extensión en una ruptura para clientes antiguos.

from no equivale exactamente a since. A las 15:30 UTC, últimos 7 días significa desde las 15:30 de hace siete días; from solo acepta una fecha y comienza a las 00:00 UTC, por lo que incluye 15 horas y 30 minutos adicionales. Mantener ambas formas permite respetar el móvil sin reinterpretar el filtro calendario existente.

La ampliación de permisos modifica deliberadamente la política de seguridad, pero conserva formato y ámbito de las peticiones municipales existentes. Ninguna petición municipal previamente válida debe dejar de serlo.

El frontend actual espera incidencias para agrupar localmente, mientras la API devuelve un sobre con puntos o clusters según zoom, ids de cluster de cadena y resultados limitados por ventana. No son recursos intercambiables directamente. Esto explica por qué habilitar permisos y filtros en backend no hace aparecer automáticamente incidencias ajenas en la aplicación actual. La integración no forma parte de este plan.

## Modelos y diseño mínimo

Reutilizar Incident e IncidentLocation y sus tipos Prisma; no cambiar entidades, relaciones, nulabilidad, valores iniciales, esquema ni almacenamiento. No ejecutar migraciones, semillas ni servicios. La migración espacial existente debe estar aplicada en el entorno que use la API; su presencia en Git no acredita ese estado.

Modificar el controlador, el caso civic de ambitoMapa, el pipe, el tipo de consulta y las condiciones de filtrado del servicio. Reutilizar guards actuales y verificar que cargan identidad activa y perfil vinculado. El servicio conserva consultar(consulta: ConsultaMapaIncidencias, usuario: UsuarioIncidencias): Promise<RespuestaMapaIncidencias>. Conservar los tipos de respuesta y la agrupación espacial; extender ConsultaMapaIncidencias con statuses?: IncidentStatus[], categoryIds?: string[] y since?: string. El pipe valida y normaliza estos opcionales y el servicio los aplica antes de agrupar. No añadir capas ni dependencias.

## Criterios de aceptación

1. Ciudadanos vinculados A y B pueden consultar el mismo mapa con incidencias de ambos, sin filtro por autor.
2. civic sin vínculo no accede, tanto por guard como por llamada directa al servicio; identidad inválida o inactiva conserva 401.
3. Roles municipales conservan sus ámbitos, incluso cuando también tienen perfil ciudadano.
4. Peticiones anteriores conservan validaciones, filtros, agrupación, límites y forma de respuesta. Los opcionales statuses, categoryIds y since respetan filtros móviles antes de agrupar, con OR dentro de listas y AND entre dimensiones; entradas inválidas o pares excluyentes devuelven 400.
5. Detalle, fotos, listado general e historial ajenos y mutaciones conservan sus permisos actuales; el mapa no añade datos privados.
6. Documentación del endpoint y pruebas reflejan la ampliación; ningún archivo de frontend cambia.

## Verificación

Solo unitarias backend con dobles existentes: controlador, guard y servicio. Las pruebas del pipe y de permisos privados se reutilizan para detectar regresiones sin reescribirlas innecesariamente. Unitarias de SQL verifican construcción y parámetros con dobles; no equivalen a una ejecución real de PostGIS.

Al implementar: pnpm test, pnpm run build y pnpm run lint desde backend; git diff --check y comprobación de rutas modificadas desde raíz. Para esta revisión documental: comprobar coherencia, enlaces, diff y alcance sin ejecutar servicios ni pruebas de producto.

Referencia actual: [GET /incidents/map](../../endpoint/get-incidents-map/README.md). La ficha se ha actualizado con el acceso ciudadano y los filtros implementados; el plan distingue verificación unitaria y despliegue.

## Migración futura del frontend: documentación para una issue posterior

Estado: guía de seguimiento, no tarea ejecutable de este plan backend. El usuario indica que se creará una issue una vez implementado el backend. No crear la issue ahora, ni modificar archivos del frontend como parte de esta entrega. Antes de abrirla, ajustar esta guía al contrato realmente implementado y a su evidencia de verificación. Las rutas siguientes identifican consumidores futuros, no archivos autorizados para modificar en este plan.

### Por qué hace falta una migración

El flujo móvil actual parte de fetchMyMapIncidents(civicId, token), recibe una lista de MapIncident, aplica filtros locales y agrupa con Supercluster. La API geográfica recibe ventana y zoom y devuelve { mode, items, limit, truncated }. Sus items son puntos o clusters ya calculados en servidor. Cambiar únicamente la URL no adapta ni la carga por ventana, ni los filtros, ni la representación de clusters, ni la selección con detalle privado.

### Mapa de adaptación futura

| Consumidor actual | Adaptación que deberá describir la issue |
| --- | --- |
| frontend-mobile/src/services/incident.service.ts | Añadir consumo autenticado de GET /incidents/map por bbox/zoom y filtros. Mantener fetchMyIncidents y fetchIncidentById para sus usos privados. No enviar civicId al endpoint del mapa ni descargar todas las páginas del listado para construir el mapa global. |
| frontend-mobile/src/types/incident-map.ts | Representar el sobre real y la unión discriminada point/cluster. Los puntos tienen categoryId pero no nombre de categoría ni fotos; los clusters tienen id string y bbox. No convertir un cluster en una incidencia ficticia. |
| frontend-mobile/src/hooks/use-map-incidents.ts | Consultar ventana/filtros, recargar al foco y reintentar. Mantener aislamiento por identidad/token y descartar respuestas antiguas. No usar la identidad como filtro por autor. |
| frontend-mobile/src/hooks/use-incident-map-filters.ts | Conservar estado y controles de filtros, pero convertirlos en consulta antes de pedir clusters. No aplicar filtros locales a clusters ya agregados. |
| frontend-mobile/src/components/incident-map.tsx | Notificar ventana/zoom, dibujar directamente puntos y clusters del servidor y acercar con bbox. No pasar clusters del servidor al índice Supercluster. |
| frontend-mobile/src/components/incident-cluster-marker.tsx | Aceptar identidad string y contador del servidor; conservar accesibilidad. No llamar a getClusterExpansionZoom con ese id. |
| frontend-mobile/src/app/(tabs)/map.tsx | Coordinar ventana, filtros, consulta, selección, vacío y truncamiento sin introducir bucles entre render y carga. |
| frontend-mobile/src/components/incident-map-sheet.tsx y src/hooks/use-incident-map-detail.ts | Evitar cargar detalle/fotos privados para cualquier punto ajeno. Resolver nombre de categoría con el catálogo existente; ausencia de permiso no significa Sin fotos. |
| frontend-mobile/src/components/incident-map.web.tsx | Conservar el aviso actual; no introducir mapa web dentro de esta migración sin ampliar explícitamente su alcance. |

### Correspondencia exacta de filtros

- Estado: enviar statuses=reported,validated,rejected,assigned,in_progress,reopened para conservar el comportamiento actual del móvil, que solo excluye resolved y closed. No sustituirlo por status=validated ni excluir rejected sin una decisión de producto explícita.
- Categorías: selección vacía omite categoryIds; varias categorías se envían como CSV de UUID únicos, con OR entre ellas. Respetar máximo 100; no truncar silenciosamente una selección mayor.
- Antigüedad: all omite since. Para 7d, 30d y 90d, calcular referencia - días * 86400000 y serializar en ISO UTC canónico, inclusivo. No usar from para simular una ventana exacta.
- Referencia temporal: el hook actual fija now al montar, salvo que lo reciba explícitamente. Para conservar exactamente ese comportamiento, reutilizar la referencia del montaje durante la sesión de pantalla. Recalcular en cada foco o recarga sería un cambio de comportamiento que la issue debe aprobar explícitamente; nunca recalcular en cada render.
- No enviar simultáneamente status/statuses, categoryId/categoryIds o from/since. Evitar mandar listas vacías como cadenas vacías. Backend combina dimensiones por AND y elementos de cada lista por OR.

### Ventana, agrupación y selección

Usar bbox en orden [minLon, minLat, maxLon, maxLat], con rangos y mínimos estrictamente menores que máximos según el contrato. La primera consulta usa la región inicial de Málaga. Reutilizar la conversión existente de región y zoom, comprobando sus límites. Una ventana cruzando el antimeridiano no está soportada por la API; no enviar límites invertidos ni presentar la respuesta como cobertura mundial.

Solicitar al terminar el movimiento; se propone agrupar cambios rápidos de ventana/filtros durante 250 ms. La clave de solicitud incluye identidad, token, ventana, zoom y filtros normalizados. Cambiar cuenta o cerrar sesión limpia datos y selección inmediatamente; una respuesta tardía no puede restaurarlos. Cambiar filtro o ventana no debe presentar resultados anteriores como actuales. Reintento de la misma consulta puede conservar datos con aviso explícito.

Con zoom menor que 16, representar clusters devueltos; desde 16, puntos. Pulsar cluster ajusta su bbox y vuelve a consultar. Para bbox unitario o degenerado, centrar y aumentar zoom al menos un nivel, hasta obtener puntos. Incluso una incidencia sola puede llegar como cluster. No mezclar recuentos del servidor con una segunda agrupación local.

La respuesta no acredita propiedad: no contiene civicId. Propuesta mínima para esta futura integración: el sheet global muestra solo título, estado y categoría, sin lanzar useIncidentMapDetail ni ofrecer Ver detalle desde ese flujo. Conservar detalle/fotos propios desde Mis incidencias. Mantener esas acciones dentro del mapa exigiría una fuente autorizada de propiedad o un contrato adicional; no inferirla del id ni probar acceso mediante solicitudes a detalles ajenos. Esta decisión visual debe confirmarse al preparar la issue.

### Errores, límites y despliegue

- items vacío y truncated false: estado vacío, por ejemplo «No hay incidencias que coincidan en esta zona».
- truncated true: aviso «Hay más incidencias. Acerca el mapa o aplica filtros.» No hay cursor ni garantía de conjunto completo. No sumar los elementos recibidos como total global.
- 400: error de consulta/contrato; no convertirlo en vacío. 401: gestionar sesión; 403: acceso no permitido; 503: error recuperable con reintento.
- No recurrir al mock ni al listado propio tras 401/403 para simular que funcionó el mapa global. No mezclar fuentes reales y mock en una consulta. Si se conserva modo mock explícito, adaptar sus datos al mismo contrato y mantener el aviso visible.
- Primero implementar y verificar el backend; confirmar disponibilidad del acceso ciudadano y de statuses/categoryIds/since en el entorno destino. Después crear la issue de migración, con enlace a esta guía y al commit/contrato backend implementado. Su creación no demuestra que el backend esté desplegado.
- Integrar frontend en un trabajo separado. Hasta entonces, el cliente existente mantiene su mapa propio y el backend ampliado puede convivir con él. Un rollback del cliente debe volver al flujo propio, sin presentarlo como mapa global. No activar un cliente nuevo contra un backend que todavía rechaza estos filtros o el rol civic.

### Criterios sugeridos para la futura issue

1. Dos cuentas ven incidencias de ambas en una ventana común; no hay condición por autor en la consulta del mapa.
2. Filtros activos, categorías múltiples y límites exactos de antigüedad coinciden con la semántica documentada, incluidos rejected y el instante inclusivo.
3. Clusters del servidor, ids string, bbox degenerado y paso a zoom 16 funcionan sin segunda agrupación local.
4. Respuestas fuera de orden, cambios de sesión, foco y reintento no muestran datos de otra cuenta o consulta.
5. Seleccionar un punto no provoca peticiones privadas ajenas ni afirma ausencia de fotos cuando no tiene permiso.
6. Vacío, truncamiento y errores se distinguen; no se mezclan mock y backend ni se hace fallback tras 401/403.
7. Los flujos de Mis incidencias y detalle propio conservan su comportamiento, y el aviso web permanece.

La issue futura deberá concretar las pruebas unitarias de servicio, hooks, pantalla y componentes que demuestren estos criterios y la verificación móvil aplicable. Esta guía no afirma que esas pruebas existan o hayan sido ejecutadas.
