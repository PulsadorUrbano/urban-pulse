# 2026-12-13 - Especificación: consultas de auditoría con control de acceso

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, versión exacta no expuesta.
- Rama: `feature/consultas-auditoria`, desde `feature/consumidor-auditoria` en `ae0de8fc893c524a913320f5c45b73f0e3662e5d`.
- Estado: implementado; unitarias y verificaciones reales de consultas y consumidor completadas el 2026-12-13. Chequeo global de tipos backend pendiente por error previo ajeno; evidencia y límites en el plan.
- Última actualización: 2026-12-13.
- Plan: [plan.md](plan.md).
- Referencias: [#267](https://github.com/PulsadorUrbano/urban-pulse/issues/267), subissues [#268](https://github.com/PulsadorUrbano/urban-pulse/issues/268), [#269](https://github.com/PulsadorUrbano/urban-pulse/issues/269), [#270](https://github.com/PulsadorUrbano/urban-pulse/issues/270), [#271](https://github.com/PulsadorUrbano/urban-pulse/issues/271) y [#272](https://github.com/PulsadorUrbano/urban-pulse/issues/272); [contratos](../../../auditoria/contratos.md), [diseño](../../../disenyo/disenyo.md), [ADR 0011](../../../adr/0011-microservicio-auditoria.md), [consumidor](../26-12-13-consumidor-auditoria/spec.md).

## Objetivo y decisiones vigentes

Ofrecer historial, detalle e indicadores exclusivamente a usuarios activos con rol actual admin o auditor, a través del backend. audit-service consulta solo su base independiente. El alcance afecta a ambos componentes y a Compose: ambos documentos se guardan juntos en docs/spec/features/, adaptando las plantillas del backend y el estilo del consumidor.

Las decisiones concretas de este borrador se someten a aprobación antes del código. No cambian todavía contratos ni rutas implementadas. Quedan fuera frontend #273, observabilidad general, carga, despliegue cloud y recorrido completo de negocio #279. Las integraciones aisladas de consultas y seguridad están expresamente autorizadas.

## Contexto verificado

- GitHub consultado el 2026-12-13: #292, #293 y #295 integradas; #296 abierta, base dev, punta `ae0de8f`. Los tres merges son ancestros de la base elegida.
- Árbol local limpio antes de crear la rama. Los cuatro commits `e68ef8d`, `eef9d8f`, `b054e8f` y `ae0de8f` están en la rama del consumidor y su referencia origin. No están en las referencias locales de dev. origin/dev local está en `e13ded05`, coincidente con la base informada por GitHub; dev local está atrasado en `9fbbc59`.
- Fetch bloqueado por `getaddrinfo() thread failed to start`. No afirmar que las referencias Git se actualizaron. Tras un fetch correcto, revalidar #296 y la base antes de implementar; conservar esta dependencia mientras siga pendiente.
- Leídos AGENTS.md raíz/backend, issues, diseño, ADR, contratos, plantillas, catálogo de endpoints y autenticación real. No hay AGENTS.md propio versionado de audit-service.
- Backend: JwtAuthGuard verifica HS256 y claims, con bypass condicionado por AUTENTICACION_REAL; AuthService consulta existencia/actividad; AccesoIncidenciasGuard revalida roles en DB. El registro fija civic y rechaza role. DevSeedService crea cuentas solo con NODE_ENV=development. Swagger conserva seguridad en operaciones con x-autenticacion-real.
- profile_role y los DTO públicos no incluyen auditor. La lista explícita de productores v1 y la restricción SQL histórica tampoco: deben conservar su conjunto original. ActorAuditoria usa hoy profile_role y necesita acotar su tipo para que añadir un lector no amplíe el contrato productor.
- audit-service tiene EventoAuditoria, índices, unicidad y trigger de solo adición. PersistirEventoService reconstruye el evento original; receivedAt procede de SQL. Solo hay salud HTTP; no hay cobertura global registrada ni consultas.
- Versiones declaradas: NestJS 12, Prisma 7.10.1, pnpm 10.34.8, TypeScript ^6.0.2, Vitest ^4.1.2. Node observado: 24.14.0. pnpm no está en PATH; existen dependencias locales. Docker responde acceso denegado al motor, no se han probado conexiones TCP ni instalaciones nuevas.

## Rol auditor y compatibilidad (#268)

Añadir auditor a profile_role mediante ALTER TYPE ADD VALUE, en una migración nueva y aditiva; regenerar Prisma sin editar archivos generados a mano. No modificar datos existentes ni convertir analyst. Actualizar validación de claims y OpenAPI/respuestas de autenticación; revisar exhaustividad y listas de permisos del backend. Auditor no recibe permisos de administración ni escrituras de incidencias. No añadirlo a listas de otras funcionalidades.

El registro público sigue admitiendo solo username/email/password/phone y crea civic. Probar role=auditor, admin y propiedades anidadas contra escalada. Mantener las decisiones actuales de JWT y escrituras con DEV_MODE.

Ampliar el mecanismo DevSeedService con cuenta auditor de desarrollo: UUID fijo nuevo, username auditor y email auditor@urbanpulse.dev. Exigir activación adicional DEV_AUDITOR_ENABLED=true y DEV_AUDITOR_PASSWORD explícita de al menos 12 caracteres; solo NODE_ENV=development. No habrá contraseña predeterminada. Validar configuración sin imprimir secretos. Upsert por UUID, hash bcrypt, rol auditor, sin perfil ciudadano; no reactivar una cuenta desactivada. No crearla en test/production ni desde registro HTTP; las pruebas aisladas crean sus propias cuentas.

Acotar ActorAuditoria a los roles históricos v1, con estrechamiento explícito tras validar; consumidor, acciones admitidas, restricciones históricas y eventos previos no se amplían para auditor.

## Seguridad y comunicación interna (#269)

### Entrada pública

Cada uno de los tres métodos lleva AUTENTICACION_REAL=true, JwtAuthGuard, guard específico de auditoría y Swagger Bearer con x-autenticacion-real=true. La metadata debe estar en cada manejador porque el helper existente no consulta la clase. El guard lee exclusivamente id/role/isActive de users por identidad verificada; el rol de las claims no autoriza. Usuario ausente/inactivo: 401; activo distinto de admin/auditor: 403; fallo o timeout de DB: 503. Reutilizar autenticación existente sin alterar el comportamiento global de otras rutas.

Acotar la lectura de autenticación con límites separados de 1000 ms para conexión y SQL, sin cambiar el pool global de otros módulos. Decisión de implementación #269: usar pool Prisma dedicado a identidad (máximo 2 conexiones, connectionTimeoutMillis/query_timeout/statement_timeout de 1000 ms); la espera de adquisición y ejecución se acotan por separado, con máximo nominal de unos 2 segundos, sin Promise.race ni cambios del pool de negocio. La transacción sobre el pool compartido no garantiza el timeout de conexión del adaptador.

### Entrada interna y secretos

Crear únicamente GET /internal/audit/events, GET /internal/audit/events/:eventId y GET /internal/audit/statistics en audit-service. Todas requieren Authorization: Bearer con AUDIT_INTERNAL_TOKEN compartido solo por backend y audit-service. No reenviar JWT del usuario, cabeceras de rol ni cabeceras arbitrarias. Comparar hashes de longitud fija mediante timingSafeEqual; rechazar cabecera ausente, repetida, esquema incorrecto o token distinto antes de consultar persistencia. Sin rutas equivalentes desprotegidas. /health y /health/ready conservan significado y acceso actuales.

AUDIT_INTERNAL_TOKEN será una cadena base64url canónica de 32 bytes aleatorios, sin valor predeterminado ni derivación de JWT_SECRET. AUDIT_CURSOR_SECRET será otro secreto independiente del mismo formato, exclusivo de audit-service. Rotar token coordinadamente en ambos procesos; rotar cursor invalida cursores anteriores con 400. Documentar generación con node:crypto, configuración y rotación sin imprimir secretos en logs de aplicación.

AUDIT_QUERY_ENABLED=false por defecto en ambos componentes permite conservar arranque, consumidor, CLI y verificadores existentes sin secretos nuevos. Al activarlo en backend exigir AUDIT_SERVICE_URL y token; en audit-service exigir token y clave de cursor. Configuración incoherente falla al arrancar con mensaje seguro. Desactivado: rutas de consulta no disponibles; backend autenticado responde 503 y servicio interno no registra controladores. Salud sigue accesible. No acoplar arranque a una llamada de red.

AUDIT_SERVICE_URL será origen fijo http/https sin usuario, contraseña, query ni fragmento; las rutas internas se construyen desde constantes y parámetros validados, nunca desde URL del cliente. HTTPS obligatorio fuera de desarrollo/Compose local. El HTTP de Compose requiere AUDIT_INTERNAL_ALLOW_HTTP=true explícito: excepción local documentada, sin confidencialidad de transporte, inadecuada para redes no confiables. No se considera la red una identidad. Redirecciones rechazadas; timeout total 3000 ms, cuerpo máximo 1 MiB, sin reintentos automáticos. Acotar también consultas SQL de auditoría con los límites existentes de 1000 ms.

Validar respuestas internas antes de devolverlas. Fallos de transporte/timeout, respuesta malformada, demasiado grande, 5xx o rechazo de credencial interna se traducen a 503 público, nunca a 401 del usuario ni a un vacío. Solo propagar 400/404 internos esperados y validados, reconstruyendo el cuerpo público. Cache-Control: no-store en respuestas de consultas y errores.

## Contrato HTTP (#270 y #271)

Los nombres y formas de respuesta siguen [contratos.md](../../../auditoria/contratos.md). Las rutas internas usan el mismo contrato de datos y validación, con autenticación de servicio en lugar de usuario.

| Ruta pública | Entrada | Respuesta 200 | Acceso |
| --- | --- | --- | --- |
| GET /audit/events | Filtros comunes, limit y cursor | items, limit, nextCursor, coverageStartedAt, consistency | JWT real, usuario activo admin/auditor |
| GET /audit/events/:eventId | UUID, ninguna query | Evento v1 original y receivedAt | Igual |
| GET /audit/statistics | Filtros comunes y granularity | total, byAction, series, from, to, granularity, coverageStartedAt, consistency | Igual |

### Validación y normalización

| Campo | Formato y reglas | Omisión |
| --- | --- | --- |
| incidentId | UUID versiones 1-8 y variante válida, normalizado a minúsculas | Sin restricción de incidencia |
| actorType | user o service | Sin restricción de tipo |
| actorId | Requiere actorType; UUID normalizado para user, backend.priority para service | Sin restricción de identidad |
| action | Una de las cinco acciones v1 | Todas las acciones |
| from/to | YYYY-MM-DD real, años 0001-9999, UTC; from <= to | Listado permite cada extremo por separado |
| limit | Representación decimal entera 1..100, sin signo, blancos, exponentes o fracciones | 20, solo listado |
| cursor | String no vacío, máximo 4096 caracteres y formato autenticado válido | Primera página, solo listado |
| granularity | day, week o month | day, solo estadísticas |
| eventId de ruta | UUID v4 como el contrato productor, normalizado a minúsculas | Obligatorio en detalle |

Filtros combinados por intersección. No trim ni coerción implícita de valores. Rechazar desconocidos, repetidos aun con igual valor, nombres anidados (corchetes/puntos), arrays, vacíos y null textual donde no encaje. Validar la query original con URLSearchParams para detectar repeticiones que el parser de Express podría ocultar; no depender solo de DTO transformados. Backend y servicio validan sus respectivas entradas. Detalle rechaza cualquier query. Usar consultas parametrizadas; nunca interpolar valores/SQL recibidos.

from incluye medianoche UTC; to excluye medianoche del día siguiente. Validar componentes por calendario sin normalización permisiva de Date; contemplar bisiestos y el extremo del año 9999 al calcular el límite exclusivo. No usar zona horaria del host ni su semana local.

### Listado, detalle y cursor

Orden fijo occurredAt DESC, eventId DESC. Consulta por clave con límite N+1, sin offset: devolver N y emitir nextCursor solo si se observó otro elemento. Predicado siguiente estrictamente menor por par; UUID compara como uuid PostgreSQL. Reutilizar índices existentes.

Cursor propuesto: sobre versionado v1 cifrado y autenticado con AES-256-GCM de node:crypto; nonce aleatorio de 12 bytes, etiqueta de 16 bytes, transporte base64url canónico. AAD fija identifica listado/v1. Contenido: último occurredAt/eventId y filtros normalizados con claves canónicas y ausentes representados consistentemente. Verificar tamaño, versión, autenticidad, estructura, fecha y UUID antes de SQL. No incluir limit: cambiarlo está permitido. Reordenar query o cambiar mayúsculas de UUID no cambia filtros; cambiarlos realmente devuelve 400. Sin caducidad temporal en esta fase; rotación de clave invalida el recorrido. No enviar motivo ni changes dentro del cursor.

No hay instantánea entre páginas: entregas tardías anteriores al cursor en orden se ven al refrescar; las posteriores pueden aparecer en páginas siguientes. Inmutabilidad y predicado estricto evitan duplicados durante un recorrido. Una última página no acredita historial completo.

Resumen: eventId, incidentId, incidentVersion, action, actor, occurredAt, receivedAt. Detalle: reconstruir todos los campos originales v1 y añadir receivedAt; no consultar ni enriquecer entidades de la base principal. Convertir BigInt a entero JSON solo después de comprobar rango seguro v1; nunca devolver BigInt directamente. Fechas ISO UTC de milisegundos. Incidencia sin eventos: items=[] sin comprobar existencia. Evento v4 válido ausente: 404; UUID inválido: 400.

### Estadísticas y vista consistente

Exigir ambos extremos o ninguno. Sin fechas: resolver una vez el día actual UTC y los 29 días anteriores. Máximo 366 días naturales inclusivos. Rechazar limit/cursor. Aplicar todos los filtros al conjunto completo.

Propuesta: una sola sentencia SQL parametrizada que agrupa por acción y comienzo UTC del intervalo; desde ese único resultado calcular total, cinco acciones en el orden del contrato y serie. Así las sumas proceden de una única instantánea de sentencia, sin tres consultas concurrentes que vean conjuntos diferentes y sin cargar todos los eventos. Devolver enteros JSON seguros; desbordamiento se trata como indisponibilidad, no redondeo.

Generar intervalos UTC de calendario, con semana desde lunes y mes desde día 1. Recortar start/end a [from 00:00, día posterior a to 00:00), incluir ceros y ordenar ascendente. from/to de respuesta son días efectivos. Total y sumas de byAction/series coinciden, también con action filtrada; las otras cuatro acciones siguen con cero. Vacío real devuelve ceros; fallo SQL devuelve 503.

## Cobertura, errores y datos sensibles

coverageStartedAt será siempre null en esta fase porque no existe una activación global confirmada. No introducir registro, migración ni variable que infiera cobertura del arranque o de filas. consistency será siempre eventual. Estas propiedades pertenecen a listado/estadísticas; detalle mantiene exactamente evento v1 más receivedAt. No añadir retrasos inventados ni promesas de completitud.

Todos los errores de estas rutas, incluidos guards y validadores, siguen `{statusCode, code, message, correlationId}` mediante filtro acotado al controlador. Generar correlationId UUID v4 en el servidor antes de los guards; no confiar en un identificador arbitrario del cliente. Reutilizarlo en la llamada interna validada sin mezclarlo con la correlación histórica del evento.

| HTTP | code | message |
| --- | --- | --- |
| 400 | AUDIT_INVALID_QUERY | Consulta de auditoría no válida. |
| 401 | AUDIT_UNAUTHENTICATED | Autenticación de auditoría requerida. |
| 403 | AUDIT_FORBIDDEN | Acceso a auditoría no permitido. |
| 404 | AUDIT_EVENT_NOT_FOUND | Evento de auditoría no encontrado. |
| 503 | AUDIT_UNAVAILABLE | Auditoría no disponible temporalmente. |

Errores inesperados de consulta se convierten en 503 seguro; no publicar mensajes del proveedor. No registrar authorization, JWT, tokens internos, cursores, filtros de identidad, motivos, cuerpos, SQL, URLs internas, trazas ni datos personales. Conservar el logger HTTP de plantilla de ruta/estado/duración; evitar que excepciones capturadas disparen logs crudos. Decisión de privacidad #272 tras revisar @nestjs/observe 0.3.7 instalado: excluir únicamente /audit y sus subrutas de captura/tracing HTTP automático con http.ignore, porque los snapshots pueden incluir originalUrl y sus filtros/cursores. No ampliar observabilidad ni cambiar las demás rutas; verificar esta política con unitarias sin conectar telemetría. Sin escrituras HTTP de auditoría.

## Modelos y objetos Prisma

| Modelo | Cambio | Persistencia y relaciones |
| --- | --- | --- |
| profile_role / User | Añadir auditor; conservar id, role e isActive existentes | Base principal; migración aditiva del enum |
| EventoAuditoria | Ningún cambio de columnas, índices ni restricciones | audit-db; sin FK a entidades externas, sin UPDATE/DELETE/TRUNCATE |
| ActorAuditoria | Restringir roles del tipo al contrato productor v1 | Tipo de contrato, sin tabla ni nuevos productores |

No añadir entidad para estadísticas, cursor o cobertura; derivar consultas del historial existente. Mantener receivedAt de primera inserción y las verificaciones del consumidor. Migración de rol y semillas se prueban exclusivamente en bases aisladas; aplicar en bases habituales queda fuera de esta verificación.

## Diseño mínimo

Backend: módulo de consultas separado del publicador/outbox, controlador, guard, cliente HTTP acotado, DTO/validación y filtro de errores propios. Reutilizar AuthModule, JwtAuthGuard y PrismaModule; no reutilizar AccesoIncidenciasGuard con sus permisos y joins ajenos.

audit-service: módulo opcional de consultas, controlador interno con guard de token, servicio de consultas Prisma/SQL, validación y cursor. Reutilizar reconstrucción del evento, acciones y persistencia sin dependencias hacia backend. No crear paquete compartido ni introducir librerías para criptografía/HTTP: usar node:crypto y fetch disponibles. Si se necesita una dependencia, justificarla y mantener el lockfile de su componente.

## Criterios de aceptación

1. Migración conserva usuarios/roles; auditor inicia sesión y aparece en me, sin elección de rol en registro ni privilegios añadidos a otros módulos.
2. Solo admin/auditor activos consultan; JWT inválido, usuario inactivo/inexistente y token con rol antiguo se resuelven según rol actual incluso con DEV_MODE.
3. Las tres consultas internas exigen secreto válido; salud no cambia; errores de DB/red, credenciales internas y timeout son 503 públicos sin datos sensibles.
4. Filtros estrictos, fechas reales UTC y UUID distinguen 400, vacío y 404; resumen/detalle mantienen las formas del contrato y enteros seguros.
5. Cursor autenticado ligado a filtros, empate temporal, cambio de limit y entregas tardías respetan orden y no duplican eventos entre páginas.
6. Estadísticas respetan 30 días por defecto, 366 máximo, granularidades UTC, ceros, recortes y sumas coherentes desde una sola vista consistente.
7. Cobertura desconocida queda null y consistencia eventual; ninguna indisponibilidad se presenta como vacío.
8. OpenAPI, contratos, catálogo, configuración y verificadores describen el comportamiento real; consumidor y sus garantías se conservan.

## Documentación de endpoints y verificación

Crear fichas get-audit-events, get-audit-events-eventid y get-audit-statistics en backend/docs/spec/endpoint/, actualizar índice y fichas auth afectadas. No presentarlas como activas antes de implementar. Actualizar contratos y README de ambos componentes, desarrollo/despliegue, ejemplos y Compose con las decisiones aprobadas; no cambiar el estado propuesto del ADR.

Unitarias en backend/test/ y audit-service/test/ para permisos, configuración, parsing, fechas/cursor, DTO, cliente acotado y errores. Build, tipos, lint, validación Prisma y Compose. Consultar documentación vigente de APIs de biblioteca antes de utilizarlas; si Context7 no está disponible, usar documentación oficial y registrar la limitación.

Verificador de integración nuevo con PostGIS imresamu/postgis:16-3.5-bookworm para backend y PostgreSQL independiente para auditoría, proyectos/credenciales/bases aislados, sin AWS ni telemetría externos. Insertar fixtures válidos conocidos por persistencia existente, ejecutar HTTP real de ambas aplicaciones y cambios reales de usuario/rol. Verificar migración/reaplicación, login, no escalada, DEV_MODE, secreto ausente/incorrecto, servicio/DB detenidos y recuperación, empates, filtros, entregas tardías, intervalos y sumas. Ejecutar regresión unitaria y mantener verify:consumidor sin debilitarlo. No borrar volúmenes; consultar de nuevo puertos dinámicos tras reinicios; compose exec/run con -T.

Registrar comandos, procedencia de cada ejecución, resultados y bloqueos únicamente en [plan.md](plan.md). Los 194 tests y verify:consumidor aportados para #262 son históricos, no evidencia nueva de #267.
