# 2026-12-04 — Especificación: acceso ciudadano al mapa global de incidencias

- Desarrollador responsable: pendiente de confirmar.
- Asistente: Codex; modelo exacto no disponible en la sesión.
- Rama: `feat/mapa-incidencias-ciudadania`.
- Base verificada: `origin/dev`, `756780a2d24c12d676598dd043b2ac1c36ba1d76`.
- Estado: propuesta revisada; implementación pendiente.
- Plan: [plan.md](plan.md).

## Objetivo y alcance

Permitir que una persona autenticada con rol civic y perfil ciudadano vinculado consulte incidencias de cualquier ciudadano mediante GET /incidents/map, dentro de la ventana visible y los filtros existentes. La autoría no restringe esta lectura geográfica.

La última instrucción del usuario limita el plan al backend. No modificar ningún archivo de frontend-mobile ni frontend-web, incluidos componentes, servicios, hooks, tipos, mocks, pruebas, configuración y dependencias. Esta entrega no conecta el mapa móvil a la API; el frontend actual seguirá consultando sus incidencias propias hasta una integración independiente.

Propuesta: ampliar la política de lectura del mapa y añadir filtros opcionales que permitan conservar el comportamiento móvil al consumir esta API en el futuro. Mantener los parámetros, valores por defecto y recursos existentes. Sin filtros de estado se conservan todos los estados; no aplicar una exclusión automática de resolved o closed.

Fuera de alcance: toda modificación de frontend, API nueva, cambios en listado personal o detalle, permisos de fotos o escritura, datos adicionales de respuesta, filtros distintos de los descritos aquí, dependencias, esquema, migraciones y despliegue.

## Contexto verificado y alternativas

GET /incidents/map ya está implementado en backend/src/incidents/controllers/mapa-incidencias.controller.ts y services/mapa-incidencias.service.ts. La metadata del controlador no admite civic y ambitoMapa tampoco define ese caso. Ambos puntos deben adaptarse; cambiar solo uno no basta.

El endpoint usa pipes/mapa-incidencias.pipe.ts y types/mapa-incidencias.ts, bajo backend/src/incidents/. Devuelve puntos desde zoom 16 y clusters debajo de 16. PostgreSQL/PostGIS filtra por ámbito y ventana antes de agrupar. Reutilizar ese flujo, sin duplicar la API.

El frontend móvil actual usa fetchMyMapIncidents(civicId, token) y agrupación local. Su forma de datos y su flujo no equivalen a los del endpoint geográfico. Esta diferencia se documenta como limitación, sin introducir tareas de adaptación de frontend.

Alternativas consideradas:

1. Ampliar GET /incidents y GET /incidents/:id: cambia contratos privados y datos expuestos innecesariamente. Descartada.
2. Crear otra API ciudadana: duplica consultas y agrupación existentes. Descartada.
3. Ampliar únicamente el acceso a GET /incidents/map: recomendada por ser el cambio mínimo que habilita la lectura solicitada en backend.

## Contrato HTTP: diferencia exacta

La política de acceso cambia para civic: actualmente devuelve 403; la propuesta devuelve 200 con incidencias de cualquier autor si la identidad está activa, el perfil ciudadano está vinculado y la consulta es válida. No convierte el endpoint en público anónimo. Además se añaden tres filtros opcionales; las peticiones existentes mantienen su significado.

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

Las extensiones son compatibles hacia atrás: los clientes actuales no necesitan enviarlas y conservan sus respuestas. El backend actual las rechaza por desconocidas, de modo que un cliente que empiece a utilizarlas necesita la versión ampliada. Esto exige desplegar primero backend y después integrar el cliente; no convierte la extensión en una ruptura para clientes antiguos.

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

Referencia actual: [GET /incidents/map](../../endpoint/get-incidents-map/README.md). Actualizar esa ficha al implementar; hasta entonces describe el contrato actual.
