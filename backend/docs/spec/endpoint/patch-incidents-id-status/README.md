# PATCH /incidents/:id/status

- Estado: implementado; JWT obligatorio.
- Última revisión: 2026-11-17.

El JSON admite exactamente `status` y `cause` no vacío. Administración puede pasar `reported` a `validated` o `rejected`; el técnico asignado puede pasar `assigned` a `in_progress` y después a `resolved`; administración o el departamento propio pueden pasar `resolved` a `closed` o `reopened`; administración puede pasar `closed` a `reopened`. La entrada en `assigned` se hace mediante PATCH assignment, también desde `reopened`. `rejected` es terminal.

El estado y su historial se escriben atómicamente con el actor autenticado y control de concurrencia. La respuesta 200 contiene la incidencia y las fotos con URL temporales. Si falla su lectura o firma, conserva el cambio con `images: []` y registra el fallo. Errores: 400 entrada inválida; 401 identidad inválida; 403 actor sin permiso; 404 ausente; 409 transición o concurrencia incompatible; 503 persistencia.

## Referencias

- [Controlador](../../../../src/incidents/incidents.controller.ts).
- [Validación](../../../../src/incidents/cambiar-estado-incidencia.pipe.ts).
- [Servicio](../../../../src/incidents/incidents.service.ts).

> Las escrituras requieren JWT real y rol vigente incluso con DEV_MODE; no utilizan identidades simuladas.

## Outbox transaccional (2026-12-08)

El cambio, sus historiales actuales, la versión por incidencia y un evento pendiente se guardan en la misma transacción. Si falla la outbox se revierte todo; el fallo de persistencia responde 503. El contador y el evento no se exponen en la respuesta. Esta fase no publica en RabbitMQ.

- [Especificación de outbox](../../features/26-12-08-outbox-auditoria/spec.md).
- [Plan y comprobaciones](../../features/26-12-08-outbox-auditoria/plan.md).

## Agrupación (#340)

Si la incidencia es principal, el cambio se aplica también a sus hijas en la misma transacción, con historial y evento propios. Si es hija responde 409: se gestiona desde su principal. [Especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md).
