# 2026-12-08 - Especificación: preparar el microservicio de auditoría

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA que creó la especificación: GPT-6; identificador exacto de la variante no disponible.

- Última actualización: 2026-12-08.
- Estado: implementado y verificado para el alcance de #246. Spec y plan aprobados por Artina; 39 pruebas, tipos, lint, compilación y esquema correctos. Verificación real de infraestructura ejecutada por Artina el 2026-12-08: construcción, migraciones, unicidad, solo adición, salud, recuperación y persistencia correctas.
- Rama: `feature/infraestructura-auditoria`, creada desde `dev` en `9fbbc59`.
- Issue: [#246](https://github.com/PulsadorUrbano/urban-pulse/issues/246).
- Plan: [Plan de implementación](plan.md).
- Referencias: [diseño final](../../../disenyo/disenyo.md), [ADR 0011](../../../adr/0011-microservicio-auditoria.md) y [contribución](../../../../CONTRIBUTING.md).

## Objetivo y decisiones vigentes

Preparar `audit-service`, su base PostgreSQL independiente y RabbitMQ para que puedan arrancarse en el entorno local y aplicarse las migraciones de auditoría. Definir los contratos que utilizarán las siguientes issues sin adelantar su implementación.

| Subissue | Entrega incluida en esta PR |
| --- | --- |
| [#247](https://github.com/PulsadorUrbano/urban-pulse/issues/247) | Contratos de eventos y consultas; inventario de operaciones auditables y datos excluidos. |
| [#248](https://github.com/PulsadorUrbano/urban-pulse/issues/248) | Proyecto NestJS y TypeScript, configuración validada, scripts y salud del proceso. |
| [#249](https://github.com/PulsadorUrbano/urban-pulse/issues/249) | Modelo de eventos, migración y conexión con la base independiente. |
| [#250](https://github.com/PulsadorUrbano/urban-pulse/issues/250) | Dockerfile, servicios Compose, configuración de ejemplo, persistencia, healthchecks y arranque documentado. |

- Alcance confirmado: contratos, estructura del servicio, persistencia independiente e infraestructura local de las subissues #247 a #250.
- Decisiones de arquitectura de referencia: NestJS y TypeScript, PostgreSQL independiente, RabbitMQ y futura outbox transaccional, según el diseño y el ADR 0011. Las decisiones concretas de esta especificación están pendientes de revisión.
- Suposiciones por validar: disponibilidad de Docker y de los puertos locales; versiones y operaciones del backend tras actualizar `dev`.
- Fuera de alcance: outbox y modificaciones del backend de negocio, publicador, consumidor RabbitMQ, reintentos, consultas HTTP de auditoría, permisos y rol auditor, dashboard y observabilidad completa. No se registra todavía actividad real de incidencias.

## Contexto verificado

- El backend utiliza NestJS 12, TypeScript estricto, ESM, Prisma 7, PostgreSQL, pnpm y Vitest. Se tomará como referencia para el servicio independiente, con versiones coherentes con la base actualizada.
- Compose contiene la base principal, backend y frontend web. No existe `audit-service` en la base local revisada.
- El backend permite crear incidencias, adjuntar imágenes y modificar estado, prioridad y asignación. Existen cambios automáticos de prioridad e historiales propios que deben conservarse.
- El diseño y el ADR proponen base independiente, RabbitMQ y outbox transaccional; figuran como propuestas y no como capacidades ya entregadas.

## Contrato HTTP y eventos

### Contratos (#247)

Crear `docs/auditoria/contratos.md` como referencia común del productor, consumidor y futuras consultas. No duplicar contratos de negocio ni crear un paquete compartido antes de necesitarlo.

- Evento con UUID estable (`eventId`), UUID de incidencia (`incidentId`), versión del esquema y versión consecutiva por incidencia. Diferenciar ambas versiones.
- Actor discriminado entre usuario verificado y servicio identificado; conservar su identidad histórica sin consultar la base principal desde auditoría.
- Acción, fecha de ocurrencia UTC, correlación y motivo cuando corresponda; definir campos obligatorios, opcionales, límites y nulabilidad. La fecha de recepción la asignará auditoría.
- Cambios con valores anteriores y nuevos mediante una lista explícita de campos admitidos. No copiar objetos completos de usuarios, peticiones ni entidades.
- Inventariar creación, cambios de estado, prioridad manual/automática y asignaciones, incluidos efectos secundarios dentro de una operación. Revisar la incorporación de imágenes y las operaciones de unificación según el código actualizado; distinguir operaciones existentes de futuras.
- Excluir contraseñas, tokens, cabeceras, credenciales, contactos personales y URL firmadas. Definir el tratamiento de textos libres y motivos para limitar datos personales.
- Definir contratos futuros de `GET /audit/events`, `GET /audit/events/:eventId` y `GET /audit/statistics`, sin implementar sus rutas en esta issue.
- Historial filtrable por incidencia, actor, acción y fechas UTC, con cursor estable y orden total; 20 resultados por defecto y máximo 100. Las estadísticas usarán el mismo conjunto filtrado, con rango y granularidad acotados.
- Documentar resultado vacío, cursor inválido, recurso ausente, autenticación, permisos e indisponibilidad. El acceso futuro será a través del backend para `auditor` y `admin`.

Los nombres definitivos de acciones, formas JSON, límites y ejemplos están definidos en [contratos de auditoría](../../../auditoria/contratos.md). Se incluyen cinco acciones: creación, estado, prioridad, asignación e incorporación de imágenes. Una asignación conserva su cambio de estado en el mismo evento. Los motivos se conservan como texto restringido a lectores autorizados y acotado a 1000 puntos de código, con indicador de recorte; no se promete anonimización de texto libre.

### Salud del servicio

| Método y ruta | Entrada | Respuesta prevista | Entrega |
| --- | --- | --- | --- |
| `GET /health` | Sin cuerpo | `200`, JSON `{ "status": "ok" }`, si el proceso responde | #248 |
| `GET /health/ready` | Sin cuerpo | `200`, JSON `{ "status": "ok" }`, si la base y la tabla están preparadas; `503` si no lo están, espera máxima de dos segundos | #249 |

El error de preparación usa `ServiceUnavailableException` y el mensaje `La base de auditoría no está preparada.`. Estos endpoints no exponen credenciales ni datos de auditoría.

## Modelos y objetos Prisma

| Modelo nuevo | Datos persistidos | Relaciones y restricciones |
| --- | --- | --- |
| `EventoAuditoria` (`audit_events`) | UUID de evento e incidencia, acción, actor, versiones, fechas, correlación, motivo y cambios JSONB | UUID de evento y pareja incidencia/versión únicos; índices de consulta; sin claves foráneas a la base principal |

- Almacenamiento de esta fase: PostgreSQL independiente (`audit-db`).
- Ciclo de vida: historial conservado, sin endpoints de edición o borrado ni eliminación automática de registros.
- Base de datos y migraciones: esquema y migraciones propios de `audit-service/`; no se modifica el modelo Prisma del backend.

### Persistencia (#249)

- PostgreSQL y Prisma independientes del backend. Configuración de conexión y migraciones propias; sin relaciones ni consultas a la base principal.
- Guardar identidad del evento, incidencia, acción, actor, versiones, fechas de ocurrencia y recepción, correlación, motivo y cambios JSONB según #247.
- Imponer unicidad de `eventId` y de `(incidentId, incidentVersion)` en la base e índices para historial por incidencia, actor, acción y fechas, contemplando el desempate del cursor.
- Los UUID de incidencia y usuario serán referencias históricas, sin claves foráneas a tablas externas.
- Migración versionada y reproducible sobre una base vacía, sin `db push` ni cambios en la base principal. La aplicación no expondrá edición o borrado del historial.
- Preparar generación del cliente, despliegue de migraciones y cierre ordenado de la conexión.
- Implementado en `audit-service/prisma/schema.prisma` y la migración `20261208000000_crear_eventos_auditoria`: `incidentVersion` es BigInt acotado al entero seguro del contrato, actor y motivo se guardan en columnas, y cambios en JSONB. El SQL añade comprobaciones básicas y un trigger que impide UPDATE/DELETE/TRUNCATE. La validación completa del evento corresponde al futuro consumidor.
- `AUDIT_DATABASE_URL` es obligatoria y distinta de `DATABASE_URL`; el servicio no usa la URL principal como fallback. La conexión es diferida para conservar `/health` ante una caída. El pool limita conexiones a cinco y conexión/consulta a un segundo; preparación limita la respuesta a dos segundos.

## Diseño mínimo

### Proyecto y salud (#248)

- Crear `audit-service/` con dependencias y lockfile propios, organización sencilla por funcionalidad, TypeScript estricto y pruebas con Vitest.
- Seguir las convenciones del backend: código propio y documentación en español, ESM e imports relativos con extensión `.js`. Conservar los nombres de contratos públicos y dependencias.
- Añadir comandos de desarrollo, compilación, ejecución de producción, lint y pruebas. Evitar copiar módulos de negocio o dependencias innecesarias del backend.
- Validar puerto y configuración requerida al arrancar; errores claros sin revelar secretos. Añadir `.env.example` y excluir `.env`, compilación y clientes generados del control de versiones.
- En #248, `PORT` usa 3001 por defecto y acepta dígitos decimales con valor entero de 1 a 65535; `NODE_ENV` usa `development` por defecto y admite `development`, `test` o `production`. Los valores vacíos son inválidos. Cargar `.env` desde el directorio de trabajo sin sustituir variables del proceso; validar antes de crear Nest. La configuración de base y broker se incorporará cuando se conecten en sus tareas.
- `GET /health` indicará que el proceso responde. La disponibilidad de PostgreSQL se comprobará por separado con `GET /health/ready` al incorporar #249; devolverá `503` si la base no está preparada.
- RabbitMQ se comprobará con su propio healthcheck de Compose. Hasta implementar el consumidor, la salud de auditoría no afirmará que consume eventos ni dependerá de una conexión ficticia al broker.

### Infraestructura y arranque (#250)

- Añadir `audit-service`, `audit-db` y `rabbitmq` a Compose, conservando el arranque existente.
- Se utiliza el perfil opcional `audit`: el arranque existente no requiere las nuevas variables. Una tarea `audit-migrate` aplica las migraciones antes de iniciar la API; utiliza el target `migrator`, separado del target `runtime` de producción. Ambos ejecutan con usuario `node`.
- Base y broker con credenciales explícitas y volúmenes propios. Auditoría utilizará su propia URL de base; no compartirá las credenciales de la base principal.
- PostgreSQL y RabbitMQ accesibles por la red de Compose; publicar puertos locales solo cuando sean necesarios y enlazarlos a `127.0.0.1`. El puerto del servicio será configurable para evitar colisiones.
- Dockerfile de varias etapas, instalación reproducible desde lockfile y ejecución del código compilado. Incluir todos los archivos necesarios para Prisma y las migraciones.
- Definir healthchecks reales y orden de arranque; comprobar la preparación de la base antes de aplicar migraciones. Documentar un procedimiento explícito y repetible.
- Actualizar `.env.example`, README y guía de desarrollo/despliegue solo donde cambie el procedimiento. No incluir secretos ni sustituir `.env` del usuario.
- Puertos locales predeterminados: auditoría 3010 (interno 3001), PostgreSQL 5433, AMQP 5672 y administración del broker 15672, todos enlazados a `127.0.0.1`. Volúmenes `audit_pgdata` y `rabbitmq_data`; hostname estable del broker. URL de auditoría explícita, coherente con sus credenciales y con caracteres reservados codificados.
- `npm run verify:infra` ejecuta la verificación en el proyecto separado `urbanpulse-audit-verificacion`, con credenciales, puertos y volúmenes de prueba propios. Comprueba migraciones, unicidad, solo adición, caída/recuperación y persistencia sin tocar la base principal ni borrar volúmenes.

## Criterios de aceptación

1. Los contratos documentan evento, acciones, actor, versiones, tiempos, cambios, consultas y errores, con ejemplos coherentes y exclusiones explícitas.
2. `audit-service` compila y arranca con configuración válida; rechaza configuración inválida sin mostrar credenciales. Su endpoint de salud responde.
3. La migración se aplica sobre `audit-db` vacía y repetir el despliegue de migraciones no falla ni duplica estructuras. La base rechaza eventos con `eventId` repetido.
4. El modelo permite conservar actores y UUID de incidencias sin dependencia de la base principal y soporta los filtros y el orden del contrato.
5. Compose construye y arranca los tres servicios nuevos con persistencia y healthchecks; auditoría distingue proceso disponible de base preparada.
6. La documentación permite reproducir instalación, configuración, migraciones y arranque. Diferencia infraestructura preparada de auditoría funcional pendiente.
7. El diff no introduce cambios en operaciones de negocio, frontends ni datos existentes.

## Documentación de endpoints

Los contratos futuros de eventos y consultas se documentarán en `docs/auditoria/contratos.md`. La salud y preparación se documentarán en `audit-service/README.md`, con rutas, respuestas y sus límites. Esta PR no implementa los endpoints de consulta de auditoría ni modifica los endpoints de incidencias.

## Estrategia de verificación

- #247: revisión de contratos frente a operaciones reales, ejemplos, referencias y coherencia de nombres; sin tests automáticos para texto.
- #248: pruebas unitarias de configuración y salud, lint y compilación del servicio.
- #249: validación del esquema, generación del cliente, compilación y comprobación de migraciones/unicidad sobre una base de prueba independiente. No utilizar datos ni volúmenes principales para estas pruebas.
- #250: validación de Compose sin imprimir secretos, construcción y arranque local de los servicios nuevos, salud y conservación de datos tras reiniciar. Este recorrido verifica infraestructura; no el flujo completo de eventos.
- Registrar comprobaciones ejecutadas y pendientes en el plan. Si Docker o la instalación no están disponibles, indicar la limitación sin dar el arranque por verificado.

Los resultados reales se registran en [el plan](plan.md#confirmación-de-implementación).

## Forma de entrega

Spec y plan aprobados por Artina. Se trabaja por subissue. Artina realizó los commits de #247 y #248 y autorizó al asistente a realizar los siguientes commits de esta PR el 2026-12-08. Si una subissue crece o contiene cambios independientes, se propondrá dividir su commit. Al terminar las cuatro subissues se preparará una PR hacia `dev`, con descripción detallada y evidencias reales.
