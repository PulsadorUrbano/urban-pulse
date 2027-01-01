# Servicio de auditoría

Microservicio independiente de UrbanPulse con NestJS, TypeScript y Prisma. Incluye configuración, salud, migraciones, consumidor RabbitMQ opcional, persistencia y conciliación de duplicados, consultas internas autenticadas y métricas privadas. El backend expone las consultas públicas con JWT y permisos actuales de admin/auditor; la web incorpora su dashboard.

Referencias: [contratos](../docs/auditoria/contratos.md), [spec](../docs/spec/features/08-12-26-infraestructura-auditoria/spec.md) y [plan](../docs/spec/features/08-12-26-infraestructura-auditoria/plan.md).

## Desarrollo local

Requiere Node.js 22 o superior y pnpm 10.34.8. Ejecutar desde `audit-service/`:

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm run migrate:deploy
pnpm run start:dev
```

En PowerShell, usar `Copy-Item .env.example .env` para crear la configuración local. No sobrescribir un `.env` existente. El archivo se carga desde el directorio de trabajo y las variables ya definidas en el proceso tienen prioridad.

Si `pnpm` no está instalado globalmente, sustituirlo por `npx --yes pnpm@10.34.8`; por ejemplo, `npx --yes pnpm@10.34.8 install --frozen-lockfile` y `npx --yes pnpm@10.34.8 run start:dev`. No mezclar instalaciones con npm ni crear un segundo lockfile.

| Variable | Predeterminado | Validación |
| --- | --- | --- |
| `PORT` | `3001` | Dígitos decimales, entero entre 1 y 65535; vacío no válido |
| `NODE_ENV` | `development` | `development`, `test` o `production`; vacío no válido |
| `AUDIT_DATABASE_URL` | Sin predeterminado | URL PostgreSQL obligatoria con host, usuario, contraseña y base; independiente del backend |

Completa `AUDIT_DATABASE_URL` con una base PostgreSQL propia, accesible y vacía antes de ejecutar la migración. El ejemplo usa el puerto local 5433; la infraestructura Compose se incorpora en #250. Codifica los caracteres reservados de las credenciales en la URL (por ejemplo, `@` como `%40`). No reutilices `DATABASE_URL` ni las credenciales del backend.

La configuración se valida antes de crear la aplicación. Los errores propios indican la variable y la regla sin imprimir el valor recibido. La conexión es diferida: una caída de PostgreSQL no impide que el proceso arranque y responda a `/health`, pero deja `/health/ready` en `503`. El consumidor exige configuración RabbitMQ si se activa; el muestreo opcional de colas también usa su propia conexión AMQP.

El proceso escucha en `0.0.0.0` para admitir su posterior ejecución en contenedor. No habilita CORS ni sirve una interfaz web. Para terminar el desarrollo local, usar `Ctrl+C`.

## Salud

`GET http://localhost:3001/health`, sin cuerpo ni autenticación, devuelve `200`:

```json
{ "status": "ok" }
```

Solo confirma que el proceso responde. No consulta PostgreSQL, RabbitMQ ni comprueba cobertura del historial.

`GET /health/ready` comprueba la conexión y la presencia de la tabla migrada, sin leer contenido del historial. Devuelve `200` con `{ "status": "ok" }` o `503` con el mensaje `La base de auditoría no está preparada.`. La espera se limita a dos segundos y el driver limita también conexión/consulta a un segundo. Ninguna de las dos rutas requiere JWT ni revela credenciales. No comprueban RabbitMQ ni cobertura; las consultas públicas `/audit/events` y `/audit/statistics` están implementadas en el backend.

## Persistencia y migraciones

El modelo `EventoAuditoria` se guarda en `audit_events`: UUID de evento e incidencia, actor discriminado, acción, versiones, fechas UTC con milisegundos, correlación, motivo opcional y cambios JSONB. Las acciones Prisma se traducen a los valores del contrato mediante `@map`. `incidentVersion` es `BigInt` en Prisma; las consultas lo convierten al entero JSON seguro definido en la versión 1. No se devuelve directamente un `BigInt` mediante JSON.

La migración impone identidad única de evento y de pareja incidencia/versión, índices de tiempo/incidencia/actor/acción y restricciones básicas de versión, actor y motivo. Un trigger rechaza UPDATE, DELETE y TRUNCATE del historial. Esta protección se combina con la validación completa del consumidor; no sustituye los permisos de administración. No hay relaciones con tablas de la base principal.

`pnpm run migrate:deploy` aplica las migraciones versionadas de `prisma/migrations/`; repetirlo no reaplica una migración completada. No se ejecutan `db push`, semillas ni migraciones al arrancar la API. `pnpm run build` genera y compila el cliente Prisma sin necesitar conexión a PostgreSQL; la URL sigue siendo obligatoria para iniciar el servicio o aplicar migraciones.

## Comandos

| Comando | Uso |
| --- | --- |
| `pnpm run start:dev` | Desarrollo con recarga |
| `pnpm run start` | Compilar e iniciar con Nest CLI |
| `pnpm run build` | Compilar producción en `dist/`, sin pruebas |
| `pnpm run prisma:generate` | Generar cliente Prisma ESM en `src/generated/prisma/` |
| `pnpm run prisma:validate` | Validar esquema y configuración de Prisma |
| `pnpm run migrate:deploy` | Aplicar migraciones a la base indicada por `AUDIT_DATABASE_URL` |
| `pnpm run start:prod` | Ejecutar `dist/main.js` previamente compilado |
| `pnpm run typecheck` | Comprobar tipos de código, pruebas y configuración |
| `pnpm run lint` | Analizar código y pruebas con Oxlint |
| `pnpm test` | Pruebas unitarias sin servicios externos |

Las pruebas viven en `test/`, separadas por funcionalidad. Verifican configuración, salud, tiempos de espera, conexión y cierre con dobles; no abren puertos ni requieren Docker. Genera el cliente con `pnpm run prisma:generate` antes de pruebas o tipos tras una instalación limpia.

## Docker Compose

La [guía de despliegue](../docs/deployment.md#auditoría-opcional) describe las variables y el perfil `audit`. El Dockerfile separa la imagen de migración (con Prisma CLI) de la imagen de ejecución (solo producción). No copia `.env`, dependencias del host ni clientes generados locales a la construcción.

Desde la raíz, `docker compose --profile audit up -d --build --wait audit-service` prepara base y broker, aplica las migraciones y arranca la API. La URL de ejemplo local pasa a `http://127.0.0.1:3010/health`; el puerto publicado es configurable con `AUDIT_PORT`.

Desde esta carpeta, `npm run verify:infra` comprueba la infraestructura real en el proyecto separado `urbanpulse-audit-verificacion`, con sus propios datos y credenciales de prueba. Verifica reaplicación de migraciones, eventos duplicados, inmutabilidad, salud, caída/recuperación y persistencia. Retira sus contenedores al terminar y conserva los volúmenes. Requiere Docker accesible y los puertos 43190, 54330, 56730 y 15673 disponibles; no escribe en la base principal ni modifica `.env`.

## Consumidor y recuperación

Configurar `AUDIT_CONSUMER_ENABLED=true` y `AUDIT_RABBITMQ_URL=amqp://usuario:contraseña@127.0.0.1:5672/audit` en el entorno local, codificando caracteres reservados. En Compose se configura en el `.env` raíz con host `rabbitmq`. No usar credenciales de ejemplo en despliegues compartidos. El valor inicial es false; desactivado no abre consumidores, aunque las métricas de colas pueden mantener su propia conexión AMQP. Un broker inaccesible no bloquea el arranque HTTP. La configuración mal formada del consumidor activo sí falla antes de arrancar, sin imprimir la URL.

Consume `urbanpulse.audit.events` y `urbanpulse.audit.retry` con ack manual y prefetch 1 por consumidor, hasta dos procesamientos en vuelo por instancia. Valida UTF-8/JSON sin claves duplicadas y el contrato v1, incluidos tipos exactos, actores, UUID, fechas, cambios y propiedades AMQP. No consulta la base principal ni corrige entradas inválidas. Solo confirma después del commit o de conciliar un duplicado idéntico. `receivedAt` lo asigna SQL al insertar por primera vez y no cambia al repetir.

Las restricciones SQL resuelven duplicados concurrentes. La igualdad compara todo el evento por contenido semántico, sin depender del orden de propiedades; conserva el orden de arrays. UUID alterado o UUID alternativo para incidencia/versión existente se conservan como conflictos sin sobrescribir. Acepta versiones desordenadas; la función interna de huecos calcula intervalos ausentes hasta la máxima observada, sin endpoint ni garantía de cobertura futura.

| Situación | Destino |
| --- | --- |
| Error SQL/red transitorio | Retry: hasta tres reintentos, esperando 1, 5 y 30 segundos. |
| Contrato/transporte inválido o conflicto | Failed directamente. |
| Reintentos agotados | Failed con código REINTENTOS_AGOTADOS. |

Retry y failed son colas classic durables nuevas, enlazadas al exchange `urbanpulse.audit` por `incident.retry` e `incident.failed`. No se cambian los argumentos de la cola principal. Ninguna usa TTL, DLX ni descarte por capacidad. Los traslados conservan los bytes e identificadores originales y requieren publisher confirm sin basic.return antes del ack del original. Si falla el traslado o queda incierto, el original se recupera al cerrar la sesión; reconecta con espera. Es posible una copia repetida, que debe contrastarse con el original.

La espera de retry se conserva en cabeceras operativas, junto al contador; al reiniciar respeta la fecha, sin depender de un temporizador perdido. Un consumidor espera con la entrega sin ack y no bloquea el principal. El presupuesto es por cadena: caídas entre procesamiento y ack pueden repetir un intento. Los relojes deben estar sincronizados; se admite un margen de 5 segundos sobre la espera máxima de 30. El servicio cierra consumidores y da hasta 5 segundos a operaciones en curso antes de cortar AMQP y después desconectar Prisma. Durabilidad local depende del broker/volumen y su capacidad; no equivale a alta disponibilidad.

### Reenvío individual de fallidos

El log de conservación muestra únicamente código y `failure-id` SHA-256, sin cuerpo ni motivo. Con la misma URL AMQP, desde audit-service/ y tras `npm run build`, sustituir HUELLA por los 64 caracteres del fallo:

```bash
npm run audit:reenviar -- --failure-id HUELLA
npm run audit:reenviar -- --failure-id HUELLA --confirmar HUELLA
```

La primera invocación inspecciona; no publica ni confirma entregas. La segunda reenvía una sola entrega coincidente tras reparar la causa, conserva cuerpo/identidad y abre un nuevo ciclo de procesamiento con hasta tres reintentos. Si vuelve a fallar, permanece en failed con reenvíos=1 y la herramienta rechaza un segundo ciclo de esa cadena. Un conflicto seguirá siendo conflicto; no se puede reparar editando el historial ni el cuerpo desde la CLI.

Examina como máximo 100 entregas, mantiene las ajenas sin ack y las devuelve al cerrar. `NO_ENCONTRADO_EN_LOTE` (salida 2) no significa que el fallo no exista: puede estar después del lote o en uso. No hay opción all ni purga ni consumidor automático de failed. Puede cambiar el orden de esa cola. En error de argumentos, presupuesto o transporte sale con código 1; si la confirmación fue incierta no se presume ausencia de publicación y se admiten duplicados. Copias de un mismo fallo pueden ser seleccionadas por invocaciones concurrentes: no hay exclusión global, pero el historial permanece protegido. La herramienta necesita permisos AMQP sobre estas colas/exchange; no usa JWT ni permisos de dashboard.

Al terminar espera el cierre ordenado de los canales (máximo 5 segundos), para que el broker procese el ack del seleccionado o recupere los no confirmados antes de cortar el socket. Si ese cierre falla o vence, puede haber reentrega: el éxito de publicación no equivale a garantía de una única retirada del origen.

Para desactivar, poner `AUDIT_CONSUMER_ENABLED=false` y reiniciar/recrear solo audit-service; no borrar colas ni volúmenes. El productor puede continuar acumulando mensajes. Evidencias y límites en el [plan de #262](../docs/spec/features/26-12-13-consumidor-auditoria/plan.md).

### Verificación aislada del consumidor

Desde audit-service/, `npm run verify:consumidor` compila y ejecuta el recorrido real de PostgreSQL/RabbitMQ. Requiere Docker Desktop y utiliza un proyecto/base nuevos con puertos dinámicos y volúmenes conservados. No usa la base principal ni las bases habituales de auditoría. Incluye caídas/reinicios y una espera real de 30 segundos, por lo que tarda varios minutos.

El script comprueba duplicados concurrentes, conflictos, huecos, dos procesos consumidores, SIGKILL después de un commit SQL real y antes del ack, caída de audit-db, espera persistida y agotamiento, traslados sin destino, corte del socket, reenvío incierto, límite de 100 entregas y persistencia de las tres colas tras reiniciar RabbitMQ. Los fallos de confirmación ocultada y de ack interrumpido son puntos controlados del verificador, no particiones de red. Los procesos y puntos de prueba están en scripts/, fuera de src/ y de la imagen productiva. Toda entrega inspeccionada se contrasta con un cuerpo e identidad conocidos; no se exige entrega exactamente una vez.

## Configuración de consultas internas (#267)

Activar AUDIT_QUERY_ENABLED=true en ambos componentes. AUDIT_INTERNAL_TOKEN debe ser un secreto independiente base64url de 32 bytes, compartido solo por backend y audit-service. AUDIT_CURSOR_SECRET es otro secreto del mismo formato, exclusivo del servicio. Generar cada uno con `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"` y guardar fuera de Git. Rotar token coordinadamente; rotar cursor obliga a empezar desde primera página.

El backend usa AUDIT_SERVICE_URL (origen sin rutas/credenciales). En Compose local, http://audit-service:3001 exige AUDIT_INTERNAL_ALLOW_HTTP=true explícito: no cifra tráfico, usar HTTPS en otros entornos. No publicar secretos en logs. Desactivado conserva salud, consumidor y CLI sin exigir estas claves. Las consultas GET /internal/audit/* exigen Bearer interno y no aceptan un rol de cliente como identidad. Listado, detalle e indicadores están implementados en #270/#271; la evidencia real y las limitaciones se registran en el plan de #267.

## Consultas de auditoría (#267)

El backend ofrece GET /audit/events, GET /audit/events/:eventId y GET /audit/statistics exclusivamente a usuarios activos admin/auditor, validando JWT y rol actual en la base principal incluso con DEV_MODE. El servicio interno autentica cada consulta con AUDIT_INTERNAL_TOKEN; no recibe JWT del usuario ni consulta la base principal.

Activar AUDIT_QUERY_ENABLED=true en ambos procesos; configurar origen AUDIT_SERVICE_URL y token aleatorio base64url de 32 bytes en backend, el mismo token y otra clave AUDIT_CURSOR_SECRET de 32 bytes en audit-service. No reutilizar JWT_SECRET. Compose local usa http://audit-service:3001 y exige AUDIT_INTERNAL_ALLOW_HTTP=true explícito: no cifra transporte, usar HTTPS en entornos no confiables. Mantener secretos fuera de Git y rotarlos coordinadamente; la rotación de cursor invalida recorridos anteriores. Desactivado conserva salud/consumidor y responde 503 a consultas públicas autorizadas.

Filtros: incidentId, actorType, actorId compatible con tipo, action, from/to UTC reales; se intersectan y rechazan repeticiones, anidaciones, vacíos y desconocidos. Listado: limit=20 por defecto, máximo 100, cursor opaco autenticado ligado a filtros, orden occurredAt/eventId descendente, sin instantánea entre páginas. Cambiar limit está permitido; cambiar filtros exige reiniciar. Motivo y changes solo en detalle.

Indicadores: granularity=day|week|month, UTC con semanas desde lunes; ambos extremos temporales o ninguno (últimos 30 días incluyendo hoy), máximo 366 inclusivos; cinco acciones y períodos con ceros. Una sentencia garantiza coherencia de sumas. coverageStartedAt=null porque no existe activación global confirmada; consistency=eventual. Caídas y timeouts son 503, nunca resultados vacíos ficticios.

Verificación nueva, desde backend: `npm run verify:consultas-auditoria`. Requiere dependencias de ambos componentes ya instaladas y Docker accesible; compila audit-service automáticamente, crea proyecto/bases con nombres únicos (PostGIS y PostgreSQL), conserva volúmenes y no usa bases habituales, AWS ni telemetría. Incluye HTTP real de módulos de consultas/autenticación sin arrancar el AppModule con Observe; no demuestra integración externa de telemetría ni recorrido completo #279. Regresión del consumidor, desde audit-service: `npm run verify:consumidor`. No borrar volúmenes para repetir.

## Observabilidad de auditoría (#280)

Logs seguros con correlación y métricas privadas opcionales en `GET /internal/metrics`, con `AUDIT_METRICS_ENABLED` y un `AUDIT_METRICS_TOKEN` independiente. Configuración, catálogo, límites de los gauges e integración con el colector en la [guía de observabilidad](../docs/auditoria/observabilidad.md). Verificación aislada nueva desde `backend/`: `npm run verify:observabilidad`; no sustituye el recorrido completo ni las pruebas de carga.

## Operación, copias y evidencias (#279)

La [guía de operación](../docs/auditoria/operacion.md) describe activación y cobertura desconocida, diagnóstico, reenvío, copias coordinadas, restauración en recursos nuevos y desactivación conservando datos. `coverageStartedAt` sigue siendo null; no existe importación histórica ni retención acordada con cliente.

Verificadores desde `backend/`: `npm run verify:auditoria` (flujo y fallos), `npm run verify:auditoria-carga` (perfil local medido) y `npm run verify:auditoria-operacion` (dos proyectos aislados, copia/restauración SQL y recuperación de pendiente). Preservan volúmenes y declaran sus límites. Resultados y pendientes en el [plan de #279](../docs/spec/features/26-12-19-validacion-operacion-auditoria/plan.md); no confundir estos ensayos con activación cloud, respaldo físico del broker o aceptación del cliente.
