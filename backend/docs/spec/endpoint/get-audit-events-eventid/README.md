# GET /audit/events/:eventId

- Estado: implementado en #270; HTTP aislado completado por Artina en #272.
- Revisión: 2026-12-13.
- Finalidad: recuperar evento v1 original con primera fecha SQL receivedAt.
- Acceso: JWT real y usuario activo admin/auditor según base principal, incluso con DEV_MODE.

## Entrada

eventId UUID v4 de evento (normalizar mayúsculas); sin query ni cuerpo. No resolver actores/incidencias contra base principal. El evento sigue accesible si sus entidades cambian o dejan de existir.

## Respuesta

200: schemaVersion, eventId, incidentId, incidentVersion (entero JSON seguro), action, actor, occurredAt, correlationId, reason, changes y receivedAt. Exactamente evento v1 más receivedAt, sin datos de otras entidades, URLs ni tokens. Fechas UTC con milisegundos. Cabecera Cache-Control: no-store.

400 para UUID inválido/query; 404 para UUID válido sin evento; 401 identidad ausente/inactiva; 403 rol no permitido; 503 base/servicio/timeout. Códigos estables y cuerpo `{statusCode,code,message,correlationId}` según contratos. correlationId de error es de la petición, distinto de la correlación histórica del evento.

## Persistencia y referencias

Lectura de audit_events en audit-db, sin modificar historial ni receivedAt. Backend valida usuario en users y autentica llamada interna. Sin retención o eliminación nuevas.

- [Spec](../../../../../docs/spec/features/26-12-13-consultas-auditoria/spec.md) y [plan](../../../../../docs/spec/features/26-12-13-consultas-auditoria/plan.md).
- Código: backend/src/consultas-auditoria/controllers/consultas-auditoria.controller.ts y audit-service/src/consultas/consultas.service.ts.
