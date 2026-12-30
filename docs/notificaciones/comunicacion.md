# Comunicación entre incidencias y notificaciones

- Estado: diseño propuesto, pendiente de implementar.
- Fecha: 2026-12-24.
- Issue: [#303](https://github.com/PulsadorUrbano/urban-pulse/issues/303), dentro de [#302](https://github.com/PulsadorUrbano/urban-pulse/issues/302).
- Relacionados: [ADR 0012 - Stack de notificaciones](../adr/0012-stack-microservicio-notificaciones.md), [ADR 0011 - Microservicio de auditoría](../adr/0011-microservicio-auditoria.md) y [contratos de los eventos](../auditoria/contratos.md).

## Avisos de la primera versión

| Qué ocurre | A quién se avisa | Evento de origen |
| --- | --- | --- |
| Se crea una incidencia | Personal municipal activo | `incident.created` |
| Se asigna un técnico | Técnico asignado | `incident.assignment_changed`, si el técnico cambia y no queda vacío |
| Se resuelve una incidencia | Ciudadano que la creó | `incident.status_changed`, si el nuevo estado es `resolved` |

Los avisos muestran el título de la incidencia, nunca el nombre de la persona que la creó. Por personal municipal se entienden los roles `admin`, `administrative`, `department`, `team` y `technician`. El resto de eventos no genera avisos.

## Cómo se comunican

La comunicación es asíncrona mediante **RabbitMQ**. Notificaciones tendrá una cola duradera propia, enlazada al exchange que ya usa el backend, y recibirá así una copia de cada evento sin quitársela a auditoría.

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant B as Backend de incidencias
    participant BD as Base principal
    participant R as RabbitMQ
    participant N as Notificaciones
    participant ND as Base de notificaciones
    participant C as Canal de envío

    U->>B: Crea, asigna o resuelve una incidencia
    B->>BD: Guarda cambio y evento (misma transacción)
    B-->>U: Confirma la operación

    Note over B,R: Transactional outbox
    B->>BD: Lee eventos pendientes
    B->>R: Publica el evento
    R-->>B: Confirma la recepción
    B->>BD: Marca el evento como publicado

    Note over R,ND: Consumidor idempotente
    R->>N: Entrega el evento en su cola propia
    N->>ND: Comprueba si conoce el eventId
    alt Evento repetido o que no genera avisos
        N-->>R: Confirma sin crear avisos
    else Evento nuevo que genera avisos
        N->>B: Pide título y destinatarios
        B-->>N: Devuelve título y destinatarios
        N->>ND: Guarda eventId y avisos (misma transacción)
        N-->>R: Confirma el mensaje
        N->>C: Envía los avisos pendientes
        N->>ND: Marca cada aviso como enviado
    end
```

## Cómo se evitan pérdidas y duplicados

- **Transactional outbox, en el backend:** el cambio de la incidencia y su evento se guardan en la misma transacción. Un publicador envía después los eventos pendientes y los reintenta si RabbitMQ no está disponible. Ya está implementado para auditoría y se reutiliza sin cambiar el contrato de los eventos.
- **Consumidor idempotente, en notificaciones:** RabbitMQ puede entregar un mensaje más de una vez. El servicio guarda en su propia base PostgreSQL el `eventId`, con restricción única, junto con los avisos que genera, en una sola transacción. Si el evento ya existe, lo confirma sin crear avisos nuevos.
- **Reintentos:** un fallo temporal se reintenta un número limitado de veces. Los mensajes que no se puedan procesar pasan a una cola de fallidos para revisarlos. El detalle está en la [especificación de la cola](../spec/features/26-12-27-cola-notificaciones/spec.md).

## Cómo se obtienen los destinatarios

Los eventos no incluyen el título ni los datos de contacto. Notificaciones los pide al backend por HTTP, con un token interno, sin acceder a su base de datos. Añadirlos al evento rompería el contrato estricto de auditoría y guardaría datos personales en su historial.

## Por qué RabbitMQ y no HTTP directo

Con una llamada HTTP desde incidencias, si notificaciones no responde el aviso se pierde o hay que programar los reintentos en el backend. Con RabbitMQ, los eventos esperan en la cola o en la outbox y la gestión de incidencias continúa.

## Límites conocidos

- El publicador del backend debe estar activado (`AUDIT_PUBLISHER_ENABLED`), que hoy es opcional.
- Los eventos publicados antes de crear la cola no llegarán a notificaciones.
- Si el servicio cae entre enviar un aviso y marcarlo como enviado, ese aviso puede repetirse.
- Avisar a todo el personal de cada alta puede generar mucho ruido. Se tendrá en cuenta al elegir el canal de envío, pendiente de decidir en [#309](https://github.com/PulsadorUrbano/urban-pulse/issues/309).
