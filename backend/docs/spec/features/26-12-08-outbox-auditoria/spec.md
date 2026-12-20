# 2026-12-08 - Especificación: registrar cambios de incidencias con outbox transaccional

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA: GPT-6; variante exacta no disponible.
- Estado: implementado y verificado el 2026-12-08; spec y plan aprobados por Artina. Resultados y limitaciones en plan.md.
- Última actualización: 2026-12-08.
- Rama: `feature/outbox-auditoria`, desde `feature/infraestructura-auditoria` en `0b0a785`.
- Issue: [#251](https://github.com/PulsadorUrbano/urban-pulse/issues/251), dependiente de [#246](https://github.com/PulsadorUrbano/urban-pulse/issues/246).
- Plan: [plan.md](plan.md).
- Referencias: [contratos](../../../../../docs/auditoria/contratos.md), [diseño](../../../../../docs/disenyo/disenyo.md), [ADR 0011](../../../../../docs/adr/0011-microservicio-auditoria.md).

## Objetivo y alcance

Confirmar cada operación de negocio sobre incidencias junto con su evento pendiente y su versión de auditoría en una única transacción de PostgreSQL. Un fallo al guardar el evento revierte también el cambio y sus historiales actuales.

Esta entrega afecta exclusivamente al backend: esquema y migración de la base principal, productor transaccional, operaciones existentes, pruebas y documentación. La outbox pertenece a la base principal; no se escribe directamente en `audit-db`.

Fuera de alcance: publicación y consumo RabbitMQ, reintentos de mensajería, consultas de auditoría, rol auditor, dashboard, cambios de frontend, importación de historiales antiguos, seeds auditados y despliegue. Los pendientes se acumulan hasta implementar el publicador. No hay promesa de entrega todavía.

## Contexto verificado

- NestJS 12, Prisma 7.10.1, TypeScript estricto, Vitest 4 y pnpm 10.34.8 según `backend/package.json`.
- `IncidentsService` crea incidencias con ubicación e historial inicial y modifica estado, prioridad manual/automática y asignaciones. Conserva historiales en `CambioEstado`, `CambioPrioridad` y `CambioAsignacion`.
- `FotosIncidenciaService` sube a S3 antes de registrar referencias en SQL; bloquea la incidencia con `FOR UPDATE`, comprueba el límite e idempotencia y concilia resultados de commit inciertos.
- Creación y fotos ya generan identificadores estables antes del commit. No sustituir su conciliación por una segunda escritura.
- La prioridad manual recibe solo el UUID del actor; creación y fotos reciben el propietario. Habrá que propagar el contexto del usuario verificado para conservar su identidad y rol reales.
- `DEV_MODE` crea identidades simuladas y omite permisos. El guard también admite actualmente cuentas con vínculo ciudadano cuyo rol no sea `civic`; el contrato v1 restringe alta y fotos al actor `civic`.
- No se ha encontrado otra operación de negocio de escritura sobre incidencias/fotos en el código revisado; se repetirá el inventario antes de cerrar #255. SQL directo y seeds quedan fuera.

## Contrato HTTP e identidad

Se mantienen rutas, entradas de negocio, respuestas y códigos existentes. El evento y el contador son internos; no se añaden campos a la respuesta pública ni cabeceras obligatorias.

| Operación | Evento único por operación confirmada | Acceso de referencia |
| --- | --- | --- |
| [POST /incidents](../../endpoint/post-incidents/README.md) | `incident.created` | Ciudadano autenticado |
| [PATCH /incidents/:id/status](../../endpoint/patch-incidents-id-status/README.md) | `incident.status_changed` | Usuario autorizado para la transición |
| [PATCH /incidents/:id/priority](../../endpoint/patch-incidents-id-priority/README.md) | `incident.priority_changed` | `admin` o `administrative` |
| `cambiarPrioridadAutomatica` (interna) | `incident.priority_changed` | Servicio `backend.priority` |
| [PATCH /incidents/:id/assignment](../../endpoint/patch-incidents-id-assignment/README.md) | `incident.assignment_changed` | Administración o departamento autorizado |
| [POST /incidents/:id/images](../../endpoint/post-incidents-id-images/README.md) | `incident.images_added` | Ciudadano propietario autenticado |

**Decisión confirmada por Artina el 2026-12-08:** en estas cinco rutas de escritura se exigirá JWT real y usuario activo con rol vigente, también con `DEV_MODE`. Alta y fotos exigirán rol `civic`, conforme al contrato v1, además del vínculo ciudadano. No convertir una identidad simulada, el propietario o un rol distinto en un ciudadano autenticado. La excepción de desarrollo podrá conservarse en las consultas existentes. Actualizar guards y fichas de estas rutas para documentar expresamente esta restricción; sin un JWT válido, `401`, y con rol incompatible, `403`.

El actor procede del contexto verificado por los guards, nunca del cuerpo HTTP. Propagarlo a los servicios de alta, prioridad y fotos; conservar el contexto ya recibido en estado/asignación. La operación automática conserva `actorId=null` en su historial actual y usa `{type: 'service', id: 'backend.priority'}` en el evento.

El servidor genera un UUID v4 de correlación por operación; no se introduce una cabecera pública nueva. Crear también UUID v4 de evento y fecha UTC con milisegundos. Una conciliación conserva los identificadores originales y no crea otra versión.

## Modelos y objetos Prisma

| Modelo | Campos propuestos | Restricciones y ciclo de vida |
| --- | --- | --- |
| `Incident` existente | `versionAuditoria: BigInt`, no nulo, valor inicial `0` | Contador interno por incidencia, entre 0 y 9007199254740991; no serializarlo en la respuesta HTTP |
| `EventoOutboxAuditoria` nuevo, tabla `audit_outbox` | `id: UUID` (eventId), `incidenciaId: UUID`, `versionIncidencia: BigInt`, `evento: Json`/JSONB, `fechaCreacion: DateTime` UTC, `fechaPublicacion: DateTime?` UTC | UUID primario; pareja incidencia/versión única; versión positiva dentro del entero seguro; publicación inicialmente null; índice para pendientes por publicación/fecha/ID |

La fila conserva el evento v1 completo preparado para su envío; las columnas de identidad/versión coinciden con el cuerpo JSON. El contador usa BigInt en SQL, convertido a número JSON solo después de comprobar el límite seguro. No añadir estados, leases ni política de reintentos del futuro publicador.

No añadir borrado en cascada ni relaciones externas que permitan perder eventos al eliminar una entidad. Las referencias de la outbox son UUID históricos; no requieren una relación Prisma hacia usuarios. No se modifican los modelos del servicio independiente.

La migración es aditiva: conserva incidencias y todos los historiales, inicia los contadores existentes en 0 y crea una outbox vacía. No reconstruye eventos anteriores, no ejecuta seeds y no borra volúmenes. Desplegar la migración antes de ejecutar el backend actualizado. Regenerar el cliente desde Prisma sin editar archivos generados a mano.

## Diseño mínimo y concurrencia

1. Añadir un servicio común de auditoría en el backend que opere sobre el `TransactionClient` recibido. No abrir una transacción independiente ni usar el cliente global para guardar el evento.
2. Para una incidencia existente, adquirir bloqueo de fila `SELECT ... FOR UPDATE` parametrizado dentro de la transacción, antes de leer el estado previo, validar el negocio y modificarlo. Reutilizarlo en estado, prioridad, asignación e imágenes. Operaciones sobre distintas incidencias no comparten un bloqueo global.
3. En el alta, la fila recién creada queda protegida por su propia transacción. Conservar ubicación, dirección e historial inicial en ella.
4. Construir explícitamente el evento a partir de los valores leídos bajo bloqueo y el resultado del cambio. Incrementar una vez el contador y guardar el evento en esa misma transacción. Si cualquier paso falla, revierte todo, incluido el incremento. La primera operación auditada de una incidencia antigua tiene versión 1.
5. Devolver la respuesta existente tras el commit. Conservar la conciliación de creación/fotos ante resultado incierto: solo recuperar lo ya confirmado, sin reinsertar ni incrementar de nuevo.

El servicio común centraliza construcción tipada, UUID, fecha, motivo, límites y escritura, usando únicamente dependencias existentes. La validación no requiere importar código ni cliente Prisma de `audit-service`.

### Contenido del evento

Aplicar exactamente el [contrato v1](../../../../../docs/auditoria/contratos.md): `schemaVersion`, `eventId`, `incidentId`, `incidentVersion`, `action`, `actor`, `occurredAt`, `correlationId`, `reason`, `changes`, sin propiedades extra. Tamaño máximo UTF-8: 64 KiB.

- Alta: siete campos del contrato con `before=null`; estado/prioridad iniciales y asignación inicial. No emitir además un evento de estado.
- Estado: solo `status`, con valores distintos y motivo obligatorio.
- Prioridad: solo `priority`, previa/nueva y motivo; incluir la operación automática existente. Conservar las operaciones aceptadas con igual prioridad.
- Asignación: departamento, equipo y técnico anteriores/nuevos; añadir `status` únicamente si cambia. Conservar también el historial de estado actual, sin generar otro evento. Una operación aceptada con destinos iguales sigue auditándose.
- Fotos: arrays completos de UUID anteriores/nuevos, ordenados y sin duplicados. Un evento por tanda nueva confirmada, ninguno al recuperar una clave ya registrada. No guardar bytes, claves S3, MIME ni enlaces temporales en el evento. S3 permanece fuera de la transacción SQL.
- Motivo: trim y máximo 1000 puntos de código Unicode, con indicador `truncated`; no recortar el historial de negocio. Null para alta/fotos y comentario ausente de asignación.
- Excluir título, descripción, dirección, coordenadas, nombres, contactos, tokens, contraseñas y objetos HTTP completos. No registrar motivos/cuerpos del evento en logs.

## Criterios de aceptación

1. La migración preserva los datos existentes y crea contador/outbox con unicidad y límites de versión. Las entidades públicas no exponen el contador ni JSON de eventos.
2. Toda operación confirmada del inventario guarda exactamente un evento v1 junto al cambio y sus historiales, incluidos cambios automáticos y efectos de asignación.
3. Un fallo al insertar el evento revierte negocio, fotos SQL, historiales y contador. Operaciones inválidas o no autorizadas no dejan eventos ni consumen versiones confirmadas.
4. Operaciones concurrentes sobre la misma incidencia usan versiones distintas y consecutivas; sus `before` reflejan el estado confirmado precedente, también entre tipos de operación diferentes.
5. Los eventos respetan identidad, cambios exactos, límites y exclusiones del contrato. No se atribuye una operación a una identidad de desarrollo ni a un propietario que no la ejecutó.
6. La idempotencia y conciliación de fotos y creación no crean eventos adicionales; se mantiene el comportamiento de limpieza S3 y los historiales actuales.
7. El backend puede guardar pendientes sin RabbitMQ ni `audit-service`; no hay conexiones ni dependencias de mensajería nuevas. Pruebas y documentación distinguen lo comprobado de lo pendiente.

## Estrategia de verificación

- Unitarias en `backend/test/`: evento y límites (incluido Unicode), propagación del actor real, autorización, alta/estado/prioridad manual y automática/asignación/fotos, fallos y conciliación, ausencia de datos excluidos y mantenimiento de los historiales.
- Pruebas de atomicidad con dobles que reviertan el estado; no presentar un doble con transacciones encoladas como demostración de concurrencia PostgreSQL.
- Para #256, comprobación focalizada con PostgreSQL aislado: migraciones sobre datos previos, rollback al fallar la outbox y operaciones concurrentes que mezclen estado/prioridad/asignación/fotos. No usar la base habitual ni AWS real. Si no puede ejecutarse, dejar verificación real pendiente y procedimiento reproducible.
- Esquema Prisma, tipos, `pnpm test`, `pnpm run lint`, `pnpm run build`, enlaces y `git diff --check`. No iniciar pruebas HTTP e2e ni servicios ajenos.

Los resultados y la confirmación de implementación se registran únicamente en [plan.md](plan.md).
