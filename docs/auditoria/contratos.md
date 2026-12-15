# Contratos de auditoría

- Responsable: Artina (`artina09`), con asistencia de Codex.
- Fecha de revisión: 2026-12-13.
- Estado: contrato definido en #247; productor transaccional implementado en #251, publicador en #257 y consumidor en #262, con verificación real completada por Artina según sus planes. Consultas implementadas en #267; verificación real de consultas y regresión del consumidor completadas por Artina según su plan. Su activación y credenciales son explícitas.
- Referencias: [issue #246](https://github.com/PulsadorUrbano/urban-pulse/issues/246), [spec](../spec/features/08-12-26-infraestructura-auditoria/spec.md), [plan](../spec/features/08-12-26-infraestructura-auditoria/plan.md), [diseño](../disenyo/disenyo.md) y [ADR 0011](../adr/0011-microservicio-auditoria.md).
- Base revisada para #262: `dev` en `e13ded05`; se conservan los contratos del productor/publicador ya integrados.

## Alcance e inventario de operaciones

El backend será el productor inicial. Solo las operaciones de negocio confirmadas producirán eventos, guardados junto al cambio en una transacción mediante outbox. Este documento no modifica las rutas existentes ni sus permisos.

| Operación existente | Acción del evento | Actor | Contenido que debe conservarse |
| --- | --- | --- | --- |
| [POST /incidents](../../backend/docs/spec/endpoint/post-incidents/README.md) | `incident.created` | Usuario ciudadano autenticado | Estado y prioridad iniciales, categoría, activo y asignación inicial |
| [PATCH status](../../backend/docs/spec/endpoint/patch-incidents-id-status/README.md) | `incident.status_changed` | Usuario autorizado para la transición | Estado anterior/nuevo y motivo |
| [PATCH priority](../../backend/docs/spec/endpoint/patch-incidents-id-priority/README.md) | `incident.priority_changed` | Usuario admin/administrative | Prioridad anterior/nueva y motivo |
| `cambiarPrioridadAutomatica` en el [servicio](../../backend/src/incidents/incidents.service.ts) | `incident.priority_changed` | Servicio `backend.priority` | Prioridad anterior/nueva y motivo; operación interna sin ruta pública ni planificador observado |
| [PATCH assignment](../../backend/docs/spec/endpoint/patch-incidents-id-assignment/README.md) | `incident.assignment_changed` | Usuario admin/administrative/department autorizado | Departamento, equipo y técnico anteriores/nuevos; estado si también cambia y comentario opcional |
| [POST images](../../backend/docs/spec/endpoint/post-incidents-id-images/README.md) | `incident.images_added` | Usuario ciudadano propietario | UUID de las imágenes confirmadas en PostgreSQL; sin archivos ni referencias de almacenamiento |

Una operación confirmada produce un evento, incluidos sus efectos secundarios. El alta ya incluye `reported`: no emitir además `incident.status_changed`. Asignar puede dejar el estado `assigned` y limpiar un técnico anterior al cambiar equipo; conservar todo en el evento de asignación, sin emitir otro evento por el historial de estado. Una tanda de fotos produce un evento, no uno por archivo.

Un reintento de fotos que recupera una tanda ya registrada no crea evento ni versión nuevos. La subida a S3 y su limpieza provisional no se auditan como cambios de incidencia; el evento se guarda en la transacción SQL que confirma las imágenes. El resultado incierto de un commit se concilia conservando los identificadores originales, sin crear otro evento para el mismo cambio.

La prioridad y la asignación actuales pueden registrar operaciones aceptadas aunque los valores finales coincidan con los anteriores. Conservarlas como un evento con `before` igual a `after`; los indicadores medirán operaciones confirmadas, no necesariamente valores distintos. No cambiar este comportamiento de negocio desde auditoría.

No generan eventos de esta versión: consultas, login, errores, transacciones revertidas, firma de URL o limpieza de objetos S3. Las escrituras directas por SQL y los seeds no quedan cubiertos automáticamente. No se importará historial anterior a la activación. La unificación/separación de reportes y los cambios de contexto son propuestas: necesitarán acordar sus acciones, campos y productor cuando se implementen; no se inventan eventos para ellas aquí.

## Evento versión 1

Formato JSON UTF-8, sin propiedades desconocidas, claves duplicadas ni conversiones implícitas. Tamaño máximo del cuerpo: 64 KiB. Los límites de texto se cuentan en puntos de código Unicode. Los UUID se representan con guiones y letras minúsculas; productores generan UUID v4 para eventos y correlación. Los identificadores de entidades conservan su UUID original.

Precisiones aprobadas para #262: el consumidor exige UUID v4 en `eventId` y `correlationId`, y UUID de versiones 1–8 con variante válida en entidades; comprueba claves duplicadas tras decodificar escapes, antes de construir el objeto. Solo admite cadenas Unicode bien formadas y sin U+0000, representables en texto/JSONB de PostgreSQL, y fechas de años 0001–9999. No transforma ni repara cuerpos inválidos: se conservan sus bytes originales en fallidos. Los números deben representar enteros seguros exactos, sin aceptar fracciones que el redondeo de JavaScript convierta en enteros.

| Campo | Tipo | Obligatorio y reglas |
| --- | --- | --- |
| `schemaVersion` | entero | Obligatorio, exactamente `1`; identifica este formato |
| `eventId` | UUID | Obligatorio; identidad estable del evento, también `messageId` del mensaje |
| `incidentId` | UUID | Obligatorio; mismo identificador que en el backend |
| `incidentVersion` | entero seguro positivo | Obligatorio, de 1 a 9007199254740991; secuencia de auditoría de esa incidencia |
| `action` | string | Obligatorio; una de las cinco acciones del inventario |
| `actor` | objeto | Obligatorio; variante usuario o servicio descrita abajo |
| `occurredAt` | string | Obligatorio; fecha asignada por el backend dentro de la operación, formato `YYYY-MM-DDTHH:mm:ss.SSSZ`, fecha real UTC |
| `correlationId` | UUID | Obligatorio; generado o validado por el backend; compartido por los eventos de una operación coordinada |
| `reason` | objeto o null | Obligatorio; `{ "text": string, "truncated": boolean }` o null según la acción |
| `changes` | objeto | Obligatorio; conjunto exacto de campos permitido para la acción |

No se envía `receivedAt`: auditoría lo asignará al insertar por primera vez, con el mismo formato UTC y precisión de milisegundos. Una entrega repetida no actualiza la fecha de recepción. No se exige que `receivedAt >= occurredAt`, porque los relojes de servicios diferentes pueden estar desajustados; no usar su diferencia como prueba de causalidad.

La recepción/almacenamiento de #263 se representa con esa primera inserción y su `receivedAt` asignado por SQL; no existe otra fecha `storedAt` ni se mide el instante físico del commit.

### Actor e identidad

| Variante | Forma exacta | Origen |
| --- | --- | --- |
| Usuario | `{ "type": "user", "id": "UUID", "role": "civic" }` | UUID y rol vigentes verificados por backend; nunca un actor enviado en el cuerpo del cliente |
| Servicio | `{ "type": "service", "id": "backend.priority" }` | Identidad fija del proceso automático; no inventar un UUID de usuario ni un rol humano |

`role` para esta versión admite `civic`, `admin`, `administrative`, `department`, `team`, `technician` y `analyst`, aunque los permisos de negocio limitan quién produce cada acción. `incident.created` e `incident.images_added` usan actor ciudadano; estado y asignación usan usuario autorizado; prioridad admite usuario autorizado o `backend.priority`. El consumidor valida estas combinaciones, pero no consulta membresías actuales ni reautoriza una operación histórica.

No incluir nombre, email ni teléfono. El UUID permite identificar históricamente al actor aunque su cuenta cambie o deje de estar activa. No hay claves foráneas hacia usuarios o incidencias de la base principal. El rol histórico del actor no concede permisos al lector del dashboard. El rol lector `auditor` se incorpora en #268 al enum del backend, sin ampliar actores históricos v1.

La excepción local `DEV_MODE` no prueba una identidad autenticada. Las pruebas reales de identidad y permisos deberán realizarse sin ese bypass; no sustituir un actor desconocido por el propietario de la incidencia.

### Versiones, concurrencia y reentrega

- `schemaVersion` cambia al cambiar el contrato de forma incompatible; una versión desconocida se conserva como fallida para revisión, sin reinterpretarla como versión 1.
- `incidentVersion` se incrementará una vez por evento en la misma transacción que el cambio y su outbox. Serializar la asignación de versiones por incidencia, también entre cambios de prioridad, estado, asignación e imágenes. Un rollback no consume una versión confirmada.
- La primera operación auditada de cada incidencia usa versión 1, incluso si la incidencia existía antes de la activación. Versión 1 no implica necesariamente creación.
- Un reenvío conserva exactamente cuerpo, UUID, versión y fecha de ocurrencia. El transporte puede repetir y desordenar entregas. No se garantiza entrega exactamente una vez.
- `eventId` será único en `audit-db`. Un duplicado con el mismo contenido se reconoce sin insertar otro registro ni modificarlo. Mismo UUID con contenido diferente es un conflicto que se conserva para revisión, sin sobrescribir el original.
- También será única la pareja `(incidentId, incidentVersion)`. Otro UUID para una versión ya registrada es un conflicto del productor, no un duplicado válido. Esta restricción permite detectar asignación incorrecta de versiones.
- Se permite recibir versión 3 antes de la 2. Guardar la válida sin exigir que el anterior ya exista; los huecos no se rellenan con eventos ficticios. El orden causal por incidencia es `incidentVersion`.
- La confirmación de consumo se emitirá después del commit en auditoría. Los mensajes inválidos o conflictivos no se descartan ni reintentan indefinidamente en caliente: su recuperación corresponde a las issues de mensajería.

### Cambios admitidos

Cada campo de `changes` tiene forma `{ "before": valor, "after": valor }`. Las dos claves son obligatorias, incluido cuando el valor es null. No se aceptan campos arbitrarios ni estructuras copiadas de entidades completas.

| Campo | Tipo del valor | Uso |
| --- | --- | --- |
| `status` | `reported`, `validated`, `rejected`, `assigned`, `in_progress`, `resolved`, `reopened` o `closed` | Alta, estado y efecto secundario de asignación |
| `priority` | `low`, `medium` o `high` | Alta y prioridad |
| `categoryId`, `urbanAssetId`, `departmentId`, `teamId`, `technicianId` | UUID o null | Referencias del alta y asignación según la acción |
| `imageIds` | array de UUID, sin repetidos, máximo 8 | Imágenes; se ordena lexicográficamente para una serialización reproducible |

| Acción | Claves exactas de `changes` y reglas |
| --- | --- |
| `incident.created` | `status`, `priority`, `categoryId`, `urbanAssetId`, `departmentId`, `teamId`, `technicianId`; todos los `before` son null. `after.status = reported`, `after.priority = low` y asignación inicial null según el alta actual. Categoría/activo pueden ser null. |
| `incident.status_changed` | Solo `status`; valores no nulos y distintos. Las transiciones las autoriza el backend. |
| `incident.priority_changed` | Solo `priority`; valores no nulos. Se acepta igualdad si la operación de negocio se confirmó. |
| `incident.assignment_changed` | Siempre `departmentId`, `teamId`, `technicianId`, aun si alguno no cambió; `status` solo si cambia como consecuencia. Departamento/equipo nuevos no nulos, técnico nuevo nullable. Si se incluye estado, el nuevo es `assigned`. |
| `incident.images_added` | Solo `imageIds`; `before` contiene los UUID previamente registrados y `after` su unión con la nueva tanda. El conjunto previo debe estar incluido y se añade al menos un UUID. No incluir metadatos de S3. |

Null significa ausencia del valor, no campo omitido ni cadena vacía. La única excepción a los tipos no nulos es el `before` del alta. Los valores anteriores se leen y protegen dentro de la transacción de negocio; no se reconstruyen a partir del último evento recibido, que puede estar retrasado o desordenado.

### Motivo y datos excluidos

`reason` es null para alta e imágenes. Estado y prioridad requieren objeto con texto no vacío; asignación permite null. Aplicar trim al motivo que ya acepta el dominio, conservar como máximo 1000 puntos de código y marcar `truncated=true` si se ha recortado; si no, `false`. Este recorte se aplica a la copia de auditoría y no modifica ni rechaza el motivo de negocio. El texto se trata como texto plano, nunca como HTML.

El consumidor comprueba el motivo ya normalizado: sin blancos iniciales, máximo 1000 puntos de código y longitud exactamente 1000 si `truncated=true`. Si no está truncado, tampoco admite blancos finales. Si está truncado, el corte puede terminar en un blanco: el productor aplica trim antes de truncar, por lo que se conserva ese final sin volver a recortarlo. No puede comprobar el texto anterior al recorte. Estas precisiones y las de representabilidad se documentan en el [spec de #262](../spec/features/26-12-13-consumidor-auditoria/spec.md), aprobado el 2026-12-13; la precisión del blanco final se contrastó con el productor al verificar #266.

Los motivos y comentarios son texto libre y pueden contener información personal introducida por el usuario: el límite no anonimiza su contenido. Su conservación es intencionada para explicar la operación y queda restringida a lectores autorizados. No deben registrarse en logs ni etiquetas de métricas.

Se excluyen título, descripción, dirección, coordenadas, contenido de imágenes, nombre de usuario, contactos, contraseñas, hashes, JWT, cabeceras, credenciales, claves S3 y URL firmadas. No copiar el cuerpo HTTP como metadatos, ni incluir datos adicionales en `changes`, `actor` o campos libres. Esta lista de campos admitidos no evita que un usuario escriba datos personales en un motivo: no prometer anonimización automática.

### Ejemplos válidos

Alta confirmada:

```json
{
  "schemaVersion": 1,
  "eventId": "11111111-1111-4111-8111-111111111111",
  "incidentId": "22222222-2222-4222-8222-222222222222",
  "incidentVersion": 1,
  "action": "incident.created",
  "actor": { "type": "user", "id": "33333333-3333-4333-8333-333333333333", "role": "civic" },
  "occurredAt": "2026-12-08T10:00:00.000Z",
  "correlationId": "44444444-4444-4444-8444-444444444444",
  "reason": null,
  "changes": {
    "status": { "before": null, "after": "reported" },
    "priority": { "before": null, "after": "low" },
    "categoryId": { "before": null, "after": null },
    "urbanAssetId": { "before": null, "after": null },
    "departmentId": { "before": null, "after": null },
    "teamId": { "before": null, "after": null },
    "technicianId": { "before": null, "after": null }
  }
}
```

Cambio automático sobre una incidencia validada previamente; se presupone que la validación produjo la versión 2:

```json
{
  "schemaVersion": 1,
  "eventId": "55555555-5555-4555-8555-555555555555",
  "incidentId": "22222222-2222-4222-8222-222222222222",
  "incidentVersion": 3,
  "action": "incident.priority_changed",
  "actor": { "type": "service", "id": "backend.priority" },
  "occurredAt": "2026-12-08T10:02:00.000Z",
  "correlationId": "66666666-6666-4666-8666-666666666666",
  "reason": { "text": "Priorización automática", "truncated": false },
  "changes": { "priority": { "before": "low", "after": "high" } }
}
```

Se rechazan: `schemaVersion=2`, versión de incidencia cero/fraccionaria, fechas imposibles o sin `Z`, UUID inválido, usuario sin rol, servicio con rol, acción desconocida, valores nulos de prioridad, `before` ausente, `title` en `changes`, un motivo vacío cuando es obligatorio o arrays de imágenes repetidas. Un fallo de base o red es transitorio, no convierte un mensaje válido en inválido.

## Transporte RabbitMQ

El publicador de #257 conserva el JSON original de la outbox. Usa exchange durable `urbanpulse.audit` (`direct`), cola durable classic `urbanpulse.audit.events` y binding `incident.event`, sin TTL ni descarte por capacidad. Declara la topología al conectar; no requiere que exista un consumidor.

Publica JSON UTF-8 con `mandatory=true`, `persistent=true`, `messageId=eventId`, correlación original y `type=action`. Solo marca publicado tras publisher confirm positivo sin `basic.return`. Un ack del broker no acredita consumo ni persistencia en audit-db. El retorno por falta de destino, nack, cierre o timeout conserva el pendiente; los reintentos mantienen UUID, versión y fecha. Puede haber entregas repetidas o fuera de orden.

La conexión del productor es opcional, activada mediante `AUDIT_PUBLISHER_ENABLED=true` y `AUDIT_RABBITMQ_URL`. La caída del broker no bloquea el arranque HTTP ni las escrituras transaccionales.

El consumidor de #262 se activa independientemente con `AUDIT_CONSUMER_ENABLED=true` y la URL AMQP en audit-service. Confirma tras commit o conciliación idéntica. Los transitorios usan la cola durable classic `urbanpulse.audit.retry` (binding `incident.retry`) hasta tres veces con esperas 1/5/30 segundos; inválidos, conflictos y agotados se conservan en `urbanpulse.audit.failed` (binding `incident.failed`). Ambas comparten el exchange existente, sin TTL, DLX ni descarte por capacidad. El cuerpo sigue siendo el original sin sobre JSON; las cabeceras reservadas x-audit-* contienen contador, no-antes, huella de fallo, código seguro y reenvíos, sin datos personales añadidos. Los traslados requieren publisher confirm positivo sin basic.return antes de retirar el original; no se presume que un dead-lettering predeterminado conserve el mensaje. Un resultado incierto puede duplicar entregas, no debe descartarlas.

El [README de auditoría](../../audit-service/README.md#consumidor-y-recuperación) concreta configuración, prefetch, cierre, límites y CLI de inspección/reenvío por huella (una entrega, lote máximo 100 y un ciclo manual por cadena). No se cambian UUID, versión, cuerpo ni occurredAt. Las consultas HTTP protegidas se implementan en #267; el frontend del dashboard corresponde a #273.

Estado de #257 y verificaciones: [plan del publicador](../spec/features/26-12-09-publicador-outbox-auditoria/plan.md).

## Consultas previstas a través del backend

Todas las rutas requieren JWT válido y usuario activo con rol vigente `admin` o `auditor`. El backend verifica los permisos actuales en PostgreSQL y autentica su llamada interna a auditoría; no basta con ocultar el menú web ni con confiar en el rol del token. El mecanismo de autenticación interna se implementará y documentará en #269; no se expone el servicio directamente al navegador. No hay operaciones públicas de escritura, edición o borrado de eventos.

### Filtros comunes

| Parámetro | Formato | Semántica |
| --- | --- | --- |
| `incidentId` | UUID | Coincidencia exacta de incidencia |
| `actorType` | `user` o `service` | Tipo de actor |
| `actorId` | UUID de usuario o `backend.priority` | Requiere `actorType`; filtra identidad exacta, nunca nombre |
| `action` | Una acción del inventario | Coincidencia exacta |
| `from`, `to` | Día UTC `YYYY-MM-DD` real | Filtran `occurredAt`: desde las 00:00 de `from` inclusive hasta las 00:00 del día posterior a `to` exclusivo |

Combinar filtros por intersección. Se admite solo un valor por parámetro; rechazar desconocidos, repetidos, anidados, vacíos o tipos incorrectos. Normalizar UUID a minúsculas. No admitir un `actorId` incompatible con el tipo, ni `from > to`. En listado los extremos temporales son opcionales; estadísticas exige un rango acotado según se indica abajo.

### GET /audit/events

Admite filtros comunes, `limit` entero de 1 a 100 (20 por defecto) y `cursor` opaco de hasta 4096 caracteres. Orden fijo `occurredAt DESC, eventId DESC`; para causalidad de una incidencia usar su versión, ya que las fechas pueden coincidir o desordenarse. Sin número de página, offset, orden configurable ni total calculado a partir de la página.

Respuesta `200`:

```json
{
  "items": [],
  "limit": 20,
  "nextCursor": null,
  "coverageStartedAt": null,
  "consistency": "eventual"
}
```

Cada elemento de `items` contiene `eventId`, `incidentId`, `incidentVersion`, `action`, `actor`, `occurredAt` y `receivedAt`. El motivo y los cambios se obtienen en el detalle. La búsqueda de un UUID de incidencia sin eventos devuelve página vacía, sin consultar si existe en la base principal.

El cursor identifica el último par de orden y queda ligado a los filtros normalizados de la consulta inicial. Debe validarse su estructura y protegerse frente a manipulación antes de usarlo, sin ejecutar filtros o fragmentos SQL aportados por el cliente. Cambiar filtros exige reiniciar paginación; cambiar `limit` se permite. Cursor malformado, manipulado o con filtros diferentes devuelve `400`.

Paginación por clave: la página siguiente solo contiene pares estrictamente menores que el último devuelto. Las filas son inmutables: no se repiten eventos entre páginas de un recorrido. No es una instantánea del historial: las entregas tardías que queden por delante del cursor se verán al refrescar desde la primera página, y las que queden detrás pueden aparecer en páginas posteriores. No afirmar completitud por disponer de una última página.

`nextCursor` es string solo si hay más elementos disponibles en esa consulta; si no, null. `coverageStartedAt` es la fecha UTC de activación confirmada de la cobertura global o null si aún no se conoce, nunca la fecha del primer evento recibido. Los datos pueden tener retrasos incluso con cobertura conocida; `consistency` vale siempre `eventual`.

### GET /audit/events/:eventId

UUID obligatorio, sin parámetros de consulta. Devuelve `200` con todos los campos del evento versión 1 y `receivedAt`. No añade objetos de usuario, incidencia ni URL temporales. Ausente: `404`; UUID inválido: `400`. Los eventos permanecen consultables aunque cambien las entidades originales.

### GET /audit/statistics

Admite los filtros comunes y `granularity=day|week|month`, por defecto `day`; rechaza `limit` y `cursor`. Si se omiten ambos extremos, usar los últimos 30 días UTC incluyendo hoy. Si se aporta uno solo, `400`. El rango completo no puede superar 366 días naturales inclusivos.

Respuesta `200` con `total` (entero no negativo), `byAction` (array `{action,count}` para las cinco acciones, también las de cero), `series` (array `{start,end,count}`), `from`, `to`, `granularity`, `coverageStartedAt` y `consistency`. `from` y `to` son los días efectivos del filtro; cobertura y consistencia tienen la misma semántica que el listado.

Cada evento persistido cuenta una vez; las reentregas no incrementan contadores. Aplicar todos los filtros al conjunto completo, no a una página de eventos. Agrupar la serie por `occurredAt` en UTC: días desde medianoche, semanas desde el lunes y meses desde el día 1. Los intervalos son `[start,end)` y se recortan a los extremos efectivos del rango; incluir intervalos de cero y ordenar por inicio ascendente. La suma de la serie y de `byAction` debe coincidir con `total` dentro de la misma consulta; obtener los agregados desde una vista consistente de los datos.

Las consultas independientes de listado/estadísticas pueden observar nuevas entregas entre llamadas; no se garantiza que compartan una instantánea. Un resultado sin eventos devuelve total cero, cinco acciones con cero y los intervalos vacíos correspondientes. Un fallo del almacenamiento devuelve `503`, no ceros ficticios.

### Errores HTTP

| Código | Condición |
| --- | --- |
| `400` | UUID, fechas, rango, filtros, granularidad, límite o cursor inválidos |
| `401` | JWT ausente/inválido/expirado, usuario inexistente o inactivo |
| `403` | Usuario activo con rol distinto de admin/auditor |
| `404` | UUID de evento válido sin registro, exclusivamente en detalle |
| `503` | Base, servicio o comunicación interna no disponibles, incluido timeout |

Cuerpo común: `{ "statusCode": 400, "code": "AUDIT_INVALID_QUERY", "message": "Consulta de auditoría no válida.", "correlationId": "UUID" }`. Códigos estables por estado: `AUDIT_INVALID_QUERY`, `AUDIT_UNAUTHENTICATED`, `AUDIT_FORBIDDEN`, `AUDIT_EVENT_NOT_FOUND` y `AUDIT_UNAVAILABLE`. No incluir trazas, SQL, tokens, URL internas ni contenido de eventos en los errores.

## Verificación y dependencias de implementación

- #247 entrega este contrato documental, sin instalar dependencias ni ejecutar servicios.
- #249 lo traducirá a tipos persistentes, columnas, JSONB, unicidad de evento y de versión por incidencia, e índices de consulta.
- Las issues de outbox implementarán asignación transaccional de versión y captura de los valores anteriores, incluyendo fotos y efectos secundarios; mantener los historiales actuales.
- Las issues de mensajería comprobarán reentregas idénticas, conflictos, huecos, versiones fuera de orden y conservación de mensajes inválidos.
- #267 y sus subissues implementarán permisos, autenticación interna, consultas, agregados y OpenAPI; comprobar cursor, días UTC, límites, huecos temporales, vacío y errores con datos conocidos.
- La cobertura y los retrasos conocidos se conectarán al dashboard al implementar su issue. No presentar disponibilidad del proceso como prueba de cobertura completa del historial.

## Decisiones de consulta aprobadas en #267

Spec y plan aprobados por Artina el 2026-12-13: [consultas](../spec/features/26-12-13-consultas-auditoria/spec.md). Se mantienen formas públicas v1. Comunicación interna: tres rutas GET /internal/audit/events, /internal/audit/events/:eventId y /internal/audit/statistics, todas con Bearer AUDIT_INTERNAL_TOKEN (32 bytes aleatorios base64url). Activación AUDIT_QUERY_ENABLED en ambos procesos; desactivado no se registran consultas internas y el backend autorizado responde 503. Salud mantiene acceso. HTTP solo local con aceptación explícita; HTTPS fuera de ese entorno.

Cursores AES-256-GCM con clave independiente AUDIT_CURSOR_SECRET y filtros canónicos; rotar clave obliga a reiniciar paginación. Cobertura desconocida permanece null, sin deducir activación. Mensajes estables: 401 «Autenticación de auditoría requerida.», 403 «Acceso a auditoría no permitido.», 404 «Evento de auditoría no encontrado.», 503 «Auditoría no disponible temporalmente.». Consultas/errores usan Cache-Control: no-store. El rol lector auditor no se añade a actores históricos productores v1.

Privacidad de telemetría: /audit y sus subrutas se excluyen de la captura HTTP automática de Observe para no registrar URLs con filtros o cursores. Se conserva el logger HTTP de plantilla de ruta, estado y duración; no se verificó un colector externo.
