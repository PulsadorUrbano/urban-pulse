# 2026-12-04 — Especificación: mapa de incidencias de toda la ciudadanía

- Desarrollador responsable: pendiente de confirmar.
- Asistente: Codex; modelo exacto no disponible en la sesión.
- Rama: `feat/mapa-incidencias-ciudadania`.
- Base verificada: `origin/dev`, `756780a2d24c12d676598dd043b2ac1c36ba1d76`.
- Estado: propuesta para revisión; implementación pendiente.
- Plan: [plan.md](plan.md).

## Objetivo y alcance

Una persona autenticada con perfil ciudadano ve en el mapa móvil las incidencias de cualquier ciudadano que cumplen la ventana visible y los filtros. La autoría deja de limitar el mapa. El listado personal y los permisos de detalle y escritura conservan su comportamiento.

La petición confirma frontend y backend. Se propone interpretar frontend como el mapa existente de `frontend-mobile`, para Android e iOS. `frontend-web` no contiene un mapa interactivo y la variante Expo web muestra un aviso: construir un mapa web adicional requiere confirmar ese alcance.

Decisiones propuestas por Codex, pendientes de aprobación:

- Conservar la definición actual de activas: excluir `resolved` y `closed`; incluir los otros seis estados, incluido `rejected`.
- Conservar selección múltiple de categorías y ventanas móviles de 7, 30 o 90 días, o sin límite.
- Seleccionar un punto muestra únicamente título, estado y categoría. No abrir el detalle privado ni solicitar fotos desde este flujo, tampoco para las propias; el detalle propio sigue accesible desde Mis incidencias.
- Mantener sesión obligatoria. No crear un mapa público anónimo.

Fuera de alcance: cambios de estados, fotos públicas, identidad del autor, dirección postal, historial, notificaciones, tiempo real, nuevos proveedores de mapas, nuevas dependencias y migraciones.

## Contexto verificado y alternativas

En la base elegida ya existe `GET /incidents/map`, implementado en `controllers/mapa-incidencias.controller.ts`, `services/mapa-incidencias.service.ts`, `pipes/mapa-incidencias.pipe.ts` y `types/mapa-incidencias.ts`, bajo `backend/src/incidents/`. Rechaza `civic`; devuelve puntos desde zoom 16 y clusters debajo de 16. Usa PostgreSQL/PostGIS y limita el resultado por ventana.

El móvil usa `fetchMyMapIncidents(civicId, token)`, filtros locales y Supercluster. En esta base puede aprovechar coordenadas del resumen y conserva consultas de detalle como compatibilidad antigua. No se debe conservar ese camino para acceder a incidencias ajenas.

Alternativas consideradas:

1. Ampliar el listado general y el detalle: menos adaptación visual, pero mezcla lectura ciudadana con contratos privados y exige descargar el conjunto completo. Descartada.
2. Crear otra API para el mapa ciudadano: duplica consultas, validación y agrupación. Descartada.
3. Reutilizar la API geográfica existente y sus componentes visuales: propuesta recomendada. Exige adaptar el móvil a clusters del servidor y trasladar filtros antes de agrupar, pero conserva consultas acotadas y permisos privados.

Estas alternativas son propuestas del asistente; el usuario todavía no ha elegido ni aprobado el diseño.

## Contrato HTTP propuesto

Se modifica exclusivamente `GET /incidents/map`. Se mantienen `bbox`, `zoom`, `limit`, `status`, `priority`, `categoryId`, `from`, `to`, la respuesta `{ mode, items, limit, truncated }`, el orden y los errores actuales. No hay cursor ni descarga global.

| Entrada adicional | Validación | Omisión |
| --- | --- | --- |
| `statuses` | Cadena CSV de 1 a 8 estados válidos, sin vacíos ni duplicados. Incompatible con `status`. | Sin filtro adicional. |
| `categoryIds` | Cadena CSV de 1 a 100 UUID únicos; normalizar a minúsculas. Incompatible con `categoryId`. | Todas las categorías. |
| `since` | Fecha ISO UTC canónica `AAAA-MM-DDTHH:mm:ss.sssZ`, real y finita. Incompatible con `from`. | Sin límite inferior adicional. |

Rechazar entradas repetidas, anidadas, vacías, null, parámetros desconocidos y combinaciones incompatibles con 400. Combinar filtros mediante intersección. Aplicar `statuses`, `categoryIds` y `since` en SQL parametrizado antes de contar, agrupar y limitar. Comparación de `since` inclusiva; si existe `to`, debe admitir al menos un instante del intervalo. Conservar los filtros antiguos sin reinterpretarlos.

El móvil envía los seis estados activos en `statuses`, las categorías seleccionadas en `categoryIds` cuando existan y `since = ahora - días * 86400000` en formato ISO; para antigüedad all, omitir `since`. Fijar ese instante por carga; no recalcularlo al renderizar ni filtrar después los clusters.

Ejemplo ilustrativo: `GET /incidents/map?bbox=-4.5,36.6,-4.3,36.8&zoom=17&statuses=reported,validated,rejected,assigned,in_progress,reopened&limit=500`.

### Acceso y respuesta

Añadir `civic` al controlador y permitir ámbito geográfico global en `ambitoMapa` únicamente si `usuario.ciudadanoId` existe. Sin perfil: 403. JWT ausente, inválido o identidad inactiva: 401. Conservar exactamente los ámbitos de admin, administrative, analyst, department, team y technician y la excepción de desarrollo ya implementada.

Los puntos conservan `type`, `id`, `title`, `status`, `priority`, `categoryId`, `latitude`, `longitude`, `createdAt`. Los clusters conservan `type`, `id` de cadena, `latitude`, `longitude`, `count`, `bbox`. No añadir civicId, descripción, fotos, dirección, asignación ni auditoría. Resolver nombres de categoría con el catálogo existente; usar Sin categoría cuando no esté disponible.

200 vacío: items vacío y truncated false. 400 por consulta inválida; 401/403 según identidad; 503 cuando la consulta geográfica falla. `truncated=true` muestra «Hay más incidencias. Acerca el mapa o aplica filtros.»; no presentar el subconjunto como completo. Un error muestra reintento y nunca se interpreta como resultado vacío.

## Modelos y almacenamiento

Reutilizar Incident e IncidentLocation y sus tipos Prisma. No cambiar esquema, relaciones, almacenamiento ni generar una entidad pública persistida. Consultar PostgreSQL existente con la migración espacial previamente aplicada. La presencia de esa migración en el repositorio no acredita que esté aplicada ni autoriza ejecutarla. No conectar servicios ni modificar datos para redactar o verificar estos documentos.

## Flujo mínimo del frontend

1. `IncidentMap` notifica región y zoom al finalizar cada movimiento; convertir región a bbox con longitud antes de latitud y reutilizar las utilidades existentes. Primera consulta con la región inicial de Málaga.
2. `useMapIncidents` carga la ventana y filtros mediante `fetchMapIncidents`; esperar 250 ms tras cambios de ventana/filtros para agrupar eventos. Recargar al recuperar foco y al reintentar.
3. Descartar respuestas de solicitudes anteriores y borrar datos/selección al cambiar identidad. Una respuesta anterior no puede sustituir la ventana actual. No conservar elementos de otra ventana/filtro ante errores; una recarga idéntica puede conservarlos con aviso.
4. Dibujar directamente los puntos y clusters del servidor. No ejecutar Supercluster sobre esos clusters ni usar sus ids de cadena como ids numéricos de Supercluster.
5. Pulsar cluster ajusta su bbox. Para bbox degenerado, centrar y aumentar zoom al menos un nivel, hasta solicitar puntos desde 16. Una sola incidencia también puede llegar como cluster.
6. Pulsar punto abre resumen del mapa sin enlace a `GET /incidents/:id`, fotos ni texto «Sin fotos». Cerrar selección al cambiar consulta o desaparecer el punto. Empty state: «No hay incidencias que coincidan en esta zona».
7. Conservar aviso de la variante web. El mock puede mantener agrupación local existente con todas sus incidencias y los mismos filtros. Nunca mezclar puntos del mock y clusters reales; 401/403 no habilitan fallback. Un 503 real se muestra como error con reintento.

## Criterios de aceptación

1. Dos ciudadanos distintos ven incidencias de ambos dentro de una misma ventana, sin filtrar por civicId.
2. Un ciudadano sin perfil no accede; el mapa no concede permisos al listado, detalle, fotos o mutaciones ajenas. Los ámbitos municipales no se amplían.
3. Los filtros de estado, categorías múltiples y antigüedad se aplican antes del agrupamiento; conteos y puntos representan el mismo conjunto.
4. Movimiento, zoom y foco actualizan datos; respuestas antiguas o de otra cuenta nunca se muestran como actuales.
5. Cluster normal, unitario y degenerado permiten acercar; puntos abren resumen permitido sin solicitudes privadas por marcador.
6. Vacío, error, sesión caducada y truncamiento son distinguibles. No se ocultan resultados omitidos ni se hace fallback tras 401/403.
7. Contratos municipales anteriores continúan funcionando y la documentación refleja permisos reales.

## Verificación

Solo unitarias con los dobles existentes: Vitest backend y Jest móvil. Cubrir criterios en controlador, guard/servicio/pipe, servicio móvil, hook, pantalla y componentes. Ejecutar build, lint y test del backend y typecheck, lint y test del móvil al implementar. Para esta entrega documental, comprobar únicamente rutas, coherencia, branch y diff. No declarar pruebas de producto ni despliegue realizados.

Referencia actual: [GET /incidents/map](../../endpoint/get-incidents-map/README.md). Actualizar esa ficha al implementar; hasta entonces describe el contrato actual, no esta propuesta.
