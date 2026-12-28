# GET /audit/events

- Estado: implementado en #270; verificación HTTP aislada completada por Artina en #272.
- Revisión: 2026-12-13.
- Finalidad: historial resumido persistido en audit-db.
- Acceso: JWT real y usuario activo con rol actual admin/auditor, también con DEV_MODE.

## Entrada y validaciones

Query opcional: incidentId UUID; actorType=user|service; actorId UUID o backend.priority requiere tipo compatible; action entre las cinco acciones v1; from/to como días UTC reales YYYY-MM-DD. Intersección de filtros; normalizar UUID a minúsculas. No comprobar existencia de incidencia. Rechazar desconocidos, repetidos, anidados, vacíos y rangos invertidos.

limit entero 1..100 (20 por defecto). cursor opaco autenticado de hasta 4096 caracteres. Orden occurredAt DESC, eventId DESC, sin offset. Cursor AES-GCM ligado a filtros normalizados; cambiar limit permitido, cambiar filtros exige reiniciar. La entrega tardía puede quedar delante del cursor y requerir refrescar desde primera página; el recorrido no ofrece instantánea ni acredita completitud.

## Respuesta y errores

200: `{items, limit, nextCursor, coverageStartedAt, consistency}`. items contiene eventId, incidentId, incidentVersion como entero JSON seguro, action, actor, occurredAt y receivedAt (UTC milisegundos). Sin motivo/changes. nextCursor=null si no se observan más filas; incidencia sin eventos devuelve items vacío. coverageStartedAt=null porque no hay activación global confirmada; consistency=eventual. Cache-Control: no-store.

400 AUDIT_INVALID_QUERY; 401 AUDIT_UNAUTHENTICATED; 403 AUDIT_FORBIDDEN; 503 AUDIT_UNAVAILABLE (incluye almacenamiento, comunicación y timeout). Cuerpo común `{statusCode, code, message, correlationId}`; sin detalles internos. Nunca presentar indisponibilidad como listado vacío.

## Almacenamiento y referencias

Solo lectura en audit-db; backend consulta users para autenticar y usa credencial interna independiente. Sin escrituras ni consultas de entidades externas en audit-service. Historial de solo adición, persistente; no se elimina al reiniciar.

- [Spec](../../../../../docs/spec/features/26-12-13-consultas-auditoria/spec.md) y [plan](../../../../../docs/spec/features/26-12-13-consultas-auditoria/plan.md).
- Código: backend/src/consultas-auditoria/controllers/consultas-auditoria.controller.ts y audit-service/src/consultas/consultas.service.ts.
