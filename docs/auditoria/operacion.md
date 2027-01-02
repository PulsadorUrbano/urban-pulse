# Operación y recuperación de auditoría (#283)

- Responsable: Artina (`artina09`), con asistencia de Codex, modelo GPT-6 (variante exacta no expuesta).
- Preparación: 2026-12-30. [Plan y evidencia real](../spec/features/26-12-19-validacion-operacion-auditoria/plan.md); [contratos](contratos.md), [observabilidad](observabilidad.md), [integración](pruebas-integradas.md) y [carga local](carga.md).
- Esta guía describe la implementación disponible. No registra una activación global, una política de retención aprobada ni una aceptación del cliente.
- Revisión documental: 2027-01-02. El [ADR 0011](../adr/0011-microservicio-auditoria.md) está aceptado como decisión arquitectónica. Los resultados de los ensayos mantienen sus fechas y límites originales; la aceptación del ADR no modifica los pendientes operativos de esta guía.

## Activación por etapas

Los comandos Compose se ejecutan desde la raíz del repositorio. Antes de empezar, identificar revisión desplegada, responsables, bases/volúmenes y copias disponibles. Conservar los `.env` existentes y completar las variables de sus ejemplos sin guardar secretos en Git. En entornos compartidos, reemplazar las credenciales de ejemplo y usar transporte protegido; `AUDIT_INTERNAL_ALLOW_HTTP=true` solo habilita explícitamente el HTTP local de Compose, no lo cifra.

1. **Base principal y productor.** Aplicar las migraciones versionadas del backend según [despliegue](../deployment.md#construcción-y-arranque), con las escrituras detenidas durante la actualización. Comprobar `audit_outbox`, las columnas de reserva/publicación y `Incident.versionAuditoria`. El productor captura siempre las operaciones auditables: no tiene un interruptor independiente. Una transacción fallida de outbox debe revertir la operación; no se debe habilitar escritura sobre una versión antigua del backend que omita la captura.
2. **Almacenamiento y broker.** Configurar `AUDIT_DB_*`, `AUDIT_DATABASE_URL`, `RABBITMQ_*` y `AUDIT_RABBITMQ_URL`, con bases/credenciales propias, URL codificadas y vhost `audit`. Mantener inicialmente publicador, consumidor y consultas desactivados. Ejecutar:

   ```bash
   docker compose --profile audit config --quiet
   docker compose --profile audit up -d --build --wait audit-service
   docker compose --profile audit ps -a
   ```

   `audit-migrate` debe terminar correctamente; `/health/ready` debe devolver 200. No activar productores externos para compensar un fallo de migración. El perfil no activa por sí mismo publicador/consumidor/consultas. Cambiar contraseñas de inicialización no rota las de volúmenes ya existentes.
3. **Consumo y publicación.** Activar `AUDIT_CONSUMER_ENABLED=true` en auditoría y `AUDIT_PUBLISHER_ENABLED=true` en backend; recrear los procesos afectados, conservando bases y broker. Las colas `urbanpulse.audit.events`, `.retry` y `.failed` y el exchange `urbanpulse.audit` se declaran de forma compatible por los procesos. Comprobar una operación controlada y la persistencia del mismo UUID, versión, actor y cambios. Un publisher confirm prueba recepción/enrutamiento en RabbitMQ, no recepción final en audit-db.
4. **Consultas.** Activar `AUDIT_QUERY_ENABLED=true` en ambos procesos; configurar `AUDIT_INTERNAL_TOKEN` compartido entre ellos, `AUDIT_CURSOR_SECRET` exclusivo del servicio y `AUDIT_SERVICE_URL`. Token interno y clave de cursor son secretos independientes base64url de 32 bytes, distintos de JWT y de métricas. Con JWT real de usuario activo `admin`/`auditor`, comprobar listado, detalle e indicadores; comprobar rechazo para otro rol. La web consume esas rutas y debe retirar datos al perder permiso o sesión.
5. **Observación y registro operativo.** Activar métricas privadas con `AUDIT_METRICS_ENABLED` y un `AUDIT_METRICS_TOKEN` independiente, limitar acceso de red y configurar el colector. El scrape Prometheus local está verificado; la integración con el colector común sigue pendiente de acceso/aceptación. Registrar la puesta en servicio real sin deducirla de los ensayos locales.

Tras editar variables, recrear los procesos correspondientes: `restart` no carga una nueva configuración Compose. Por ejemplo, si cambian ambos:

```bash
docker compose --profile audit up -d --no-deps --force-recreate backend audit-service
```

No recrear las bases para cambiar una bandera de aplicación. Si cambia código, construir las imágenes de la revisión elegida antes de iniciar. El ensayo aislado de esta guía no construye ni acredita la imagen productiva completa.

## Inicio de cobertura

Registrar fuera de los datos de prueba: revisión e imágenes desplegadas; fecha/hora UTC de inicio conocido del productor; entorno y responsable; operaciones cubiertas; interrupciones conocidas; resultado de una operación trazada hasta consulta. Cubiertas actualmente: alta, estado, prioridad manual/automática, asignación e incorporación de fotos. La captura empieza con el productor transaccional, aunque el publicador o consumidor estén desactivados.

El registro debe indicar **desconocido** si no hay evidencia de una fecha global. El evento más antiguo no demuestra cobertura completa: puede haber entregas tardías, huecos o datos previos sin importar. `coverageStartedAt` permanece `null` y `consistency` es `eventual`; esta tarea no añade una fuente de activación a la API. No importar historial ni inventar fechas de cobertura. Retención definitiva y aprobación del cliente siguen pendientes; no hay borrado automático de outbox ni de audit-db.

## Diagnóstico y recuperación

| Señal | Interpretación y actuación |
| --- | --- |
| `/health` 200 | Solo proceso HTTP vivo; no acredita broker, base ni cobertura |
| `/health/ready` 503 | Verificar migración, conectividad y credenciales de audit-db; conservar colas y pendientes |
| Outbox pendiente/antigua creciente | Verificar publicador, reservas/reintentos y broker; recuperar dependencia y observar drenaje, sin resetear marcas masivamente |
| Publicación confirmada, historial retrasado | Comprobar consumidor, SQL, colas principal/retry/failed y entregas sin ack; confirm no equivale a consumo |
| Retry | Esperas reales 1/5/30 s; cabeceras conservan el intento/fecha; reiniciar no reinicia necesariamente el presupuesto |
| Failed | Contrato/conflicto o agotamiento; localizar `failure-id` seguro, reparar causa y usar inspección/reenvío individual |
| Consultas 401/403 | Revisar sesión/actividad/rol vigente; no dar permisos de auditoría al cliente sin verificarlos en backend |
| Consultas 503 | Revisar banderas, token interno, origen, red y SQL; no devolver historial vacío para ocultar el fallo |
| Gauge omitido o muestreo fallido | Fuente no disponible; no interpretarlo como cero real |

Los logs correlacionan `eventId` y `correlationId`, sin motivo, cambios ni tokens. Los contadores se reinician por proceso y no representan eventos únicos. Las colas ready excluyen mensajes entregados sin ack; consultar también `messages_unacknowledged` al diagnosticar. Desde raíz, con permisos administrativos del broker:

```bash
docker compose --profile audit exec -T rabbitmq rabbitmqctl list_queues -p audit name messages_ready messages_unacknowledged consumers
```

Para un fallido, sustituir `HUELLA` por sus 64 caracteres del log, sin incluir cuerpos sensibles. La primera llamada inspecciona; ejecutar la segunda únicamente tras reparar y revisar la inspección:

```bash
docker compose --profile audit exec -T audit-service node dist/cli/replay-failed.js --failure-id HUELLA
docker compose --profile audit exec -T audit-service node dist/cli/replay-failed.js --failure-id HUELLA --confirmar HUELLA
```

La inspección necesita permisos AMQP del proceso. Consultar los [límites y el cierre del reenvío individual](#reenvío-individual-de-fallidos).

Tras recuperar dependencias, verificar que las operaciones confirmadas se consultan con contenido exacto, que el pendiente se reduce y que una reentrega conserva la primera recepción y no incrementa indicadores. Los huecos por versión son una señal de diagnóstico, no una prueba automática de pérdida o completitud.

## Copias coordinadas

Una copia consistente de cada base por separado no garantiza coherencia entre ambas y el broker. Para un punto coordinado: detener la aceptación de escrituras auditables; detener productores/publicadores adicionales; cerrar backend y consumidores ordenadamente y esperar los procesos en vuelo. Registrar revisión, versiones, nodename del broker, recuentos, pendientes y estado de colas, incluidas entregas sin ack. Si se permite continuar escribiendo, documentar explícitamente el protocolo de conciliación y sus límites; no presentar dos dumps tomados en momentos distintos como un punto global.

Con aplicaciones detenidas y bases disponibles, generar copias custom **dentro de los contenedores**; usar `compose cp` para sacarlas. No pasar un archivo binario por la redirección de texto de PowerShell. Sustituir `RUTA_COPIAS` por una carpeta absoluta existente, protegida y fuera del repositorio:

```bash
docker compose stop backend
docker compose --profile audit stop audit-service
docker compose exec -T database sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/urbanpulse-principal.dump'
docker compose --profile audit exec -T audit-db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/urbanpulse-auditoria.dump'
docker compose cp database:/tmp/urbanpulse-principal.dump RUTA_COPIAS/principal.dump
docker compose --profile audit cp audit-db:/tmp/urbanpulse-auditoria.dump RUTA_COPIAS/auditoria.dump
```

Comprobar el éxito de cada comando, integridad/hash y legibilidad de los archivos antes de reanudar. Proteger/cifrar las copias: la base principal incluye hashes de usuarios y outbox; audit-db incluye motivos y cambios. `pg_dump` no copia roles globales del clúster: custodiar por separado su definición/ACL, configuración y secretos. Las fotos reales requieren su propio respaldo S3, fuera del alcance de este ensayo. Tras verificar y custodiar las copias, retirar solo sus archivos temporales de contenedor; no borrar datos o volúmenes.

RabbitMQ requiere **definiciones y mensajes**. Exportar definiciones desde el nodo en marcha conserva usuarios, vhosts, permisos y topología, pero **no mensajes**. Para una copia física de este nodo local, con productores/consumidores ya detenidos, parar RabbitMQ y copiar el directorio completo del volumen `rabbitmq_data` mediante un procedimiento de snapshot/archivo consistente del almacenamiento. Identificar el nombre real del volumen con `docker inspect` del contenedor: Compose puede prefijarlo con el proyecto. No copiar un volumen activo ni usar un export de definiciones como respaldo de mensajes.

Conservar versión/digest, nodename exacto (`rabbit@urbanpulse-rabbitmq` en la configuración local habitual; comprobar el real), cookie Erlang y propietarios/permisos. Una restauración física requiere el mismo nodename y un procedimiento compatible con esa versión y tipo de cola; no asumir que basta cambiar hostname después de arrancar. La copia contiene secretos y debe protegerse. La [documentación oficial de RabbitMQ](https://www.rabbitmq.com/docs/backup) distingue datos del nodo y condiciones de restauración. **La copia física del broker no se ensaya en #283.**

## Restaurar en recursos nuevos

1. Mantener el origen y sus volúmenes intactos. Preparar un proyecto, volúmenes y puertos nuevos, con versión compatible de PostgreSQL/PostGIS y los binarios de extensiones disponibles. Crear las bases de restauración desde `template0`, en lugar de reutilizar la base que inicializa la imagen PostGIS: esta puede incluir esquemas como tiger que entrarían en conflicto con el dump completo. Por ejemplo, dentro del contenedor nuevo: `createdb --username USUARIO_DESTINO --maintenance-db=postgres --template=template0 BASE_NUEVA`. Comprobar destino y que no contiene tablas de negocio/auditoría; no restaurar encima del entorno habitual. Preparar roles propietarios y permisos adecuados para el entorno real.
2. Con aplicaciones/publicador/consumidor detenidos, copiar los dumps a los nuevos contenedores e invocar `pg_restore` contra las bases nuevas. Ejemplo genérico dentro del contenedor de destino:

   ```bash
   pg_restore --username USUARIO_DESTINO --dbname BASE_NUEVA --no-owner --no-privileges --exit-on-error --single-transaction /tmp/copia.dump
   ```

   Estos flags hacen propietaria a la cuenta restauradora y omiten ACL: son los usados en el ensayo, **no una configuración de permisos de producción**. Restaurar esquema y datos completos, incluyendo restricciones, índices, triggers y `_prisma_migrations`; no solo filas. Evitar `--create`, que puede seleccionar el nombre del archivo en vez del destino, y `--clean` sobre bases existentes. Volver a ejecutar migrate deploy sobre el destino debe indicar sin pendientes; un fallo no se soluciona desactivando restricciones. Ejecutar `ANALYZE` tras una restauración real antes de evaluar rendimiento.
3. Comprobar negocio, versiones/outbox y filas de audit-db contra el punto copiado: UUID y cuerpos originales, primera fecha `receivedAt`, claves únicas, checks y bloqueo de UPDATE/DELETE/TRUNCATE. Iniciar consultas con JWT real, probar cursor/detalle/indicadores y permisos. Los cursores anteriores no se garantizan si rota su clave; comenzar desde primera página.
4. Recuperar el broker mediante el procedimiento compatible elegido o usar uno nuevo si el punto coordinado demuestra que no había mensajes pendientes en él. Habilitar consumidor y publicador y verificar recuperación de outbox pendiente y duplicados. Si se restaura con reservas vigentes, esperar su vencimiento; no anular tokens de publicación en uso.
5. Si un evento figura publicado pero falta tanto en el broker recuperado como en audit-db, **no se republica automáticamente desde outbox**. La CLI de failed tampoco lo encuentra si se perdió esa cola. Requiere conciliación y una herramienta/procedimiento explícitamente revisado que publique el cuerpo e UUID originales conservados; no editar fechas ni reconstruir contenido. El helper de reentrega del ensayo es exclusivamente de prueba y no es una CLI operativa general.
6. Registrar qué componentes se restauraron realmente, archivos/hashes, límites y comprobaciones. Reanudar escrituras solo tras revisar el punto de cobertura y posibles pérdidas. No borrar publicados ni acordar retención a partir de un ensayo local.

## Desactivación y reversión conservando datos

| Cambio | Proceso a recrear | Efecto |
| --- | --- | --- |
| `AUDIT_QUERY_ENABLED=false` | Backend y/o auditoría, según el extremo que se apague | Consultas autorizadas responden 503; captura/publicación/consumo se controlan por separado |
| `AUDIT_CONSUMER_ENABLED=false` | Solo audit-service | Conserva historial y mensajes; el broker puede acumular y debe vigilarse su capacidad |
| `AUDIT_PUBLISHER_ENABLED=false` | Solo backend | Mantiene productor transaccional; acumula en outbox, con necesidad de capacidad SQL |
| Detener audit-service | `docker compose --profile audit stop audit-service` | Consultas no disponibles y consumo detenido; conserva bases/colas |
| Volver a backend sin productor | Detener escrituras y backend antes de desplegar | Interrumpe cobertura si se aceptan cambios sin outbox; debe registrarse explícitamente |

Los flags se leen al iniciar. Mantener migraciones aditivas, outbox, versiones e historiales al revertir imágenes compatibles. Para reactivar, restaurar configuración, recrear solo procesos, comprobar drenaje/consultas y registrar la interrupción. No usar eliminación de volúmenes, bases, purga o reinicialización del historial como mecanismo de desactivación.

## Ensayo aislado y evidencia

Desde `backend/`, con dependencias de ambos servicios y Docker disponible:

```bash
npm run verify:auditoria-operacion
```

El comando crea dos proyectos aislados con bases/volúmenes/puertos nuevos, sin parámetros para apuntar a bases o archivos externos. En origen confirma dos eventos, desactiva el publicador, confirma un tercer cambio pendiente y detiene aplicaciones. Copia ambas bases con pg_dump custom. En el destino crea bases nuevas desde template0, separadas de las que inicializan las imágenes; restaura ambas, reaplica migraciones sin pendientes, compara negocio/outbox/esquema/filas y prueba restricciones, consultas, recuperación del pendiente y duplicado. Desactiva los tres extremos y los reactiva conservando datos. Usa los mismos límites externos que #281 (S3/geocodificación sustituidos y Observe fuera del ensayo).

El broker de destino es nuevo: en el punto copiado las tres colas de origen están vacías y queda un pendiente en SQL. Se comprueba su recuperación real con el publicador/consumidor, sin atribuir una restauración física de mensajes del broker. Tampoco restaura S3 ni roles/ACL de producción, ni acredita RPO/RTO, cloud o una activación global. Los dumps desechables contienen exclusivamente datos del ensayo y se retiran con el temporal propio; las evidencias JSON/Markdown no incluyen cuerpos ni secretos.

La comparación de datos sigue siendo exacta. Para el CHECK de actor se reconocen exclusivamente las dos formas equivalentes observadas de convertir su array cerrado de siete roles de varchar a text; no se eliminan casts generales ni se ignoran otras condiciones o restricciones. Cambiar roles, tipos o condiciones mantiene la discrepancia. Una matriz SQL de 16 casos comprueba aceptación/rechazo de actores en origen y destino, revirtiendo cada inserción de prueba; valida el CHECK básico, sin sustituir permisos HTTP ni validación del consumidor. PostgreSQL reconstruye el DDL con pg_get_constraintdef, no conserva necesariamente su texto original. Las demás definiciones, índices y triggers se comparan sin esa transformación.

El cierre comprueba aplicaciones, pools y transporte, temporales propios y ausencia de contenedores/red de **ambos** proyectos; conserva sus seis volúmenes. Cancelación global por señal y copia física de RabbitMQ siguen sin ensayo. Un fallo de restauración o limpieza impide imprimir éxito.

### Resultado verificado: 2026-12-30

Cuarto recorrido completo ejecutado por Artina: origen `urbanpulse-integrada-5c5fb24257da`, destino nuevo `urbanpulse-integrada-c9d4939f6542`. [Resumen original](resultados-operacion/urbanpulse-integrada-5c5fb24257da/resumen.md) y [JSON con resultados/hashes](resultados-operacion/urbanpulse-integrada-5c5fb24257da/resultado.json). Dictamen **COMPLETADO**, confirmado por salida completa, revisión del JSON y hashes de las fuentes ejecutadas.

Ambas bases restauradas desde copias custom (principal 71.592 bytes y auditoría 9.211 bytes), migraciones sin pendientes, negocio/ubicación/outbox y dos eventos previos conservados con identidad, versión y primera recepción. Comparación de esquema correcta con la conversión acotada del array de roles, 16 casos SQL de actores correctos en cada base de auditoría, unicidad/checks/solo adición activos y consultas con login real correctas.

El tercer evento pendiente de la copia se publica y consume automáticamente al activar procesos: tres originales íntegros, reentrega sin cambiar fila/receivedAt ni indicadores, desactivación/reactivación conservando datos y ambos cierres comprobados. Se retiran contenedores/red, pools/transporte y temporales propios; seis volúmenes conservados. No restaura físicamente mensajes del broker: las colas de origen estaban vacías y el pendiente estaba en SQL.

Los tres recorridos anteriores conservan sus informes INCOMPLETO: conflicto del esquema tiger y comparación del DDL antes de identificar su conversión equivalente. El [plan](../spec/features/26-12-19-validacion-operacion-auditoria/plan.md) registra los puntos de fallo y correcciones limitadas al ensayo. No se repite carga ni se atribuye éxito a esos intentos.

APIs consultadas: [PostgreSQL 16 pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html), [reconstrucción del catálogo](https://www.postgresql.org/docs/16/functions-info.html), [subtransacciones PL/pgSQL](https://www.postgresql.org/docs/16/plpgsql-control-structures.html) y [RabbitMQ backup](https://www.rabbitmq.com/docs/backup).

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
npm run audit:replay -- --failure-id HUELLA
npm run audit:replay -- --failure-id HUELLA --confirmar HUELLA
```

La primera invocación inspecciona; no publica ni confirma entregas. La segunda reenvía una sola entrega coincidente tras reparar la causa, conserva cuerpo/identidad y abre un nuevo ciclo de procesamiento con hasta tres reintentos. Si vuelve a fallar, permanece en failed con reenvíos=1 y la herramienta rechaza un segundo ciclo de esa cadena. Un conflicto seguirá siendo conflicto; no se puede reparar editando el historial ni el cuerpo desde la CLI.

Examina como máximo 100 entregas, mantiene las ajenas sin ack y las devuelve al cerrar. `NO_ENCONTRADO_EN_LOTE` (salida 2) no significa que el fallo no exista: puede estar después del lote o en uso. No hay opción all ni purga ni consumidor automático de failed. Puede cambiar el orden de esa cola. En error de argumentos, presupuesto o transporte sale con código 1; si la confirmación fue incierta no se presume ausencia de publicación y se admiten duplicados. Copias de un mismo fallo pueden ser seleccionadas por invocaciones concurrentes: no hay exclusión global, pero el historial permanece protegido. La herramienta necesita permisos AMQP sobre estas colas/exchange; no usa JWT ni permisos de dashboard.

Al terminar espera el cierre ordenado de los canales (máximo 5 segundos), para que el broker procese el ack del seleccionado o recupere los no confirmados antes de cortar el socket. Si ese cierre falla o vence, puede haber reentrega: el éxito de publicación no equivale a garantía de una única retirada del origen.

Para desactivar, poner `AUDIT_CONSUMER_ENABLED=false` y reiniciar/recrear solo audit-service; no borrar colas ni volúmenes. El productor puede continuar acumulando mensajes. Evidencias y límites en el [plan de #262](../spec/features/26-12-13-consumidor-auditoria/plan.md).
