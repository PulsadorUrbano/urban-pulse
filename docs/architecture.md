# Arquitectura de Urban Pulse

- Estado de referencia: rama `dev`, revisión `0c5ead17` (28-12-2026).
- Alcance: arquitectura integrada en el repositorio, contratos entre componentes, persistencia, tolerancia a fallos y evolución del servicio de incidencias.
- La presencia de un componente en el código no demuestra que esté activado en un entorno concreto. Los cambios pendientes de integración y las propuestas se identifican explícitamente.

## 1. Visión general

Urban Pulse permite a la ciudadanía comunicar incidencias urbanas geolocalizadas y al personal municipal gestionarlas. La solución utiliza dos clientes diferenciados, una API principal modular y servicios especializados con bases de datos independientes. La arquitectura actual es híbrida: combina comunicación HTTP síncrona con mensajería asíncrona para los cambios auditables.

La API principal conserva todavía los módulos de autenticación, incidencias, organización, consultas de auditoría, dispositivos y destinatarios de notificaciones. Contexto externo y auditoría tienen procesos propios; el servicio de notificaciones dispone de infraestructura inicial, pero todavía no consume ni envía avisos automáticamente.

```mermaid
flowchart LR
    M["Aplicación móvil"]
    W["Panel web / Nginx"]
    B["Backend NestJS"]
    BD[("PostgreSQL / PostGIS principal<br/>Incidencias, identidad y outbox")]
    S3[("AWS S3 privado")]
    CF["CloudFront"]
    G["Nominatim"]
    C["Context-service"]
    CD[("Context-db")]
    F["Datos abiertos de Málaga / AEMET"]
    R["RabbitMQ"]
    A["Audit-service"]
    AD[("Audit-db")]
    N["Notification-service"]
    ND[("Notifications-db")]
    P["Expo Push / SMTP"]

    M -->|REST y JWT| B
    W -->|REST y JWT mediante /api| B
    B -->|Prisma y SQL| BD
    B -->|HTTPS| S3
    B -->|HTTPS| G
    S3 --> CF
    CF -->|URLs firmadas| M
    CF -->|URLs firmadas| W
    B -->|HTTP interno| C
    C --> CD
    C -->|Ingesta HTTP| F
    B -->|AMQP desde outbox| R
    R -->|Cola de auditoría| A
    B -->|HTTP de consulta interna| A
    A --> AD
    N --> ND
    R -.->|Cola propia pendiente| N
    N -.->|Consulta de destinatarios prevista| B
    N -.->|Envío pendiente| P
```

Las flechas continuas describen integraciones implementadas (algunas opcionales por configuración); las discontinuas corresponden a comunicaciones todavía pendientes. El backend también puede devolver URLs S3 firmadas según la configuración de almacenamiento. Véanse los [diagramas C4](c4/c4.md) para el contexto y los contenedores de referencia.

## 2. Organización del repositorio

| Ruta | Responsabilidad | Estado |
| --- | --- | --- |
| [frontend-mobile/](../frontend-mobile/README.md) | Cliente ciudadano: React Native, Expo, TypeScript, Expo Router y NativeWind. Registro, sesión, incidencias, fotos y mapa. | Integrado |
| [frontend-web/](../frontend-web/README.md) | Cliente municipal: React, TypeScript y Vite; se sirve mediante Nginx en Compose. | Integrado |
| [backend/](../backend/README.md) | API REST NestJS, validación, autorización, lógica de incidencias, persistencia principal y publicación de eventos. | Integrado |
| [context-service/](../context-service/README.md) | Ingesta, almacenamiento geoespacial y consulta de fuentes externas. | Integrado |
| [audit-service/](../audit-service/README.md) | Consumo de eventos, historial de auditoría y consultas internas. | Integrado; activación opcional |
| [notification-service/](../notification-service/README.md) | Proceso, configuración, persistencia y salud del futuro servicio de avisos. | Infraestructura integrada; procesamiento pendiente |
| [database/](../database/diagram.dbml) | Modelo de referencia del dominio. | Documentación de datos |
| [docs/](.) | Arquitectura, ADR, contratos, diseño y procedimientos operativos. | Documentación |
| [docker-compose.yml](../docker-compose.yml) | Red, volúmenes, contenedores, configuración y perfiles opcionales. | Integrado |

## 3. Backend principal y dominio de incidencias

### Estructura interna

La API utiliza NestJS, TypeScript y Prisma sobre PostgreSQL/PostGIS. La composición de módulos está definida en [AppModule](../backend/src/app.module.ts); el arranque en [main.ts](../backend/src/main.ts).

| Módulo en `backend/src/` | Responsabilidad |
| --- | --- |
| [auth/](../backend/src/auth/) | Registro, inicio de sesión, validación JWT e identidad. |
| [incidents/](../backend/src/incidents/) | Alta, listado, detalle, mapa, categorías, asignaciones, cambios de estado y prioridad, imágenes y contexto. |
| [auditoria/](../backend/src/auditoria/) | Registro transaccional de cambios, outbox, conexión AMQP y publicación de eventos. |
| [consultas-auditoria/](../backend/src/consultas-auditoria/) | Autorización de consultas y cliente HTTP del servicio de auditoría. |
| [dispositivos/](../backend/src/dispositivos/) | Alta y baja del token push asociado a un ciudadano. |
| [notificaciones/](../backend/src/notificaciones/) | Consulta interna de título y destinatarios de los avisos. |
| [prisma/](../backend/src/prisma/) | Conexión y sincronización del esquema según la configuración. |
| [health/](../backend/src/health/) | Salud básica del proceso HTTP. |
| [configuracion/](../backend/src/configuracion/) | Validación de configuración, arranque coordinado, Swagger y registro de peticiones. |
| [dev-seed/](../backend/src/dev-seed/) | Identidades y datos de desarrollo cuando se habilita el entorno correspondiente. |

Dentro de `incidents/`, los controladores exponen contratos HTTP; los pipes validan y normalizan las entradas; los guards verifican la identidad y los permisos; los servicios ejecutan las reglas de negocio y acceden a Prisma y a los adaptadores externos. Los tipos y DTO no sustituyen las validaciones en tiempo de ejecución.

La API devuelve representaciones del dominio y evita exponer directamente el modelo persistente. El mapa utiliza consultas geográficas por ventana visible, filtros y nivel de zoom. Un ciudadano autorizado puede consultar marcadores de otros autores: ello no concede acceso a sus detalles, fotos ni operaciones de escritura.

### Extracción del servicio de incidencias

La rama `dev` ejecuta todavía el backend completo mediante `pnpm run start:prod`. La [PR #299](https://github.com/PulsadorUrbano/urban-pulse/pull/299), abierta al redactar este documento, añade un arranque alternativo `pnpm run start:incidencias` desde el mismo artefacto compilado.

| Arranque propuesto en #299 | Responsabilidad |
| --- | --- |
| `main.ts` / `start:prod` | Mantiene los contratos actuales, incluidos autenticación, auditoría, dispositivos y destinatarios. |
| `main-incidencias.ts` / `start:incidencias` | Expone incidencias, categorías, mapa, contexto urbano, salud y Swagger; valida JWT sin registrar las rutas de emisión de tokens. |

Ambos arranques reutilizan lógica, configuración y persistencia. El servicio de incidencias conserva la base PostgreSQL/PostGIS existente, incluidos sus datos, migraciones y dependencias locales de identidad y organización durante la transición. No se crea una segunda base para incidencias.

La PR no cambia Compose, no realiza el corte de tráfico y no extrae identidad u organización. Es un paso hacia la separación de despliegue, no una arquitectura de microservicios completamente desacoplada. La sustitución de dependencias locales por contratos explícitos y la independencia operativa quedan pendientes.

## 4. Persistencia y propiedad de datos

La regla de separación es que cada microservicio independiente gestiona su propio esquema y credenciales, sin consultar directamente las tablas de otro servicio. La base principal queda asociada al dominio de incidencias y conserva transitoriamente datos de identidad y organización hasta su extracción.

| Almacén | Propietario actual | Contenido |
| --- | --- | --- |
| `database` (PostgreSQL/PostGIS) | Backend principal | Incidencias, usuarios, ciudadanía, departamentos, equipos, activos, categorías, geografía, contextos persistidos, imágenes, historiales, outbox y dispositivos push. |
| `context-db` (PostgreSQL/PostGIS) | Context-service | Catálogo de fuentes, ejecuciones de ingesta, geometrías, población agregada, equipamiento, tráfico y meteorología. |
| `audit-db` (PostgreSQL) | Audit-service | Historial de eventos de solo adición, con identidad y versión de incidencia. |
| `notifications-db` (PostgreSQL) | Notification-service | Base independiente preparada; tablas de consumo y envíos pendientes de implementación. |
| S3 | Backend de incidencias | Objetos de imagen privados; PostgreSQL conserva sus referencias y metadatos. |
| RabbitMQ | Infraestructura de mensajería | Mensajes persistentes, colas y confirmaciones; no sustituye a la base del dominio. |

El [esquema Prisma principal](../backend/prisma/schema.prisma) y sus [migraciones](../backend/prisma/migrations/) son la referencia de implementación. Los esquemas de [contexto](../context-service/prisma/schema.prisma), [auditoría](../audit-service/prisma/schema.prisma) y [notificaciones](../notification-service/prisma/schema.prisma) pertenecen a sus respectivos servicios.

Los conceptos del dominio incluyen `Incident`, `User`, `Citizen`, `UrbanAsset`, `IncidentLocation`, `UrbanContext`, `IncidentImage` y los historiales de estado, prioridad y asignación. El [DBML](../database/diagram.dbml) y la [representación SQL histórica](../backend/docs/migrations/001_base_diagram.sql) son diseños de referencia; deben distinguirse del esquema migrado y de los contratos efectivamente implementados.

## 5. Comunicación síncrona y seguridad

| Origen | Destino | Contrato y propósito |
| --- | --- | --- |
| Móvil / web | Backend | REST JSON sobre HTTP(S); el panel utiliza `/api/` como proxy de Nginx en Compose. |
| Backend | Context-service | `GET /v1/context`: enriquecimiento geográfico y temporal de una incidencia. |
| Backend | Audit-service | Consultas HTTP internas `/internal/audit/events`, `/internal/audit/events/:eventId` y `/internal/audit/statistics`; la API principal expone las consultas autorizadas `/audit/*`. |
| Backend | Nominatim | Geocodificación inversa para normalizar direcciones. |
| Backend | S3 / CloudFront | Subida de fotos, eliminación compensatoria y acceso temporal mediante URLs firmadas. |
| Notification-service | Backend | Consulta interna `GET /internal/incidents/:id/recipients` preparada en el backend; su uso por el consumidor está pendiente. |

La API utiliza JWT y autorización por rol, identidad activa, propiedad y ámbito organizativo. El listado y mapa de incidencias no son endpoints públicos en el modo normal. El acceso libre de desarrollo está limitado por `DEV_MODE`, requiere `NODE_ENV=development` y no elimina la autenticación real exigida por las escrituras auditadas ni por el registro de dispositivos.

Las consultas internas utilizan credenciales separadas de los usuarios; no se comparten contraseñas de bases de datos entre servicios. El contrato de auditoría excluye archivos, enlaces firmados y datos de contacto; se aplica un filtro de telemetría para las rutas de auditoría e internas. Los secretos y credenciales se configuran fuera del repositorio.

Los contratos completos están en el [catálogo de endpoints](../backend/docs/spec/endpoint/README.md), los [contratos de contexto](../context-service/docs/contratos-api.md) y los [contratos de auditoría](auditoria/contratos.md).

## 6. Comunicación asíncrona: incidencias y auditoría

### Transactional outbox

Cada operación auditable guarda la modificación de negocio, su historial, una versión consecutiva por incidencia y el evento en `audit_outbox` dentro de una misma transacción PostgreSQL. Si falla la inserción del evento, se revierte también el cambio de negocio. La publicación AMQP sucede fuera de la transacción y no condiciona la respuesta HTTP.

```mermaid
sequenceDiagram
    actor U as Cliente
    participant B as Backend
    participant D as Base principal
    participant P as Publicador outbox
    participant R as RabbitMQ
    participant A as Audit-service
    participant AD as Audit-db

    U->>B: Crear o modificar incidencia
    B->>D: Cambio, historial, versión y evento en una transacción
    D-->>B: Commit
    B-->>U: Respuesta HTTP
    loop Sondeo de pendientes
        P->>D: Reservar evento disponible
        P->>R: Publicar mensaje persistente
        alt Confirmado y enrutado
            R-->>P: Confirmación
            P->>D: Marcar publicado
        else Caída o confirmación incierta
            P->>D: Conservar pendiente y aplazar intento
        end
    end
    R->>A: Entregar evento
    A->>AD: Persistir o reconciliar duplicado
    AD-->>A: Commit o duplicado idéntico
    A-->>R: ACK
```

Eventos de creación, estado, prioridad, asignación e imágenes se publican con UUID de evento, UUID de incidencia, versión, actor, fecha, correlación y cambios anteriores/nuevos. El publicador usa sondeo (polling) con espera de un segundo cuando está inactivo, no CDC ni lectura del WAL. La reserva mediante `FOR UPDATE SKIP LOCKED` coordina publicadores concurrentes.

| Elemento | Configuración |
| --- | --- |
| Exchange directo y duradero | `urbanpulse.audit` |
| Routing key principal | `incident.event` |
| Cola principal | `urbanpulse.audit.events` |
| Colas de recuperación | `urbanpulse.audit.retry`, `urbanpulse.audit.failed` |
| Publicación | Mensajes persistentes, `mandatory` y publisher confirms |
| Entrega | Al menos una vez cuando se activa y recupera la infraestructura; permite duplicados y desorden |

El consumidor valida el contrato, persiste en su base independiente y confirma únicamente después del commit o de reconciliar un duplicado idéntico. Las restricciones únicas por identificador y por par incidencia/versión ayudan a evitar duplicados. Las versiones desordenadas se admiten y los huecos pueden detectarse. La consistencia entre incidencias y auditoría es eventual, no una transacción distribuida ni entrega exactamente una vez.

Referencias de implementación: [outbox](../backend/src/auditoria/services/outbox-auditoria.service.ts), [publicador](../backend/src/auditoria/services/publicador-outbox.service.ts), [transporte RabbitMQ](../backend/src/auditoria/services/conexion-rabbitmq.service.ts) y [consumidor](../audit-service/src/consumo/services/consumidor-auditoria.service.ts).

### Evolución hacia notificaciones

El diseño reutiliza el exchange anterior con una cola propia de notificaciones, para que ambos servicios reciban una copia sin competir entre sí por el mismo mensaje. Prevé consumidor idempotente, persistencia de avisos, reintentos, cola de fallidos y envíos por canal independientes.

En `dev` ya existen la infraestructura del servicio, la consulta interna de destinatarios y el registro de dispositivos mediante `PUT /devices/push-token` y `DELETE /devices/push-token`. La consulta de destinatarios devuelve identificadores y correos, pero todavía no incorpora los tokens. La integración móvil de Android se desarrolla en la [rama #326](https://github.com/PulsadorUrbano/urban-pulse/tree/feature/326-push-app-movil); no forma parte todavía del estado de referencia de `dev`.

El consumo RabbitMQ, la deduplicación de avisos y el despacho automático por Expo Push y SMTP siguen pendientes. El [diseño de comunicación](notificaciones/comunicacion.md) y los [canales](notificaciones/canales.md) describen el objetivo: avisar por correo al personal al crear una incidencia y al técnico al asignarla, y por correo y push al ciudadano cuando se resuelve.

## 7. Patrones de resiliencia implementados

| Patrón | Ámbito y comportamiento |
| --- | --- |
| Transactional outbox | Escritura atómica de negocio y evento; desacopla la disponibilidad del broker de la gestión de incidencias. |
| Retry con backoff y jitter | El publicador conserva intentos pendientes en PostgreSQL; espera creciente con componente aleatorio de hasta el 20 % y límite de 60 s. El consumidor reintenta a 1, 5 y 30 s; la ingesta externa también aplica reintentos controlados. |
| Timeout | Context-service: 1.500 ms por defecto; Nominatim: 2.500 ms; consultas de auditoría: 3.000 ms; conexión y confirmación de publicación AMQP: 5.000 ms cada una. |
| Graceful degradation | Si no hay contexto externo, devuelve la incidencia y el resumen persistido cuando existe. Si la geocodificación falla, conserva las coordenadas. El contexto externo mantiene datos válidos y los marca como obsoletos (`stale`) ante fallos de ingesta. |
| Idempotencia | Incluye lotes de fotos con `Idempotency-Key`, consumidores de auditoría y registro de dispositivos por token. No existe una clave de idempotencia general para `POST /incidents`. |
| Rate limiting y caché | Nominatim inicia como máximo una petición por segundo por instancia, espera en cola hasta un segundo y reutiliza consultas concurrentes idénticas. Caché local de 24 h, hasta 2.000 entradas. |
| Competing consumers / reservas | Los publicadores reservan filas sin bloquear otros trabajadores; las reservas caducan a los 30 s. La cola de auditoría admite varios consumidores con persistencia idempotente. |
| Cola de fallidos | El consumidor conserva eventos inválidos, conflictivos o con reintentos agotados. El traslado está confirmado antes de retirar el original; no es una política automática de dead-lettering. |
| Compensación y conciliación | Las fotos se suben a S3 fuera de la transacción SQL. El servicio intenta borrar objetos ante fallos y concilia resultados de commits inciertos; no constituye un Saga completo. |

### Impacto de fallos

| Fallo | Efecto esperado |
| --- | --- |
| RabbitMQ caído | Se pueden registrar incidencias y cambios si la base principal funciona; los eventos permanecen pendientes en la outbox. |
| Auditoría o su base caídas | La entrega se retrasa; los mensajes se conservan en las colas o se reintentan. Las consultas de auditoría pueden no estar disponibles. |
| Context-service caído | La API continúa con datos parciales o persistidos; la llamada HTTP puede añadir latencia hasta su timeout. |
| Nominatim caído | Se conserva la ubicación con coordenadas sin dirección normalizada. |
| S3 caído | Puede fallar el adjunto; el alta previa de la incidencia no depende de la subida posterior. |
| Base principal caída | Las operaciones de negocio que requieren sus datos no pueden completarse. |

No se ha identificado un Circuit Breaker explícito en las integraciones revisadas. Tampoco existe una política general de Bulkhead para las llamadas HTTP, ni rate limiting distribuido: el limitador de geocodificación y el bloqueo de ingesta son locales por instancia. La topología Compose de referencia no acredita alta disponibilidad del broker ni de las bases de datos. Estos límites deben considerarse antes de escalar o desplegar en producción.

## 8. Despliegue, configuración y observabilidad

La topología de [Docker Compose](../docker-compose.yml) utiliza una red bridge `urbanpulse_net`. Los frontends y servicios internos tienen responsabilidades y puertos separados; cada almacén utiliza su volumen propio.

| Servicio | Puerto interno / acceso local predeterminado | Activación |
| --- | --- | --- |
| Backend | 3000 / 3000 | Base |
| Frontend web (Nginx) | 80 / 8080 | Base |
| Base principal | 5432 / 127.0.0.1:5432 | Base |
| Context-service | 3002 / 127.0.0.1:3002 | Base |
| Context-db | 5432 / 127.0.0.1:5434 | Base |
| RabbitMQ | 5672 AMQP, 15672 administración / localhost | Perfil `audit` |
| Audit-service | 3001 / 127.0.0.1:3010 | Perfil `audit` |
| Audit-db | 5432 / 127.0.0.1:5433 | Perfil `audit` |
| Notification-service | 3003 / 127.0.0.1:3003 | Perfil `notifications` |
| Notifications-db | 5432 / 127.0.0.1:5435 | Perfil `notifications` |

Los puertos publicados son configurables. El migrador de auditoría es una tarea de una ejecución; el consumidor y la API esperan los requisitos de su infraestructura. El backend principal depende de la salud de su base, pero no de la disponibilidad de RabbitMQ, contexto o auditoría. El móvil se ejecuta fuera de Compose y necesita una URL accesible desde el dispositivo.

La [plantilla de entorno](../.env.example) define los controles de activación:

- `CONTEXT_SERVICE_ENABLED=true`: permite el enriquecimiento HTTP.
- `AUDIT_PUBLISHER_ENABLED=false`, `AUDIT_CONSUMER_ENABLED=false` y `AUDIT_QUERY_ENABLED=false`: las capacidades de auditoría requieren activación explícita y configuración de credenciales e infraestructura.
- `DB_SYNC=deploy`: permite aplicar las migraciones de la base principal al arrancar; el ejemplo deja esta variable vacía. Las migraciones se gestionan por servicio, sin reiniciar ni borrar los datos para actualizar el esquema.

El backend expone `GET /health` como comprobación del proceso, no de PostgreSQL, y Compose no define un healthcheck propio del backend. Context-service comprueba la conexión a su base en `/health`; auditoría y notificaciones diferencian `/health` y `/health/ready`. Los logs y los identificadores de correlación permiten seguir los cambios y las peticiones; Nest Observe aporta telemetría configurable en el backend.

La [guía de despliegue](deployment.md) y los README de los servicios detallan la preparación, migraciones y ejecución. Hay workflows independientes de CI para componentes del repositorio; no sustituyen las verificaciones de disponibilidad, rendimiento y recuperación de un despliegue real.

## 9. Líneas de evolución

1. Integrar y validar el arranque dedicado del servicio de incidencias (#299) sin perder los contratos actuales.
2. Diseñar el despliegue independiente y las interfaces de identidad y organización, conservando la base de incidencias y evitando acceso directo entre bases de servicios.
3. Completar la cola y el consumidor de notificaciones, persistencia idempotente de avisos, integración de tokens y envío automático por canal.
4. Evaluar Circuit Breaker, aislamiento de recursos, límites distribuidos y una comprobación de readiness real del backend.
5. Evaluar idempotencia del alta de incidencias y estrategias de reconciliación operativa, monitorización de retrasos de la outbox y alta disponibilidad según los requisitos medidos.

Estas líneas son propuestas o trabajo pendiente, no funcionalidades acreditadas.

## 10. Referencias

- [Diagramas C4 de contexto, contenedores y flujo de creación](c4/c4.md).
- [Diagrama C4 anterior](../backend/docs/c4/c4.drawio_1.png), referencia histórica.
- [ADR 0002 — Dos frontends](adr/0002-two-frontend.md).
- [ADR 0003 — Backend](adr/0003-backend-stack.md).
- [ADR 0006 — Sistema de token](adr/0006-sistema-token.md).
- [ADR 0007 — Almacenamiento de fotos](adr/0007-almacenamiento-fotos.md).
- [ADR 0010 — Microservicio de datos externos](adr/0010-microservicio-datos-externos.md).
- [ADR 0011 — Microservicio de auditoría](adr/0011-microservicio-auditoria.md).
- [ADR 0012 — Stack de notificaciones](adr/0012-stack-microservicio-notificaciones.md).
- [Catálogo de contratos HTTP](../backend/docs/spec/endpoint/README.md) y [ADRs](adr/).
- [Desarrollo](development.md), [despliegue](deployment.md) y [conexión con S3](conexion-s3-fotos.md).
