# 2026-12-09 - Especificación: publicar los eventos pendientes en RabbitMQ

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA: GPT-6; variante exacta no disponible.
- Estado: aprobado por Artina e implementado y verificado el 2026-12-09 para #257 y #258–#261. Resultados y limitaciones en plan.md.
- Última actualización: 2026-12-09.
- Rama: `feature/publicador-outbox-auditoria`, desde `feature/outbox-auditoria` en `a7a36a9`.
- Issue: [#257](https://github.com/PulsadorUrbano/urban-pulse/issues/257); subissues #258, #259, #260 y #261.
- Plan: [plan.md](plan.md).
- Referencias: [contratos](../../../auditoria/contratos.md), [diseño](../../../disenyo/disenyo.md), [ADR 0011](../../../adr/0011-microservicio-auditoria.md), [outbox](../../../../backend/docs/spec/features/26-12-08-outbox-auditoria/spec.md).

## Objetivo y decisiones vigentes

Enviar los eventos ya confirmados de `audit_outbox` a RabbitMQ sin condicionar las operaciones de negocio a la disponibilidad del broker. Conservar los pendientes ante fallos y recuperarlos automáticamente, incluso tras reiniciar el backend.

El alcance comprende código, migración y pruebas del backend, además de configuración compartida de Compose, ejemplos de entorno y contrato de transporte. Por esa intervención en infraestructura general, spec y plan se guardan juntos en la raíz. No se modifica la aplicación de `audit-service`.

- Mantener exactamente el evento JSON almacenado: no reconstruirlo desde la incidencia, regenerar UUID, actualizar `occurredAt` ni incrementar `incidentVersion` al publicar o reintentar.
- Mantener la autenticación real y permisos vigentes de las cinco escrituras auditadas, incluso con `DEV_MODE`, y su Authorize de Swagger.
- Publicar fuera de la transacción de negocio y fuera de la transacción de reserva del publicador.
- La entrega puede repetirse y desordenarse. Una confirmación perdida o un fallo al marcar en SQL pueden ocasionar reenvío. No se garantiza exactamente una vez ni inserción en `audit-db` por haber publicado.
- Fuera de alcance: consumidor de #262, confirmación de consumo de producción, consultas, dashboard, limpieza de outbox, importación de históricos, despliegue y mediciones de producción.
- Las decisiones concretas de topología, tiempos y reserva fueron aprobadas por Artina el 2026-12-09.

## Contexto verificado

- Las PRs [#292](https://github.com/PulsadorUrbano/urban-pulse/pull/292) y [#293](https://github.com/PulsadorUrbano/urban-pulse/pull/293) están abiertas y no integradas el 2026-12-09. Ambas apuntan a `dev` en `9fbbc59`; sus puntas son `0b0a785` y `a7a36a9`. La base local de outbox coincide con la punta remota consultada mediante GitHub.
- `OutboxAuditoriaService` registra un JSON v1 completo mediante el TransactionClient de negocio. La tabla conserva UUID, incidencia, versión, cuerpo, creación y publicación nullable. Todavía no existen campos de reserva/reintento ni cliente AMQP.
- El backend usa NestJS 12, Prisma 7.10.1, TypeScript estricto/ESM, Vitest 4 y pnpm 10.34.8. Se propone añadir `amqplib` y sus tipos, con versiones fijadas en el lockfile tras comprobar compatibilidad.
- Compose ya incorpora RabbitMQ 4 con volumen, vhost `audit` y perfil opcional `audit`; el backend solo depende de PostgreSQL. Mantener ese desacoplamiento de arranque.
- ADR 0011 sigue registrado como propuesto; implementar esta issue no cambia su estado de aprobación.

## Contrato HTTP e identidad

No se crean ni modifican endpoints, respuestas, permisos o campos públicos. El publicador es un trabajador interno de `AuditoriaModule` y usa el actor histórico ya guardado; no reautoriza ni sustituye identidades.

## Contrato de transporte y topología (#258)

| Elemento | Propuesta |
| --- | --- |
| Protocolo | AMQP 0-9-1 mediante `amqplib`; canal con publisher confirms |
| Exchange | `urbanpulse.audit`, tipo `direct`, durable, sin auto-delete |
| Cola | `urbanpulse.audit.events`, durable, no exclusiva, sin auto-delete |
| Binding | Clave fija `incident.event`, compartida por las cinco acciones; la acción sigue en el cuerpo |
| Publicación | `mandatory=true`, `persistent=true`, `contentType=application/json`, `contentEncoding=utf-8` |
| Identificadores | `messageId=eventId`, `correlationId` original, `type=action`; sin datos personales adicionales en cabeceras |
| Cuerpo | JSON UTF-8 del campo `evento`, sin sobre ni campos añadidos; máximo vigente de 64 KiB |

Declarar exchange, cola y binding al conectar/reconectar antes de publicar, de forma idempotente. No configurar TTL, límite que descarte mensajes ni cola exclusiva ligada al proceso. El tipo propuesto de cola es classic, sin imponer disponibilidad de un clúster; durabilidad local no equivale a alta disponibilidad. La cola puede acumular eventos aunque #262 no esté implementada.

El retorno booleano de `publish` indica presión del búfer, no confirmación. Respetar esa presión sin volver a enviar el mismo intento. Mantener como máximo un envío en vuelo por trabajador/canal para correlacionar retorno y confirmación de forma simple. Un `basic.return` invalida el intento aunque después llegue un ack; RabbitMQ envía el retorno antes de la confirmación correspondiente. Un nack, cierre, timeout o error de conexión también impide marcar publicado.

No usar alternate exchange: `mandatory` y la topología acordada deben permitir detectar mensajes sin destino. Verificarlo retirando temporalmente el binding únicamente en el entorno de pruebas.

## Configuración y ciclo de vida

| Variable nueva | Valor inicial / semántica |
| --- | --- |
| `AUDIT_PUBLISHER_ENABLED` | `false` por defecto; activación explícita independiente de `DEV_MODE` |
| `AUDIT_RABBITMQ_URL` | Vacía si está desactivado; obligatoria al activar. `amqp://` o `amqps://`, con vhost `audit` en el entorno Compose |

Documentar URL interna con host `rabbitmq` en `.env.example` raíz y URL con `localhost` en `backend/.env.example`; codificar caracteres reservados de credenciales. Pasar la configuración al backend sin añadir dependencia de arranque respecto a RabbitMQ ni activar automáticamente el perfil. No modificar `.env` reales ni exponer URL/credenciales en logs.

La configuración local inválida se comunica como error de configuración al activar; un broker inaccesible, credenciales rechazadas o topología incompatible se tratan como indisponibilidad recuperable y no impiden arrancar HTTP. Inicializar el bucle en segundo plano, sin esperar a RabbitMQ en el bootstrap. Desactivado, no abrir conexión ni reservar eventos.

Propuesta inicial de constantes internas comprobables, sin añadir variables innecesarias: sondeo de 1 segundo cuando no hay trabajo, timeout total de conexión/topología de 5 segundos, timeout de confirmación de 5 segundos, heartbeat de 10 segundos y reserva de 30 segundos. Usar espera creciente entre 1 y 60 segundos, con variación aleatoria acotada, tanto para reconectar como para reintentar eventos. El timeout debe invalidar/cerrar el recurso del intento, no solo abandonar una promesa y reutilizar después su canal incierto. Cerrar también cualquier conexión que termine de abrirse después de cancelar su intento.

Al cerrar Nest, detener sondeos y nuevas reservas, cancelar/rechazar esperas de transporte y cerrar canal/conexión con espera acotada. Los intentos incompletos conservan su pendiente y son recuperables al caducar la reserva. No instalar nuevas señales globales por cada instancia.

## Modelos y objetos Prisma (#259 y #260)

Ampliar `EventoOutboxAuditoria` mediante migración aditiva; conservar restricciones de identidad/versión y todos los datos existentes. Usar el tipo generado, sin editar el cliente generado manualmente.

| Campo nuevo | Tipo y valor inicial | Uso |
| --- | --- | --- |
| `intentosPublicacion` | Int no negativo, inicial 0 | Incremento saturado por reserva para evitar desbordamiento; no fija un máximo de reintentos |
| `proximoIntentoPublicacion` | DateTime UTC, inicial `now()` | Momento mínimo persistente para el siguiente intento; pendientes anteriores elegibles tras migrar |
| `tokenPublicacion` | UUID nullable, inicial null | Identifica una reserva concreta y protege actualizaciones tardías |
| `reservaPublicacionHasta` | DateTime UTC nullable, inicial null | Caducidad de la reserva; ambos campos de reserva son null o ambos no null |
| `ultimoErrorPublicacion` | String nullable, inicial null | Código interno acotado de fallo, sin mensaje crudo del broker, cuerpo ni credenciales |

Añadir índice apropiado para pendientes elegibles. Las filas publicadas se conservan; no aplicar retención ni eliminación. El publicador solo modifica metadatos de envío, nunca el cuerpo, UUID, incidencia, versión ni fecha de creación. El productor transaccional existente utiliza los valores por defecto.

## Diseño mínimo: reserva, envío y recuperación

1. Reutilizar `AuditoriaModule` y Prisma. Separar el transporte AMQP del trabajador de outbox con dos servicios pequeños, sin framework de colas, cron ni paquete compartido entre aplicaciones.
2. Reservar un pendiente elegible mediante SQL parametrizado con `FOR UPDATE SKIP LOCKED` y actualización atómica en transacción corta. Ordenar por próxima fecha, creación e ID; omitir reservas vigentes y publicados. Usar el reloj de PostgreSQL para elegibilidad, reservas y vencimientos.
3. Generar un token nuevo por reserva. Incrementar intentos y persistir la próxima fecha antes del envío para que una caída no pierda toda la espera. Confirmar la reserva y liberar los bloqueos SQL antes de contactar con RabbitMQ. No bloquear filas de `Incident`.
4. Publicar el JSON almacenado y esperar confirmación positiva sin retorno. No enviar múltiples pendientes en paralelo desde el mismo trabajador. Varios procesos pueden reservar filas distintas.
5. Marcar `fechaPublicacion` únicamente si el intento fue confirmado y enrutado y la fila sigue pendiente con el mismo token y reserva vigente. Limpiar reserva y último error al confirmar. Un trabajador cuyo token haya sido sustituido o haya caducado no puede marcar ni liberar la reserva de otro.
6. Ante fallo, mantener `fechaPublicacion=null`, registrar un código seguro, aplicar espera creciente persistente y liberar la reserva solo si todavía pertenece al intento. Si falla esta actualización SQL, dejar que caduque la reserva. Si no se sabe si el marcado de éxito hizo commit, no sobrescribirlo: una selección posterior solo recoge filas pendientes.
7. Tras reinicio, recuperar automáticamente pendientes cuya próxima fecha haya llegado y cuya reserva esté ausente o caducada. No depender de una lista en memoria ni descartar eventos después de cierto número de intentos. Un fallo de fila debe permitir avanzar a otros pendientes mediante la próxima fecha.

El vencimiento puede permitir otro envío mientras un proceso antiguo reanuda su trabajo. El token protege la escritura SQL; no evita duplicados físicos en RabbitMQ. El consumidor de #262 tendrá que resolverlos mediante `eventId` y restricciones persistentes. No imponer orden global entre trabajadores: la causalidad por incidencia se conserva en `incidentVersion`.

## Criterios de aceptación

1. Backend con publicador desactivado no usa RabbitMQ; activado puede arrancar y seguir confirmando cambios/outbox con broker inaccesible.
2. Topología durable y mensajes persistentes; todos los intentos conservan cuerpo e identificadores originales y no crean otras versiones.
3. Dos trabajadores coordinan reservas de filas; no mantienen bloqueos SQL durante el transporte. Solo el propietario vigente modifica el resultado del intento.
4. Solo una confirmación positiva sin retorno permite marcar publicado. Broker caído, mensaje sin destino, nack, timeout o confirmación perdida dejan pendiente recuperable.
5. Un fallo de SQL tras el envío o la caída de un trabajador no pierde el evento; puede producir una entrega repetida con el mismo UUID.
6. La espera crece hasta un tope y sobrevive a reinicios; no hay descarte por número de intentos ni bucle de errores en caliente.
7. Migración aditiva preserva outbox y negocio previos; no altera identidad/autorización ni el contrato JSON v1.
8. Cierre acotado, pruebas y documentación coherentes; resultados locales y ejecuciones reales de Artina identificados en el plan.

## Estrategia de verificación

- Unitarias en `backend/test/auditoria/`: ack/return/nack, presión del búfer, timeout y confirmación tardía, desconexión, errores sin filtrar secretos, configuración, cierre, reservas caducadas, token obsoleto y espera persistente mediante reloj controlado.
- Regresión: pruebas completas del backend, build, lint, tipos y esquema Prisma; conservar las pruebas vigentes de outbox e identidad.
- #261 incluye verificador real expresamente solicitado: Compose de prueba separado con PostGIS y RabbitMQ, base nueva por ejecución, puertos dinámicos y credenciales de prueba. Nunca usar la base habitual ni borrar volúmenes.
- Verificar migración sobre pendientes previos y reaplicación; dos trabajadores reales; publicación/persistencia tras reiniciar broker; caída y recuperación; binding ausente con return+ack; caída de trabajador y recuperación tras caducidad; fallo SQL después del envío con reentrega idéntica.
- Simular pérdida de confirmación con transporte real y un punto controlado que oculte el ack al trabajador después de que RabbitMQ acepte el mensaje. Declarar esta simulación con precisión: no presentarla como partición real de red. Probar además cierre de canal durante envío, sin afirmar si RabbitMQ lo recibió en ese caso incierto.
- La lectura/ack de mensajes del verificador solo inspecciona el broker aislado; no implementa el consumidor de producción de #262. No iniciar AWS ni ejecutar HTTP e2e.
- Guardar resultados, comandos, desviaciones y limitaciones únicamente en [plan.md](plan.md).

Referencias técnicas consultadas al no disponer de Context7: [confirms de RabbitMQ](https://www.rabbitmq.com/docs/confirms), [API de amqplib](https://amqp-node.github.io/amqplib/channel_api.html) y [SELECT/SKIP LOCKED en PostgreSQL 16](https://www.postgresql.org/docs/16/sql-select.html). Revalidar las APIs concretas al fijar las dependencias.
