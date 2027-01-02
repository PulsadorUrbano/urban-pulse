# Arquitectura

## Componentes y responsabilidades
Urban Pulse separa la aplicación ciudadana móvil, la interfaz web municipal, la API y la base de datos. Los frontends se comunican con la API mediante HTTP y disponen de algunos flujos simulados para desarrollo. La API utiliza Prisma para persistir en PostgreSQL los datos de autenticación, las incidencias, sus ubicaciones y los cambios de estado y prioridad. Los README de los componentes detallan el alcance de cada cliente.

| Componente | Responsabilidad prevista |
| --- | --- |
| [Móvil](../frontend-mobile/README.md) | Comunicar incidencias, aportar ubicación y consultar su evolución. |
| [Web](../frontend-web/README.md) | Validación, asignación, priorización, gestión municipal y análisis. |
| [Backend](../backend/README.md) | Autenticación, contratos HTTP y lógica de dominio compartida. |
| [Notificaciones](../notification-service/README.md) | Avisar por correo y push de los cambios en las incidencias, a partir de los eventos del backend. Opcional. |
| Base de datos | Persistencia relacional y datos geográficos; servicio definido en [Compose](deployment.md). |
| [Auditoría](../audit-service/README.md) | Consumir eventos v1, persistir historial en audit-db y servir consultas internas autenticadas; backend aplica JWT y roles públicos. |
| RabbitMQ | Entrega asíncrona con confirmaciones, colas duraderas de eventos/reintentos/fallidos y posibles reentregas. |

## API y comunicación

Los controladores reciben las peticiones HTTP, los pipes validan los datos y los servicios ejecutan la lógica de negocio. El listado de incidencias es público. El alta, el detalle y los cambios de estado y prioridad requieren autenticación mediante JWT.

Los contratos se detallan en el [catálogo de endpoints](../backend/docs/spec/endpoint/README.md). La conexión de cada cliente se explica en los README de [web](../frontend-web/README.md) y [móvil](../frontend-mobile/README.md). La red y los puertos de Docker Compose se documentan en la [guía de despliegue](deployment.md).

El backend publica en RabbitMQ los cambios de las incidencias y notificaciones los consume desde su propia cola, sin acceder a la base principal. El recorrido se explica en [comunicación de notificaciones](notificaciones/comunicacion.md) y en los [diagramas C4](c4/c4.md#contenedores-de-notificaciones).

## Dominio

Los conceptos siguientes describen el dominio del producto. Su presencia en el modelo no implica que todas sus operaciones estén implementadas; el alcance de la API se detalla en el README del backend.

| Concepto | Significado |
| --- | --- |
| `Incident` | Reporte con descripción, categoría, localización, prioridad, estado y marcas temporales. |
| `User` | Ciudadano o profesional que crea, consulta o modifica según sus permisos. |
| `UrbanAsset` | Elemento físico identificable: semáforo, contenedor, fuente, parada, aparcamiento o zona verde. |
| `UrbanContext` | Contexto de clima, tráfico, movilidad, eventos, ambiente, demografía y entorno espacial. |

El [DBML](../database/diagram.dbml) incluye usuarios y roles, ciudadanía, incidencias, categorías, activos, ubicaciones, direcciones, contextos, departamentos, equipos y cambios de estado y prioridad. Es un diseño de referencia, no el inventario de endpoints disponibles.

El contrato HTTP, el esquema Prisma y el DBML representan niveles distintos del sistema. Los estados del modelo no implican por sí solos transiciones o permisos implementados.

## Modelo de datos y recursos existentes

El [esquema Prisma](../backend/prisma/schema.prisma) define usuarios, ciudadanos, incidencias, ubicaciones y cambios de estado y prioridad. Autenticación e incidencias acceden a PostgreSQL mediante Prisma; el estado se mantiene en el [README del backend](../backend/README.md).

- [Diagramas C4 de referencia](c4/c4.md): contexto, contenedores y flujo de creación con fotos; distinguen componentes existentes y propuestas.
- [Diagrama C4 anterior](../backend/docs/c4/c4.drawio_1.png): recurso de referencia; debe contrastarse con el estado de implementación descrito aquí.
- [Modelo DBML](../database/diagram.dbml) y [representación SQL](../backend/docs/migrations/001_base_diagram.sql): diseños de referencia para la persistencia. La inicialización de la base de datos se explica en [despliegue](deployment.md).
- [ADRs existentes](adr/): decisiones de arquitectura en su ubicación actual. Su contenido no sustituye la comprobación del código integrado.

La operación de contenedores se describe en [despliegue](deployment.md); la preparación local, en [desarrollo](development.md).

## Auditoría implementada

El backend guarda cambio de negocio, versión por incidencia y evento v1 en la misma transacción de su outbox. El publicador envía fuera de la transacción y marca publicación tras confirmación/enrutamiento. El consumidor de audit-service confirma después de persistir o conciliar un duplicado idéntico; conserva conflictos y agotados en failed. Son dos bases independientes, sin FK entre ellas y con consistencia eventual, sin entrega exactamente una vez.

El historial es de solo adición, con identidad única de evento e incidencia/versión. Registra alta, estado, prioridad manual/automática, asignación y fotos. El backend ofrece listado con cursor, detalle e indicadores solo a usuarios activos admin/auditor; el token interno separa ese acceso del servicio. El dashboard web y los recorridos de permisos/sesión están implementados. `coverageStartedAt=null` expresa que no se ha confirmado una fecha global de activación, no que la tabla esté vacía.

La [observabilidad](auditoria/observabilidad.md) tiene métricas privadas y logs seguros; la [integración](auditoria/pruebas-integradas.md) comprueba el productor completo y la recuperación. El [perfil de carga local](auditoria/carga.md) verificó 600/600 eventos antes de 5 s y p95 por ruta de 18–34 ms con sus recursos declarados; no demuestra capacidad cloud. La integración con el colector común y la retención/aceptación del cliente siguen pendientes. Activación, copias y límites de restauración en la [guía operativa](auditoria/operacion.md); decisión y riesgos en [ADR 0011](adr/0011-microservicio-auditoria.md).
