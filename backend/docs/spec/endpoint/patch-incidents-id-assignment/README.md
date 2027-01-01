# PATCH /incidents/:id/assignment

- Estado: implementado; JWT obligatorio.
- Última revisión: 2026-11-20.
- Roles: admin, administrative o department dentro de su departamento, sin traslado a otro.

## Entrada y respuesta

`:id` es UUID. El campo «Comentarios adicionales» es opcional y se envía como `cause` cuando contiene texto. Si se omite o está vacío, el historial de asignación guarda `null`. El JSON también requiere al menos uno de `departmentId`, `teamId` o `technicianId`. Los campos omitidos se conservan, salvo que cambiar departamento limpia equipo y técnico omitidos, o cambiar equipo limpia técnico omitido. El resultado exige departamento y equipo; el técnico es opcional y debe ser miembro activo asignable.

Solo admite incidencias `validated`, `assigned` o `reopened`. El resultado queda `assigned`; se registra también el cambio de estado cuando procede. Si faltan comentarios, ese cambio usa el motivo automático «Asignación de incidencia». Actor, comentarios adicionales y destinos anteriores y nuevos se guardan atómicamente en `assignment_changes`. El historial no se borra ni sustituye.

La respuesta 200 contiene la incidencia y las fotos con URL de lectura temporales. La asignación se confirma antes de consultar las fotos; si falla su lectura o firma, responde con `images: []` y registra el fallo. Errores: 400 entrada o catálogo inválido; 401 identidad inválida; 403 ámbito ajeno; 404 ausente; 409 estado, jerarquía o concurrencia incompatible; 503 persistencia.

El resultado de la asignación requiere un equipo.

## Referencias

- [Controlador](../../../../src/incidents/incidents.controller.ts).
- [Servicio](../../../../src/incidents/incidents.service.ts).
- [Validación](../../../../src/incidents/asignar-incidencia.pipe.ts).

> Las escrituras requieren JWT real y rol vigente incluso con DEV_MODE; no utilizan identidades simuladas.

## Outbox transaccional (2026-12-08)

La escritura SQL, sus historiales actuales, la versión por incidencia y un evento pendiente se guardan en la misma transacción; si falla la outbox se revierte todo. La asignación incluye su efecto de estado en el mismo evento. Las fotos producen un evento por tanda nueva con UUID anteriores/nuevos; recuperar una clave ya confirmada o conciliar un commit confirmado no crea otro evento. S3 permanece fuera de la transacción SQL. El evento no contiene archivos ni claves o enlaces de almacenamiento. Esta fase no publica en RabbitMQ.

- [Especificación de outbox](../../features/26-12-08-outbox-auditoria/spec.md).
- [Plan y comprobaciones](../../features/26-12-08-outbox-auditoria/plan.md).

## Agrupación (#340)

Si la incidencia es principal, el cambio se aplica también a sus hijas en la misma transacción, con historial y evento propios. Si es hija responde 409: se gestiona desde su principal. [Especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md).
