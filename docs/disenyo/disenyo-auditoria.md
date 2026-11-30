# DD-005 - Microservicio de auditoría de incidencias

| Metadato | Valor |
|---|---|
| Estado | Propuesto, pendiente de revisión |
| Autoría | Equipo 13, Artina |
| Fecha / última revisión | 2026-11-28 / 2026-11-30 |
| Iteración | Fase 6: diseño de nuevas funcionalidades y refactorización |
| Revisores | Pendientes |
| Enlaces | [ADR 0011](../adr/0011-microservicio-auditoria.md); [arquitectura](../architecture.md); [esquema Prisma](../../backend/prisma/schema.prisma); [despliegue](../deployment.md); [dashboard municipal](disenyo-dashboard.md); [unificación de incidencias](disenyo-unificacion-incidencias.md); [datos externos](disenyo-datos-externos.md) |

## 1. Resumen ejecutivo

**Problema**

El sistema guarda cambios de estado, prioridad y asignación en la base de datos principal, pero no dispone de un microservicio independiente que reúna toda la actividad de las incidencias y permita analizarla a usuarios auditores.

**Solución propuesta**

Crear un microservicio con NestJS, TypeScript y PostgreSQL propio. El backend enviará los cambios a través de RabbitMQ, conservando los eventos pendientes en una tabla de salida transaccional (*outbox*). Los usuarios con rol `auditor` y `admin` podrán consultar un dashboard con historial paginado, filtros e indicadores.

**Razón principal**

Separar la auditoría permite consultar y conservar el historial sin depender de la base de datos operativa. El envío asíncrono permite seguir gestionando incidencias si auditoría o RabbitMQ no están disponibles temporalmente.

**Principal riesgo**

Un fallo entre el cambio de una incidencia y su registro en auditoría podría dejar el historial incompleto. Para evitarlo, el cambio y su evento pendiente se guardarán en la misma transacción, y los reintentos conservarán el identificador del evento para no duplicarlo.

## 2. Contexto y problema

El [modelo actual](../../backend/prisma/schema.prisma) define `Incident` con UUID y los historiales `CambioEstado`, `CambioPrioridad` y `CambioAsignacion`. El [servicio de incidencias](../../backend/src/incidents/incidents.service.ts) guarda cambios e historial mediante transacciones. Estos registros están en la base principal y no cubren por sí solos toda la funcionalidad de auditoría solicitada.

El enum de roles incluye `admin` y `analyst`, pero no `auditor`. Este último será un rol nuevo; no se considerará equivalente a `analyst`, cuyo acceso al dashboard municipal se trata en el [DD-001](disenyo-dashboard.md).

El enunciado exige un microservicio con base independiente que recoja los estados, cambios y usuarios que intervienen en una incidencia, además de un dashboard accesible para auditores y administradores. Esta funcionalidad todavía no está implementada. El [Compose actual](../../docker-compose.yml) no define RabbitMQ ni los servicios de auditoría.

## 3. Objetivos, no objetivos y alcance

**Objetivos**

- Registrar creación, estados, prioridad, asignaciones y modificaciones de los campos de las incidencias.
- Conservar quién realizó cada cambio, cuándo ocurrió y los valores anteriores y nuevos.
- Registrar también cambios automáticos, identificando al servicio responsable.
- Permitir consultar y analizar el historial desde la web con paginación y filtros.
- Recuperar el procesamiento tras fallos sin duplicar registros.
- Mantener el UUID de la incidencia entre servicios.

**No objetivos**

- Importar el historial anterior en la primera fase. Se deja para una segunda fase.
- Permitir editar o borrar registros desde la aplicación.
- Sustituir la base operativa: el estado actual de una incidencia seguirá siendo responsabilidad del backend.
- Implementar aquí el mapa municipal, el servicio de imágenes, la unificación o los datos externos.

**Dentro del alcance:** microservicio de auditoría, base propia, RabbitMQ, publicación de eventos desde el backend, rol auditor, consultas, dashboard y observabilidad. 

**Fuera del alcance:** importación histórica y política definitiva de eliminación o archivado.

## 4. Requisitos y drivers arquitectónicos

| ID | Tipo | Necesidad | Cómo comprobarlo | Prioridad |
|---|---|---|---|---|
| RF-1 | Funcional | Registrar la creación y todos los cambios efectivos de una incidencia | Realizar cada operación y comprobar acción, autor, fecha y valores anterior/nuevo | Alta |
| RF-2 | Funcional | Consultar historial y detalle con filtros | Filtrar por incidencia, usuario o servicio, acción y fechas y comprobar los resultados | Alta |
| RF-3 | Funcional | Analizar la actividad | Comparar total, cambios por tipo y evolución temporal con datos conocidos | Alta |
| RF-4 | Seguridad | Acceso solo para auditor y administrador | Probar listado, detalle e indicadores con roles autorizados y no autorizados | Alta |
| RQ-1 | Fiabilidad | Evitar cambios confirmados sin evento pendiente | Forzar un fallo al escribir la outbox y comprobar que se revierte toda la operación | Alta |
| RQ-2 | Resiliencia | Continuar ante caída temporal de RabbitMQ o auditoría | Detener cada componente y comprobar acumulación y recuperación de eventos | Alta |
| RQ-3 | Consistencia | Evitar duplicados y ordenar el historial | Reenviar eventos e invertir su llegada; comprobar unicidad y versión por incidencia | Alta |
| RQ-4 | Calidad | Mostrar los cambios con poco retraso | Objetivo propuesto: 95 % consultables en menos de 5 s desde la confirmación en origen, con componentes disponibles | Alta |
| RQ-5 | Rendimiento | Consultas paginadas ágiles | Objetivo propuesto: p95 inferior a 500 ms bajo una carga acordada | Media |
| RC-1 | Restricción | Base independiente | Comprobar instancia, volumen y credenciales propios, sin consultas a tablas de la base principal | Alta |
| RC-2 | Restricción | Paginar las lecturas masivas | Cursor, 20 registros por defecto y máximo 100 por página | Alta |
| RC-3 | Restricción | Trazabilidad por UUID | Comprobar que cada evento conserva el identificador de la incidencia | Alta |

Los 5 segundos y 500 ms son objetivos internos de la propuesta, no valores exigidos por el enunciado ni resultados ya medidos. Quedan pendientes el volumen de eventos, la concurrencia y el entorno de evaluación. Las 50.000 incidencias previstas en otros diseños no equivalen a 50.000 eventos de auditoría: una incidencia puede tener muchos cambios.

## 5. Arquitectura actual y dependencias

El backend NestJS utiliza Prisma y PostgreSQL para gestionar las incidencias y sus historiales. La web consulta la API y permite realizar las operaciones municipales según los permisos del usuario. La [arquitectura general](../architecture.md) y el [despliegue](../deployment.md) describen estos componentes.

El nuevo diseño depende del backend para producir eventos, de RabbitMQ para transportarlos y de una base independiente para guardarlos. La autenticación actual se ampliará con el rol auditor y el dashboard se incorporará a `frontend-web/`.

La [unificación](disenyo-unificacion-incidencias.md) propone registrar quién une o separa reportes. Esas operaciones deberán producir eventos con las referencias al reporte y a la incidencia normalizada. La correspondencia de sus UUID se acordará antes de integrar ambos diseños, conservando los identificadores existentes. La auditoría básica no dependerá de que el [microservicio de datos externos](disenyo-datos-externos.md) esté disponible.

## 6. Alternativas consideradas

| Alternativa | Ventajas | Inconvenientes |
|---|---|---|
| Enviar cada cambio por REST durante la petición | Flujo sencillo | Una caída de auditoría afecta a la operación; escribir en dos bases puede dejar resultados parciales |
| Guardar el cambio y publicar directamente en RabbitMQ | Desacopla al consumidor | El backend puede caer después de guardar y antes de publicar |
| Guardar cambio y evento pendiente en una transacción y publicarlo después | Conserva lo pendiente y permite reintentar | Añade una tabla, un publicador y un pequeño retraso en el historial |

Se propone la tercera alternativa porque permite recuperar los envíos sin bloquear la gestión por una caída temporal del consumidor.

Para la base se elige PostgreSQL frente a introducir una base documental: reutiliza la tecnología del equipo, permite filtrar por campos comunes y guardar los detalles variables del cambio en JSONB. El servicio tendrá su propia base y no copiará el modelo completo de incidencias.

## 7. Diseño propuesto

### 7.1. Visión y flujo

Se añaden `audit-service`, `audit-db` y RabbitMQ. El backend mantiene la tabla de pendientes en su propia base. Los nombres de los servicios son propuestas de organización.

```mermaid
flowchart TD
    W["Web de auditoría"] --> A["Backend: permisos y consultas"]
    A --> D["Base principal: incidencias y outbox"]
    A -->|"Eventos pendientes"| R["RabbitMQ"]
    R --> S["Microservicio de auditoría"]
    A -->|"Consulta interna"| S
    S --> B["Base de auditoría"]
```

1. El backend comprueba los permisos y valida el cambio.
2. Guarda el cambio, su versión y el evento pendiente en una misma transacción.
3. Confirma la operación al usuario sin esperar al microservicio.
4. Un proceso publica los pendientes en RabbitMQ y los marca como enviados cuando recibe confirmación y comprueba su enrutamiento.
5. Auditoría valida el evento y lo guarda en su base.
6. Confirma el consumo después de guardar. Si ya recibió el mismo evento, lo reconoce sin insertar otra fila.

La web consultará auditoría a través del backend, que comprobará la identidad y el rol actuales. La llamada al microservicio también estará autenticada. El diagrama representa los contenedores propuestos; deberá revisarse con el equipo.

### 7.2. Interfaces y contratos

Se proponen las siguientes rutas de consulta, pendientes de implementación y documentación en OpenAPI:

| Ruta | Finalidad |
|---|---|
| `GET /audit/events` | Listado paginado con filtros por incidencia, actor, acción y fechas |
| `GET /audit/events/:eventId` | Detalle de un cambio |
| `GET /audit/statistics` | Total, cambios por tipo y evolución temporal con los mismos filtros |

El listado devolverá `items` y `nextCursor`, con 20 registros por defecto y un máximo de 100. La vista general se ordenará por fecha de almacenamiento e identificador; la secuencia de una incidencia podrá consultarse por versión. El cursor conservará filtros y orden, pero no sustituirá la autorización.

Las fechas se expresarán en UTC, con inicio incluido y fin excluido. Los indicadores se calcularán sobre todos los registros recibidos que cumplan los filtros, no solo sobre la página cargada. La serie temporal tendrá rango y granularidad acotados.

Cada evento incluirá:

| Dato | Contenido |
|---|---|
| Identidad | UUID del evento y UUID de la incidencia |
| Acción | Creación, estado, prioridad, asignación o modificación |
| Autor | Identificador y tipo de actor: usuario o servicio |
| Cambio | Campos afectados, valores anteriores y nuevos y motivo cuando exista |
| Orden y formato | Versión consecutiva por incidencia y versión del contrato |
| Trazabilidad | Fecha del cambio, servicio de origen e identificador de correlación |

Una operación puede modificar varios campos y se representará con un evento que los incluya. Los reintentos conservarán el UUID del evento. Auditoría añadirá la fecha de recepción y almacenamiento.

Errores previstos: `400` para parámetros inválidos, `401` para sesión inválida, `403` para falta de permisos, `404` para un evento inexistente y `503` cuando no se pueda consultar auditoría.

### 7.3. Modelo y gestión de datos

Se propone mantener:

- **Outbox en la base principal:** evento, incidencia, versión, contenido, estado del envío, intentos y fechas de creación, próximo intento y publicación.
- **Evento en la base de auditoría:** identificadores, acción, actor, versión, fechas, cambios en JSONB, motivo, origen y correlación.

El UUID del evento será único. La versión se asignará dentro de la transacción del cambio, evitando que dos operaciones simultáneas reciban la misma. El backend principal será inicialmente el responsable de esa secuencia; incorporar otros productores requiere acordar cómo se ordenan sus eventos.

La base de auditoría no tendrá claves foráneas a otra base. Se propondrán índices por incidencia/versión, fecha, actor y acción, ajustándolos tras medir las consultas.

Los registros solo se añadirán. No habrá borrado automático en la primera fase y el plazo definitivo se acordará con el cliente. Esto no obliga a conservar indefinidamente mensajes ya procesados o registros técnicos; su limpieza tendrá una política separada y nunca eliminará pendientes sin resolver.

No se importará el historial anterior. En incidencias existentes se registrará el primer cambio desde la activación y los valores anteriores conocidos en esa operación. El dashboard indicará desde cuándo existe cobertura.

### 7.4. Fallos, concurrencia y resiliencia

| Situación | Comportamiento propuesto |
|---|---|
| Falla la escritura en la outbox | Se revierte también el cambio de la incidencia |
| RabbitMQ está caído | Los eventos quedan pendientes en la base principal y se reintentan |
| Auditoría o su base están caídas | Los mensajes no procesados permanecen en la cola |
| Se pierde una confirmación o se reinicia un proceso | Se puede reenviar el evento; su UUID evita duplicar el registro |
| Los eventos llegan desordenados | Se conservan y se muestran por versión; los huecos se detectan |
| Un evento es inválido o falla repetidamente | Se conserva en una cola de fallidos para revisión y reenvío controlados |
| El dashboard no puede consultar | Muestra indisponibilidad y reintento, sin presentar el fallo como historial vacío |

RabbitMQ utilizará colas duraderas, mensajes persistentes y confirmaciones de publicación y consumo. El consumidor confirmará únicamente después de guardar. Los reintentos tendrán espera creciente; su número y la gestión concreta de fallidos se definirán al implementar. Mover un mensaje a fallidos tampoco debe eliminarlo antes de confirmar que se ha conservado allí.

La entrega puede repetirse, por lo que no se promete entrega exactamente una vez. Un evento repetido con contenido distinto se tratará como conflicto y no sobrescribirá el original.

La continuidad depende del espacio disponible y de conservar las bases y volúmenes. Se vigilará la acumulación y se prepararán copias y restauración. Un único nodo con almacenamiento persistente permite recuperarse de reinicios, pero no garantiza alta disponibilidad ante pérdida del equipo.

### 7.5. Seguridad

Solo `auditor` y `admin` podrán consultar listado, detalle e indicadores. Los demás roles no obtendrán acceso por tener permisos en el dashboard municipal. Tampoco se ofrecerán operaciones para editar o borrar el historial.

El autor del cambio procederá de la identidad comprobada por el backend, no de un campo enviado por el navegador. Los cambios automáticos identificarán al servicio responsable.

Las credenciales de RabbitMQ y las bases serán independientes y tendrán permisos mínimos. Auditoría no tendrá permiso para modificar incidencias. La API interna rechazará llamadas sin identidad de servicio; no confiará en cabeceras de rol arbitrarias.

Se guardarán solo campos necesarios para explicar los cambios. No se incluirán contraseñas, tokens, bytes de imágenes ni enlaces temporales. Para fotos se registrará la acción y su identificador. Los registros técnicos evitarán copiar el contenido completo de los eventos.

### 7.6. Operación y despliegue

Se propone código en `audit-service/` y servicios `audit-service`, `audit-db` y RabbitMQ en [Compose](../../docker-compose.yml), con volúmenes, comprobaciones de salud y secretos fuera del repositorio. El primer despliegue se preparará en local; la topología y coste en la nube quedan pendientes.

El backend podrá arrancar sin conexión a RabbitMQ y seguir guardando eventos pendientes. El publicador se ejecutará fuera de la transacción del cambio y coordinará los pendientes si hay varios trabajadores.

Se medirán antigüedad y número de pendientes, reintentos, mensajes fallidos, retraso de recepción y duración/errores de las consultas. Se utilizarán logs estructurados con correlación, evitando UUID como etiquetas de métricas de alta cardinalidad.

Se propone integrar las métricas con el entorno común de Prometheus/Grafana y evaluar carga con k6. La instrumentación concreta se coordinará con el equipo; no se presenta como desplegada.

El dashboard se actualizará al entrar, cambiar filtros o pulsar «Actualizar». El objetivo de 5 segundos se refiere a que el registro esté disponible para consultar, no a un refresco automático de la pantalla.

## 8. Decisiones y trade-offs

| Decisión propuesta | Beneficio | Coste o consecuencia | ADR |
|---|---|---|---|
| NestJS y PostgreSQL independiente | Reutiliza tecnología y separa los datos | Otro servicio y base que mantener | [ADR 0011](../adr/0011-microservicio-auditoria.md) |
| RabbitMQ con outbox transaccional | Recupera envíos tras fallos | Más componentes y consistencia eventual | Incluido en ADR 0011 |
| UUID por evento y versión por incidencia | Evita duplicados y permite ordenar | Requiere control transaccional | Incluido en ADR 0011 |
| Historial de solo adición | Conserva trazabilidad | Crecimiento y retención pendiente | Incluido en ADR 0011 |
| Dashboard para auditor y admin en la web | Reutiliza interfaz y sesión | Adaptar roles, permisos y consultas | Incluido en ADR 0011 |
| Importación histórica en segunda fase | Reduce el alcance inicial | No hay historial completo anterior a la activación | No |

Las elecciones recogidas forman parte de la propuesta. El [ADR 0011](../adr/0011-microservicio-auditoria.md) documenta la decisión principal y queda pendiente de revisión técnica y validación del cliente, al igual que el diseño.

## 9. Plan de implementación y migración

1. Revisar con el equipo el contrato de eventos, los permisos y la integración con la unificación.
2. Crear el microservicio, su base y RabbitMQ en Compose.
3. Preparar las migraciones de rol, versión y outbox, manteniendo los historiales existentes.
4. Incorporar la emisión a las operaciones de creación y modificación, incluidas las automáticas.
5. Implementar publicación confirmada, consumo idempotente, reintentos y gestión de fallidos.
6. Añadir consultas protegidas y dashboard con filtros, detalle e indicadores.
7. Probar permisos, fallos y carga; registrar el momento de activación y presentar los resultados al cliente.

La importación anterior se deja para una segunda fase. No se eliminarán los historiales actuales sin revisar antes sus consumidores.

Para revertir, se podrá retirar la vista y detener los procesos conservando los eventos y registros. Si se vuelve a un backend sin outbox, se deberán detener las operaciones auditables o dejar explícita la interrupción de cobertura. No se borrarán bases ni colas para realizar la reversión.

## 10. Estrategia de verificación y evaluación

| Requisito | Prueba | Resultado esperado |
|---|---|---|
| RF-1 | Crear y modificar incidencias, con usuario y servicio | Se registra acción, autor, valores y fechas correctos; una operación rechazada no aparece como cambio realizado |
| RF-2 y RC-2 | Combinar filtros y recorrer varias páginas | Resultados correctos, orden estable y límite de 100 |
| RF-3 | Comparar indicadores con datos conocidos de varias páginas | Conteos del conjunto filtrado, sin duplicados |
| RF-4 | Consultar con auditor, admin y otros roles | Solo auditor y admin acceden a todos los bloques |
| RQ-1 | Provocar fallo al guardar la outbox | No se confirma el cambio de negocio |
| RQ-2 | Detener RabbitMQ, auditoría y su base por separado | Se conserva lo pendiente y se procesa al recuperar el componente |
| RQ-3 | Reenviar y desordenar eventos | Una fila por evento y secuencia consultable por versión |
| RQ-4 | Medir confirmación en origen y disponibilidad en auditoría | Objetivo propuesto: 95 % en menos de 5 s, con relojes sincronizados y componentes disponibles |
| RQ-5 | Ejecutar k6 con filtros y páginas habituales | Objetivo propuesto: p95 < 500 ms con carga acordada |
| RC-1 | Revisar permisos de base y ensayar restauración | Aislamiento y recuperación comprobables |

En local pueden validarse contratos, permisos, transacciones, reenvíos y fallos de proceso. El rendimiento final, la red y la recuperación de infraestructura requieren el entorno real.

Antes de evaluar los objetivos se fijarán número de eventos, tasa de nuevos cambios, usuarios concurrentes, recursos y duración de la prueba. Ninguna de estas pruebas se ha ejecutado como parte de la redacción del diseño.

## 11. Riesgos, hipótesis y cuestiones abiertas

| ID | Tipo | Descripción | Impacto | Acción y responsable |
|---|---|---|---|---|
| H-1 | Hipótesis | El backend principal asigna las versiones de la incidencia | Otros productores podrían generar un orden incompatible | Equipo: confirmar propiedad antes de integrarlos |
| R-1 | Riesgo | Una operación modifica datos sin emitir evento | Historial incompleto | Backend: inventariar y probar todas las escrituras |
| R-2 | Riesgo | Una caída prolongada agota el almacenamiento | Retrasos o interrupción de operaciones | Operación: vigilar capacidad y antigüedad de pendientes |
| R-3 | Riesgo | Se incluyen datos sensibles innecesarios | Exposición en mensajes e historial | Equipo: revisar campos permitidos y registros técnicos |
| R-4 | Riesgo | Se interpreta un historial retrasado o parcial como completo | Análisis incorrecto | Web: indicar fecha de cobertura y cálculo, y avisar de retrasos conocidos |
| Q-1 | Pregunta | ¿Qué carga se usará para validar 5 s y 500 ms? | Falta un escenario de aceptación completo | Equipo y cliente: acordar volumen, concurrencia y entorno |
| Q-2 | Pregunta | ¿Cuánto tiempo se conservará el historial? | Crecimiento y recuperación | Cliente y operación: acordar plazo y copias |
| Q-3 | Pregunta | ¿Cómo se autentican servicios y se asigna el rol auditor? | Control de acceso | Responsable de autenticación: concretar mecanismo |
| Q-4 | Pregunta | ¿Cómo se corresponden UUID de reportes e incidencias normalizadas? | Trazabilidad de uniones y separaciones | Coordinar con el responsable del DD-003 |
| Q-5 | Pregunta | ¿Qué configuración de colas, reintentos y recursos se utilizará? | Fiabilidad y coste | Equipo: concretar y ensayar antes del despliegue |

## 12. Revisión y resultado

El documento recoge la propuesta de auditoría y las decisiones iniciales de alcance y tecnología. La funcionalidad no está implementada y no hay resultados de pruebas de esta solución.

El [ADR 0011](../adr/0011-microservicio-auditoria.md) recoge la decisión arquitectónica propuesta. Quedan pendientes su revisión técnica, la configuración operativa y la validación del cliente. Los cambios que surjan durante la implementación deberán reflejarse en este documento.

## Checklist de aprobación

- [x] Problema, objetivos y alcance documentados.
- [x] Alternativas y decisiones recogidas.
- [x] Contratos, datos, fallos y seguridad descritos.
- [x] Riesgos y cuestiones pendientes explícitos.
- [ ] Contratos y diagrama revisados por el equipo.
- [ ] Carga, objetivos y conservación validados.
- [ ] ADR redactado y revisado.
- [ ] Pruebas realizadas tras la implementación.
- [ ] Diseño validado por el cliente.
