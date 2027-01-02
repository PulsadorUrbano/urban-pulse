# ADR 0011: Microservicio de auditoría con base independiente y comunicación asíncrona

- Estado: Aceptado por Artina como decisión de arquitectura el 2027-01-02.
- Fecha de registro: 2026-11-30.
- Actualización técnica: 2026-12-30, #279. Responsable: Artina, con asistencia de Codex (GPT-6, variante exacta no expuesta).
- Revisión documental: 2027-01-02, PR #349; implementación integrada mediante la PR #331 y limpieza en revisión.
- Relacionados: [Diseño de auditoría](../disenyo/disenyo.md#auditoría), [arquitectura del proyecto](../architecture.md), [unificación de incidencias](0008-unificacion-incidencias.md).

## Contexto

El backend guarda cambios de estado, prioridad y asignación en la base de datos principal. El enunciado exige un microservicio con base independiente que recoja los cambios de las incidencias, sus autores y fechas, y permita analizarlos desde un dashboard accesible para auditores y administradores.

La gestión de incidencias debe poder continuar si auditoría o la mensajería no están disponibles temporalmente. También hay que evitar que una caída del backend deje un cambio confirmado sin su evento de auditoría. El UUID de la incidencia debe mantenerse entre servicios.

Las fases #246, #251, #257, #262, #267 y #273 implementan infraestructura, outbox, publicación, consumo, consultas y dashboard. #279 añade observabilidad, recorrido integrado, mediciones y documentación operativa. El diseño de referencia está en el [DD-005 consolidado](../disenyo/disenyo.md#auditoría); contratos y resultados reales en [auditoría](../auditoria/contratos.md) y el [plan de #279](../spec/features/26-12-19-validacion-operacion-auditoria/plan.md).

## Decisión implementada

El microservicio `audit-service` usa NestJS y TypeScript, con PostgreSQL independiente (`audit-db`), credenciales propias y sin acceso directo a las tablas de la base principal. Reutiliza el stack del equipo y guarda campos comunes para consultar y los detalles del cambio en JSONB.

Los cambios se comunican mediante RabbitMQ y una tabla de eventos pendientes (*outbox*) en la base del backend. El cambio de negocio, su versión y el evento se guardan en la misma transacción; si no se puede guardar el evento se revierte el cambio. El publicador envía fuera de esa transacción y marca publicación tras confirmar recepción y enrutamiento en RabbitMQ. El productor no tiene un flag de desactivación: apagar el publicador acumula pendientes, conservando captura.

Se usan colas duraderas, mensajes persistentes y confirmaciones de publicación y consumo. Auditoría confirma tras el commit SQL o la conciliación de un duplicado idéntico. UUID/cuerpo originales se conservan al reintentar; las restricciones resuelven duplicados y conflictos sin sobrescribir. La versión consecutiva permite ordenar y detectar huecos; la entrega puede repetirse y no se considera exactamente una vez.

Los fallos transitorios siguen tres reintentos con esperas 1/5/30 s; inválidos, conflictos y agotados se conservan en failed. La CLI inspecciona/reenvía una entrega por huella, con lote máximo de 100 y un ciclo adicional por cadena. Ready excluye entregas sin ack; confirm no equivale a consumo final. Capacidad y persistencia dependen de recursos y volúmenes del entorno, sin garantía ilimitada.

Se registran alta, estado, prioridad manual/automática, asignación y fotos, conservando UUID, acción, actor y valores antes/después. El historial es de solo adición, con trigger que bloquea UPDATE/DELETE/TRUNCATE. El dashboard web usa listado por cursor, detalle e indicadores del backend, con JWT y rol vigente `auditor`/`admin`; el servicio interno usa token independiente. No hay edición ni borrado del historial desde la API.

Se capturan cambios desde la puesta en servicio del productor, sin importación histórica ni borrado automático. No existe una fecha global confirmada: coverageStartedAt permanece null. La [guía operativa](../auditoria/operacion.md) prescribe registro de activación, copias coordinadas de ambas bases/broker y recuperación en destinos nuevos. La conservación definitiva y aceptación siguen pendientes del cliente; los historiales anteriores no se retiran.

## Alternativas consideradas

- **REST durante la operación de negocio:** es sencillo, pero acopla la respuesta a la disponibilidad de auditoría. Las escrituras en dos bases no forman una única transacción y pueden quedar incompletas.
- **Guardar el cambio y publicar directamente en RabbitMQ:** desacopla al consumidor, pero el backend puede caer entre guardar y publicar, dejando un cambio sin evento.
- **Outbox transaccional y RabbitMQ:** conserva los pendientes junto al cambio y permite recuperarlos después. Añade publicador y mensajería; es la alternativa implementada para cubrir el fallo entre escritura y envío.

## Consecuencias

Positivas:

- Auditoría dispone de persistencia y despliegue independientes del backend de incidencias.
- Una caída temporal de RabbitMQ o auditoría no impide confirmar cambios que puedan conservarse en la base principal junto con su evento pendiente.
- El historial conserva los autores y cambios, y los reenvíos no duplican los registros ni los indicadores.
- La tecnología es coherente con el backend existente.

Negativas y riesgos:

- Hay un microservicio, una base y un broker más que desplegar, proteger, monitorizar y respaldar.
- El historial es eventualmente consistente: un cambio puede aparecer con retraso y el dashboard debe indicar su cobertura.
- Una caída prolongada acumula eventos; la continuidad depende de capacidad, persistencia y recuperación, no es ilimitada ni implica alta disponibilidad por sí sola.
- Todas las operaciones auditables deben guardar su evento en la misma transacción. Los productores adicionales y la unificación necesitan acordar identidad y orden sin perder trazabilidad.
- La autenticación interna y los interruptores de publicación/consumo/consulta están implementados. Hay logs seguros y métricas privadas; la conexión al colector común y la retención definitiva siguen pendientes. El ensayo local de #282 verifica 600/600 eventos consultables antes de 5 s y p95 por ruta de 18–34 ms con recursos declarados; estos resultados no demuestran capacidad cloud ni constituyen un SLA.
- Un backup de definiciones RabbitMQ no conserva mensajes. Restaurar solo audit-db tampoco recupera outbox/versiones/usuarios. Si se pierde un mensaje marcado publicado y no está en la copia del historial, requiere conciliación y reenvío explícito del original; no hay una CLI general de replay desde outbox. El ensayo de #283 restaura ambas bases y un pendiente sobre un broker nuevo; no atribuye restauración física del broker ni permisos SQL de producción. Estado real en el plan.

La aceptación de este ADR registra la decisión arquitectónica del proyecto. No acredita una activación global, la aceptación operativa del cliente, una política definitiva de retención ni la integración con el colector común. Esos límites se mantienen en la documentación de operación y en las evidencias originales.
