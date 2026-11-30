# ADR 0011: Microservicio de auditoría con base independiente y comunicación asíncrona

- Estado: Propuesto, pendiente de revisión.
- Fecha de registro: 2026-11-30.
- Relacionados: [Diseño de auditoría](../disenyo/disenyo-auditoria.md), [arquitectura del proyecto](../architecture.md), [unificación de incidencias](0008-unificacion-incidencias.md).

## Contexto

El backend guarda cambios de estado, prioridad y asignación en la base de datos principal. El enunciado exige un microservicio con base independiente que recoja los cambios de las incidencias, sus autores y fechas, y permita analizarlos desde un dashboard accesible para auditores y administradores.

La gestión de incidencias debe poder continuar si auditoría o la mensajería no están disponibles temporalmente. También hay que evitar que una caída del backend deje un cambio confirmado sin su evento de auditoría. El UUID de la incidencia debe mantenerse entre servicios.

La funcionalidad todavía no está implementada. Los contratos, el dashboard y el plan de verificación se detallan en el [DD-005](../disenyo/disenyo-auditoria.md).

## Decisión propuesta

Crear un microservicio `audit-service` en NestJS y TypeScript, con una base PostgreSQL independiente (`audit-db`), credenciales propias y sin acceso directo a las tablas de la base principal. Se reutiliza el stack del equipo y se guardan campos comunes para consultar y los detalles del cambio en JSONB.

Comunicar los cambios mediante RabbitMQ y una tabla de eventos pendientes (*outbox*) en la base del backend. El cambio de negocio, su versión y el evento se guardarán en una misma transacción. Si no se puede guardar el evento, tampoco se confirmará el cambio. Un publicador enviará los pendientes fuera de esa transacción y los marcará como publicados tras confirmar su recepción y enrutamiento en RabbitMQ.

Se utilizarán colas duraderas, mensajes persistentes y confirmaciones de publicación y consumo. Auditoría confirmará el consumo después de guardar el registro. Los reintentos conservarán el UUID del evento y el consumidor evitará insertar duplicados. Una versión consecutiva por incidencia permitirá ordenar los cambios y detectar huecos; la entrega puede repetirse y no se considera exactamente una vez.

Los eventos que no se puedan procesar se conservarán para revisión y reenvío controlados, sin descartarlos silenciosamente. La configuración concreta de reintentos, colas y capacidad queda pendiente de implementar y verificar.

El servicio registrará creación y modificaciones, incluidas las automáticas, conservando el UUID de incidencia, la acción, el actor y los valores anteriores y nuevos necesarios. Los registros serán de solo adición desde la aplicación. El dashboard se integrará en la web y permitirá consultas paginadas para `auditor` y `admin`, sin edición ni borrado del historial.

La primera fase cubrirá cambios desde su activación, sin borrado automático de registros de auditoría. La importación del historial anterior queda para una segunda fase y la conservación definitiva se acordará con el cliente. Los historiales actuales no se retirarán sin revisar sus consumidores.

## Alternativas consideradas

- **REST durante la operación de negocio:** es sencillo, pero acopla la respuesta a la disponibilidad de auditoría. Las escrituras en dos bases no forman una única transacción y pueden quedar incompletas.
- **Guardar el cambio y publicar directamente en RabbitMQ:** desacopla al consumidor, pero el backend puede caer entre guardar y publicar, dejando un cambio sin evento.
- **Outbox transaccional y RabbitMQ:** conserva los pendientes junto al cambio y permite recuperarlos después. Añade un publicador y mensajería, pero cubre el fallo entre la escritura y el envío. Es la alternativa propuesta.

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
- Quedan pendientes la configuración operativa, la autenticación entre servicios, la retención definitiva y las mediciones de carga. Los objetivos de 5 segundos y 500 ms del diseño son propuestas, no resultados demostrados.

El ADR queda propuesto, pendiente de revisión técnica y validación del cliente.
