# GET /incidents/worklist

Estado: implementado localmente, 2027-01-01. Aceptación de interfaz en Docker confirmada por el solicitante; comprobaciones automatizadas de backend pendientes de CI.

JWT obligatorio. Solo department, team y technician con ámbito municipal activo. El técnico ve exclusivamente sus asignaciones dentro de su equipo; los demás roles conservan su propio ámbito. No permite consultar incidencias por civicId.

Consulta: limit (1–100, 10 por defecto), cursor opaco, status, priority, categoryId, from y to (días UTC inclusivos). No requiere bbox ni zoom ni admite order=oldest. Orden fijo: incidencias no terminadas primero, prioridad high > medium > low, fecha descendente y UUID ascendente. Los estados resolved, closed y rejected quedan al final.

Respuesta 200: array de objetos id, title, status, priority y createdAt ISO UTC. Cabecera X-Next-Cursor si quedan resultados; repetir filtros para continuar. 400 por consulta inválida, 401 sin JWT, 403 fuera de ámbito, 503 si falla persistencia. El cursor no amplía permisos. Los cambios concurrentes de estado/prioridad pueden requerir refrescar desde la primera página.

Implementación: [controlador](../../../../src/incidents/controllers/mapa-incidencias.controller.ts), [servicio](../../../../src/incidents/services/mapa-incidencias.service.ts), [pipe](../../../../src/incidents/listar-incidencias.pipe.ts).

## Agrupación (#340)

No aparecen las incidencias hijas: cada grupo se ve una vez, por su principal. [Especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md).
