# 2026-11-30 - Especificación: mapa municipal por ventana visible

- Desarrollador responsable: CodeJose21.
- Asistente de IA: Codex.
- Modelo de IA: identificador exacto no disponible en la sesión.
- Rama: `feature/mapa-incidencias-backend`.
- Estado: implementación con verificación pendiente; consultar el [plan](plan.md).
- Referencias: [ADR 0009](../../../../../docs/adr/0009-arquitectura-dashboard-mapa-indicadores.md), [DD-001](../../../../../docs/disenyo/disenyo.md#dashboard-municipal).

## Objetivo y decisiones vigentes

Consultar el mapa web sin descargar todas las incidencias ni solicitar cada detalle. El backend filtra la ventana, el ámbito y los filtros antes de agrupar y limitar los resultados. Esta implementación concreta la parte de mapa del diseño; no aprueba ni implementa todo el dashboard.

Alcance: `GET /incidents/map`, validación, autorización municipal, consulta espacial en servidor, índice espacial, contrato y unitarias. Fuera de alcance: frontend web y móvil, `/incidents/summary`, ampliación del listado y del detalle, filtros de distrito y departamento y mediciones de rendimiento en vivo.

Las decisiones concretas de esta fase son límite predeterminado 500, máximo 1000 y transición de clusters a puntos en zoom 16. No se presentan esos valores como requisitos fijados por el ADR. La agrupación utiliza una cuadrícula geográfica con origen fijo y tamaño `360 / (2^floor(zoom) * 4)` grados; su tamaño visual varía con la latitud.

## Contexto verificado

El listado actual no devuelve coordenadas; el mapa móvil consulta los detalles por separado y no se modifica. `AccesoIncidenciasGuard` recarga el usuario activo y sus membresías desde PostgreSQL. Se reutiliza ese guard junto a `JwtAuthGuard`, sin derivar permisos únicamente del rol declarado en el JWT.

Dependencias existentes: NestJS 12, Prisma 7 y PostgreSQL/PostGIS de Compose. Context7 no está disponible en la sesión; se consultaron las referencias oficiales de [Prisma 7 para SQL parametrizado](https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/raw-queries) y [ST_SnapToGrid](https://postgis.net/docs/ST_SnapToGrid.html).

## Contrato HTTP

La [ficha de GET /incidents/map](../../endpoint/get-incidents-map/README.md) contiene los parámetros exactos, roles iniciales y ejemplos completos de puntos y agrupaciones.

| Método y ruta | Entrada | Respuesta | Acceso |
| --- | --- | --- | --- |
| GET /incidents/map | `bbox`, `zoom`; opcionales `limit`, `status`, `priority`, `categoryId`, `from`, `to` | 200: `{ mode, items, limit, truncated }` | JWT y ámbito municipal |

No acepta cuerpo, `civicId`, ámbito elegido por el cliente, cursor ni orden. Los parámetros desconocidos, repetidos o anidados se rechazan. Los límites espaciales son inclusivos y no admiten cruce del antimeridiano. Los filtros se combinan por intersección, con la validación del listado. Las fechas son calendario UTC; `to` incluye el día completo.

Los clusters se calculan sobre todas las coincidencias antes de aplicar el límite. Cada contador y bbox corresponde a las incidencias visibles y autorizadas en esa celda. Un cluster puede contener una sola incidencia. Su ID identifica celda y nivel de zoom, no un recurso persistente; su contenido cambia con filtros, ventana y datos. A partir de zoom 16 la respuesta contiene únicamente puntos. La respuesta vacía conserva el modo solicitado.

Errores: 400 para consulta inválida, 401 para JWT ausente/inválido o usuario inactivo, 403 para ciudadano o ámbito municipal ausente/inactivo, 503 para fallo de consulta. Se mantiene la excepción local existente `DEV_MODE=true` con `NODE_ENV=development`: los guards utilizan el administrador de desarrollo.

## Modelos y objetos Prisma

Se reutilizan `Incident`, `IncidentLocation`, usuarios y membresías. No se crean entidades ni columnas nuevas. `categoryId` es nullable y `createdAt` se serializa como ISO UTC. Las respuestas omiten ciudadanía, direcciones, fotos, motivos y trazabilidad. Las agrupaciones son proyecciones de consulta, no modelos persistidos.

Se añade una migración que habilita PostGIS si falta y crea un índice GiST sobre `ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)`. No cambia coordenadas existentes ni aplica migraciones durante este trabajo. El entorno de despliegue debe disponer de PostGIS y permisos para crear la extensión. Las migraciones se aplican con el procedimiento existente antes de usar el endpoint.

## Diseño mínimo

Controlador independiente registrado antes de `IncidentsController` para que `/map` no se interprete como `/:id`. Pipe reutiliza la validación de filtros del listado. Servicio consulta con `Prisma.sql`, parámetros y una sola consulta para los elementos; no llama a los detalles ni a S3. La visibilidad entra en el `WHERE` anterior al `GROUP BY`; se lee como máximo `limit + 1` elementos para detectar truncamiento. En esta fase no se introduce una abstracción común de ámbito con los endpoints existentes, cuyos permisos no se amplían.

## Criterios de aceptación

1. Bbox, zoom y filtros válidos producen puntos con todos los campos acordados o clusters con ID, posición, cantidad y límites.
2. La validación rechaza formatos, rangos, fechas y parámetros inválidos sin ejecutar la consulta.
3. Los seis roles municipales acceden con visibilidad global, departamental, por equipo o por técnico, según la ficha. Ciudadanos y ámbitos inactivos no acceden.
4. La agrupación precede al límite; `truncated` informa de elementos omitidos. No se publican datos personales ni contadores de otro ámbito.
5. La consulta está parametrizada, no realiza N+1 y traduce fallos internos a 503.
6. Se conserva el contrato de los consumidores existentes y se documentan las diferencias de permisos con listado y detalle.

## Estrategia de verificación

Unitarias de pipe, servicio y metadatos del controlador; compilación, análisis estático y suite unitaria del backend. No ejecutar e2e, integración, migraciones ni consultas en vivo. El uso real del índice, el resultado SQL/PostGIS y el rendimiento requieren verificación posterior en un entorno preparado; no se acreditan con dobles unitarios. Los resultados se registran en el [plan](plan.md).
