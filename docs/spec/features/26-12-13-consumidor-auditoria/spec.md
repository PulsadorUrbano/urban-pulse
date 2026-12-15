# 2026-12-13 — Especificación: consumir y almacenar eventos de auditoría de forma fiable

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA: GPT-6; versión exacta no expuesta en esta sesión.
- Rama: `feature/consumidor-auditoria`, desde `origin/dev` en `e13ded05acb3495244622b547da8ec840b5c0ff0`.
- Última actualización: 2026-12-13.
- Estado: aprobado, implementado y verificado para este alcance el 2026-12-13; evidencias y límites en el plan.
- Plan: [plan.md](plan.md).
- Referencias: [#262](https://github.com/PulsadorUrbano/urban-pulse/issues/262), subissues [#263](https://github.com/PulsadorUrbano/urban-pulse/issues/263), [#264](https://github.com/PulsadorUrbano/urban-pulse/issues/264), [#265](https://github.com/PulsadorUrbano/urban-pulse/issues/265) y [#266](https://github.com/PulsadorUrbano/urban-pulse/issues/266); [contratos](../../../auditoria/contratos.md), [diseño](../../../disenyo/disenyo.md), [ADR 0011](../../../adr/0011-microservicio-auditoria.md) y [publicador](../26-12-09-publicador-outbox-auditoria/spec.md).

## Objetivo y decisiones vigentes

Consumir los mensajes de RabbitMQ en `audit-service`, guardar cada evento válido una sola vez en `audit-db` y conservar mensajes que requieren recuperación. La entrega puede repetirse y desordenarse; no se garantiza exactamente una vez.

El alcance incluye aplicación y herramientas de auditoría, configuración compartida de Compose y ejemplos de entorno, contrato de transporte y guías operativas. Por esa intervención en infraestructura general, spec y plan se guardan juntos en la raíz. No existen instrucciones AGENTS.md ni plantillas propias de audit-service en la base revisada; se adapta la estructura de las plantillas del backend y el estilo del publicador.

- No acceder a la base principal ni reconstruir eventos desde entidades actuales.
- Conservar el contrato v1, UUID, versión, correlación y fecha original; validar antes de persistir.
- Mantener autenticación real y permisos del productor, incluso con DEV_MODE, sin tocar esas escrituras.
- Mantener el historial de solo adición y las restricciones únicas existentes.
- No implementar consultas públicas, permisos del dashboard, indicadores ni frontend. La detección de huecos será una función interna verificable, sin endpoint nuevo ni almacenamiento de eventos ficticios.
- Las constantes de reintento y el procedimiento de reenvío de este documento son propuestas sometidas al mismo visto bueno previo a la implementación.

## Contexto verificado

- Consultadas las issues #262–#266 y GitHub el 2026-12-13. Las PRs #292, #293 y #295 se integraron el 2026-12-10. Las tres ramas de dependencia ya no existen en remoto; sus copias locales conservan las puntas `0b0a785`, `a7a36a9` y `470b979`.
- Tras el fetch ejecutado por Artina, `origin/dev` está en `e13ded05`; los 13 commits indicados en la petición son ancestros de esa base. Los archivos de audit-service, contratos, diseño, ADR 0011 y Compose no difieren respecto a la punta local del publicador. Árbol limpio antes de crear la rama; sin cambios ajenos que trasladar.
- `audit-service` usa NestJS 12, Prisma 7.10.1, TypeScript estricto/ESM y Vitest 4.1.2. Su cliente Prisma utiliza `AUDIT_DATABASE_URL`, conexión diferida y tiempos SQL/conexión acotados; no hay consumidor ni cliente AMQP declarado en su package.json.
- `EventoAuditoria` ya contiene todas las columnas del evento y `receivedAt` con default SQL. Las restricciones únicas cubren eventId y pareja incidencia/versión. La migración existente impide UPDATE, DELETE y TRUNCATE.
- El backend produce los cinco eventos v1, conserva el JSON en outbox y publica con confirmaciones. Sus reservas, reintentos y autenticación no se modifican.
- Compose dispone de RabbitMQ 4, vhost `audit`, cola classic persistente y volumen propio; no es un clúster de alta disponibilidad. ADR 0011 continúa propuesto; esta issue no cambia su estado.

## Contrato HTTP e identidad

No se crean ni modifican endpoints. Se conservan las rutas de salud y su significado: `/health` acredita proceso vivo y `/health/ready` comprueba la base migrada; ninguna acredita cobertura ni conexión del consumidor. El consumo y el reenvío son herramientas internas con credenciales AMQP, sin conexión al navegador.

El actor histórico procede del evento. Se valida formato y combinación acción/rol, sin consultar cuentas, membresías ni permisos actuales en la base principal.

## Validación del evento y del transporte (#263)

La referencia normativa es el contrato v1 enlazado, incluidas todas las claves exactas, variantes y restricciones por acción. No convertir tipos, recortar textos, ordenar arrays recibidos ni completar datos ausentes para aceptar una entrada inválida.

| Entrada | Validación propuesta |
| --- | --- |
| Cuerpo | De 1 a 65536 bytes, UTF-8 estricto; no reemplazar secuencias inválidas. JSON completo con objeto raíz, sin texto sobrante, BOM, comentarios ni claves duplicadas en ningún nivel. |
| Parser | Lector que compruebe sintaxis y claves decodificadas antes de construir el objeto. Detectar también `action` y su equivalente con escapes Unicode. JSON.parse solo, incluso con reviver, no basta. Limitar profundidad a la estructura admitida por v1 y fallar con código seguro ante anidación excesiva. |
| Propiedades | Exactamente schemaVersion, eventId, incidentId, incidentVersion, action, actor, occurredAt, correlationId, reason y changes. Rechazar desconocidas también en actor, reason, changes y cada par before/after. |
| Versiones | schemaVersion exactamente 1; incidentVersion entero seguro entre 1 y 9007199254740991, sin coerción. El parser debe comprobar el valor numérico exacto antes de redondeos IEEE-754 que pudieran convertir una fracción en entero. |
| UUID | Representación minúscula con guiones y variante válida. eventId y correlationId v4, como genera el productor; entidades conservan UUID válidos de versiones 1–8, como admite el productor actual. |
| Fecha | occurredAt exactamente YYYY-MM-DDTHH:mm:ss.SSSZ, real y UTC, comprobando componentes y serialización para no aceptar normalizaciones de fechas imposibles. No comparar con el reloj de recepción. |
| Actor | Forma exacta user/id/role o service/id; servicio únicamente backend.priority para prioridad. Usuario civic en alta/fotos; admin/administrative en prioridad; admin/administrative/department en asignación; admin/administrative/department/team/technician en estado. |
| Motivo | null en alta/fotos; objeto obligatorio en estado/prioridad; opcional nullable en asignación. Texto no vacío ni solo blancos, sin blancos iniciales, máximo 1000 puntos de código y boolean truncated. Si false, sin blancos finales; si true, longitud 1000 y se permite el blanco final que puede generar el corte, pues el productor aplica trim antes de truncar. No transformar el original. |
| Cambios | Claves exactas y pares obligatorios before/after del contrato. Alta con before null, reported/low y asignaciones nuevas null; estado no nulo y distinto; prioridad no nula y permite igualdad; asignación con departamento/equipo nuevos no nulos, técnico nullable y estado opcional solo si cambia a assigned. |
| Imágenes | Arrays de UUID únicos, ordenados lexicográficamente, máximo 8 por array; after contiene todo before y añade al menos un UUID. No tratar arrays como conjuntos al comparar dos eventos. |
| Propiedades AMQP | contentType=application/json, contentEncoding=utf-8, deliveryMode=2, messageId=eventId, correlationId original y type=action. Una discordancia es transporte inválido, sin sustituir el cuerpo por cabeceras. |

Representabilidad: se propone explicitar en contratos, antes de implementar, el rechazo de U+0000 y sustitutos Unicode sin pareja en cadenas, porque PostgreSQL no permite almacenarlos como texto/JSONB. También se restringe la fecha a años 0001–9999, representables sin reinterpretación en el modelo actual. Estas precisiones no están expresas en el contrato anterior: requieren el visto bueno sobre este spec y se documentarán al actualizarlo; nunca se corregirá el cuerpo silenciosamente. Los bytes rechazados se conservan en fallidos. Los textos normales del productor no cambian.

Los mensajes demasiado grandes o inválidos se conservan íntegros como bytes en fallidos, no como JSON reserializado. El límite de aceptación v1 no es un límite para esa conservación; respetar presión de búfer y los límites reales del broker.

## Modelos y objetos Prisma: persistencia y fechas (#263)

Reutilizar [schema.prisma](../../../../audit-service/prisma/schema.prisma) y sus tipos generados. No duplicar el modelo persistente ni importar código generado del backend.

| Grupo de columnas existente | Tratamiento |
| --- | --- |
| eventId, schemaVersion, incidentId, incidentVersion, correlationId | Identidad original; incidentVersion se convierte a BigInt solo tras validar entero seguro. |
| action | Traducir las cinco cadenas de transporte al enum Prisma con mapeo explícito reversible. |
| actorType, actorId, actorRole | Descomponer la variante validada; role SQL null para servicio. |
| occurredAt | Fecha original con precisión de milisegundos. |
| receivedAt | Dejar asignar el default SQL al insertar por primera vez; no tomarlo de RabbitMQ ni modificarlo después. |
| reasonText, reasonTruncated | Descomponer reason; null/false representan reason=null. |
| changes | JSONB validado; sin campos adicionales ni consultas al dominio principal. |

#263 pide fechas de recepción y almacenamiento; el contrato/modelo vigente define únicamente occurredAt y receivedAt. En esta propuesta receivedAt registra la primera inserción en auditoría y cubre esa recepción/almacenamiento. No se añade storedAt ni otra columna ni se pretende medir el instante físico del commit. No se requiere migración de audit_events para este alcance.

Una inserción SQL constituye la transacción de persistencia. Emitir ack manual individual solo cuando termine correctamente. Si el resultado del commit es incierto, no darlo por revertido ni generar otro UUID: una entrega posterior se concilia mediante las restricciones y la comparación. Si el proceso cae después del commit y antes del ack, la entrega posterior reconoce el registro existente y no actualiza receivedAt.

## Duplicados, conflictos y huecos (#264)

Intentar insertar sin depender de un SELECT previo. No usar UPDATE ni upsert que actualice una fila existente. Ante violación única de eventId o incidencia/versión, leer el registro confirmado desde fuera de la transacción fallida y comparar; si la lectura falla, tratar como transitorio. La restricción persistente resuelve la carrera entre consumidores.

Reconstruir el evento v1 desde las columnas almacenadas, excluyendo receivedAt. Compararlo con el entrante validado mediante representación canónica: claves de objetos ordenadas recursivamente, arrays en su orden original y valores JSON de tipos exactos. Espacios de serialización, orden de propiedades y escapes equivalentes de cadenas no afectan; nunca omitir campos de identidad, motivo, actor o changes. No confiar solo en una huella hash para declarar igualdad.

| Resultado | Acción |
| --- | --- |
| Nueva identidad y pareja incidencia/versión libres | Insertar y ack después del commit. |
| Mismo eventId y contenido semánticamente idéntico | Ack tras verificar el registro persistido; cero escrituras en el original. |
| Mismo eventId, contenido diferente | Conservar el entrante en fallidos con código CONFLICTO_EVENTO; original intacto. |
| Otro eventId para incidencia/versión existente | Conservar en fallidos con código CONFLICTO_VERSION; no confundir con duplicado idéntico. |
| Error SQL/red, lectura de conciliación fallida o resultado incierto | Reintento acotado; no clasificar como mensaje inválido. |

Aceptar 3 antes de 1 y 2, sin mirar el último evento para validar before. Una función interna obtiene versiones ordenadas de audit-db y detecta intervalos ausentes desde 1 hasta la máxima observada; incluir el hueco inicial y no expandir rangos enormes en un array de todas las versiones. Puede usar SQL con lag para devolver intervalos. No puede inferir huecos posteriores al máximo recibido ni cobertura completa. La llegada posterior de la versión faltante elimina el hueco calculado, sin modificar filas previas ni bloquear el consumidor.

## Topología aditiva, reintentos y fallidos (#265)

Mantener exchange `urbanpulse.audit`, direct/durable, cola `urbanpulse.audit.events` classic/durable/no exclusiva/sin auto-delete y binding `incident.event`, exactamente con los argumentos existentes. No añadirles TTL, DLX, capacidad con descarte ni alternate exchange.

| Cola nueva | Binding en urbanpulse.audit | Uso |
| --- | --- | --- |
| urbanpulse.audit.retry | incident.retry | Reintentos con fecha mínima persistida en cabeceras. |
| urbanpulse.audit.failed | incident.failed | Conservación de inválidos, conflictos y transitorios agotados; sin consumidor automático. |

Ambas colas son classic, durables, no exclusivas, sin auto-delete, TTL, DLX ni descarte por capacidad. Declararlas y enlazarlas al conectar. Reutilizar amqplib 0.10.9 y @types/amqplib 0.10.8 como dependencias propias de audit-service, con lockfile pnpm; no resolver módulos a través de backend/node_modules.

### Política propuesta

- Un intento inicial y hasta tres reintentos de procesamiento, con esperas mínimas de 1, 5 y 30 segundos, respectivamente. Agotados, conservar en failed con REINTENTOS_AGOTADOS. Inválidos y conflictos van directamente a failed.
- Cada traslado mantiene exactamente el Buffer del cuerpo y messageId, correlationId, type, contentType y contentEncoding originales. Publicar persistente/mandatory, sin envoltorio JSON y sin copiar expiration, CC o BCC que puedan expirar o desviar el mensaje.
- Metadatos operativos reservados en cabeceras x-audit-*: intento (0–3), no-antes (fecha UTC), failure-id (huella SHA-256 reproducible del cuerpo y de las propiedades originales de identidad/formato), código seguro y número de reenvíos (0–1). Registrar failure-id y código seguro al conservar un fallido para que el operador pueda seleccionarlo. No meter motivos, trazas, SQL ni credenciales en cabeceras/logs. La huella identifica el candidato para operación, no sustituye la comparación semántica del historial.
- La cola principal admite ausencia de cabeceras operativas para el primer intento. Las cabeceras presentes deben tener tipos/rangos exactos; metadatos imposibles o fecha de espera excesiva se conservan en failed como METADATOS_INVALIDOS, sin esperar arbitrariamente ni reiniciar el contador. No confiar en redelivered como contador.
- Consumir retry directamente en un canal separado con prefetch=1. Esperar hasta no-antes manteniendo el mensaje sin ack, y procesarlo allí, sin salto automático a la principal. El temporizador no es el almacenamiento: fecha y contador viajan en el mensaje persistente y sobreviven al reinicio. Espera máxima programada de 30 segundos, con tolerancia de reloj documentada de 5 segundos; no se promete precisión entre hosts con relojes desajustados. Esta vía puede retrasar otros reintentos, sin bloquear la cola principal.
- La cantidad de intentos está acotada por cadena de mensajes. Un cierre antes del ack o una confirmación perdida puede repetir un intento o bifurcar una entrega; no se promete un máximo global de ejecuciones frente a caídas continuas. Cada rama conserva el contador; no lo reiniciar automáticamente.

### Traslado confirmado

Para retry, failed y reenvío se aplica el mismo protocolo: publicar en un canal de confirmaciones con como máximo un envío en vuelo, esperar confirmación positiva y ausencia de basic.return, y solo entonces ack individual del original en su canal de consumo. Respetar drain, sin confundir publish=true con éxito. Timeout total de confirmación de 5 segundos; return prevalece sobre ack. Los destinos usan bindings exclusivos para su función dentro de esta topología.

Ante return, nack, cierre, timeout o resultado incierto: no ack ni reject con requeue=false del original. Invalidar/cerrar el canal y reconectar con espera creciente de 1 a 60 segundos, evitando requeue inmediato en bucle. RabbitMQ recuperará las entregas sin confirmar. Un traslado aceptado cuyo ack de origen se pierde puede producir duplicados en destino; se toleran y se verifica su cuerpo.

No se usa dead-lettering como garantía de traslado. La documentación oficial advierte que el dead-lettering predeterminado republica sin publisher confirms y puede perder mensajes si el destino no está disponible. Se elige republicación explícita confirmada conservando el original hasta acreditar destino; no se requiere migrar a quorum ni cambiar la cola existente.

## Reenvío controlado (#265)

Implementar una CLI compilada de audit-service, accesible mediante `npm run audit:reenviar -- ...`. Nunca se ejecuta al arrancar el servicio.

1. Invocación obligatoriamente con `--failure-id <sha256>`; modo predeterminado de inspección, sin publicar ni retirar mensajes. Mostrar únicamente identidad técnica, código y huella; no imprimir cuerpo, motivo o credenciales.
2. Examinar como máximo 100 mensajes mediante basic.get con noAck=false, sin bucle de consumo permanente. Mantener sin ack los no seleccionados y cerrar su canal al terminar para devolverlos; prefetch no limita basic.get, por lo que el límite se aplica expresamente en la CLI. El orden de failed puede cambiar por requeue.
3. Para reenviar, exigir además `--confirmar <mismo-sha256>`. Seleccionar una sola entrega coincidente y verificar nuevamente huella/cuerpo/propiedades. Si no está entre las primeras 100 o está en uso, salir sin cambios; no recorrer indefinidamente ni ampliar el lote automáticamente.
4. Conservar cuerpo e identidad originales, incrementar reenvíos a 1 y reiniciar únicamente el presupuesto de reintentos de ese ciclo explícito. Publicar a incident.event con confirmaciones y mandatory; ack de una sola entrega de failed exclusivamente tras éxito. Sin confirmación, dejarla recuperable en failed. Las entregas no seleccionadas nunca se confirman.
5. Si vuelve a fallar, conservar de nuevo con su contador de reenvíos. Una entrega con reenvíos=1 no admite otro reenvío por esta herramienta. No hay modo all, purge, edición de cuerpo ni consumidor automático de failed. Reparar infraestructura antes de reenviar; los conflictos no se resuelven sobrescribiendo el historial.

La herramienta limita cada invocación a una entrega, no garantiza exclusión por identidad entre copias de un mismo fallo ni exactamente una publicación en caso de confirmación incierta. Dos invocaciones podrían seleccionar copias repetidas; el historial sigue protegido por SQL e igualdad semántica. Las cabeceras son control operativo dentro del broker autorizado, no una prueba criptográfica de origen. El tamaño máximo del lote limita memoria de inspección; los límites de mensaje y recursos del broker siguen aplicándose.

## Configuración y ciclo de vida

| Variable | Regla |
| --- | --- |
| AUDIT_CONSUMER_ENABLED | false por defecto; solo true/false. Activación explícita independiente de DEV_MODE. |
| AUDIT_RABBITMQ_URL | Obligatoria al activar, amqp/amqps con host y sin fragmento, heartbeat 10 segundos; vhost audit en Compose. Reutilizar la variable compartida, no las credenciales de la base principal. |

Documentar en audit-service/.env.example y .env.example raíz; pasar ambas variables a audit-service en docker-compose.yml. Conservar los depends_on existentes, sin añadir dependencias al backend ni activar perfiles automáticamente. El arranque local del proceso no espera a conectar con el broker. Configuración inválida falla de forma explícita sin imprimir su valor; broker no disponible inicia recuperación en segundo plano. Desactivado no abre AMQP.

Dos canales de consumo independientes (principal y retry), prefetch=1 por consumidor, ack manual individual y como máximo dos procesamientos en vuelo por instancia. Canal de publicación de traslados serializado. Apertura/topología acotadas a 5 segundos, conexiones tardías canceladas y errores/cancelaciones del consumidor gestionados. Tras reconexión redeclarar y reinstalar consumidores sin duplicarlos; nunca ack de una entrega vieja sobre un canal nuevo.

Al cerrar, cancelar consumidores, impedir trabajo nuevo y permitir hasta 5 segundos para operaciones en curso; después cerrar canales/conexión y cancelar temporizadores. Un commit tardío solo puede ocasionar reentrega conciliable; no ack si perdió la sesión. No desconectar Prisma antes de dar esa oportunidad de terminar. Los mensajes pendientes permanecen en el broker.

## Criterios de aceptación

1. Aceptar los cinco eventos válidos y rechazar toda variante fuera del contrato, incluidos claves duplicadas, UTF-8 inválido, límites y combinaciones actor/acción, conservando el original fallido.
2. Registrar el evento exclusivamente en audit-db y emitir ack después del commit; caída en el intervalo commit/ack se resuelve sin nueva fila ni cambio de receivedAt.
3. Duplicados semánticamente idénticos, también concurrentes y con propiedades JSON reordenadas, conservan una fila intacta. Contenido distinto o UUID alternativo para la versión existente se conservan como conflictos.
4. Versiones desordenadas se almacenan; los huecos internos/iniciales se detectan como intervalos y desaparecen al llegar el evento faltante, sin inventar historial ni inferir cobertura futura.
5. Transitorios usan tres reintentos con espera persistente y luego failed; inválidos/conflictos no usan ese ciclo. Tras reinicios se conservan cuerpo, identidad y presupuesto de cada cadena.
6. Retry, failed y reenvío requieren confirmación y enrutamiento antes de retirar el original. Fallos/ambigüedades conservan una copia recuperable y admiten duplicados conocidos, sin descartes ni bucles calientes.
7. CLI de inspección/reenvío limitada, explícita y sin cambios de cuerpo; no retira mensajes ajenos y conserva el seleccionado ante traslado fallido. No vuelve a reenviar automáticamente ni permite un segundo ciclo manual de la misma cadena.
8. Arranque desactivado o sin broker, reconexión, prefetch y cierre ordenado funcionan sin afectar al productor ni a las rutas de salud existentes.
9. Verificador aislado demuestra recuperación ante caídas de audit-service, audit-db y RabbitMQ, persistencia tras reinicios y protección de solo adición; registra procedencia y límites de cada prueba.

## Estrategia de verificación y documentación

Unitarias en audit-service/test/ para parser/validación, persistencia, reconstrucción/igualdad, conflictos concurrentes simulados, huecos, tiempos/contadores, confirmaciones, CLI y ciclo de vida. Ejecutar build, test, typecheck, lint y prisma:validate con sus dependencias propias. Validar Compose raíz con/sin perfil audit y Compose de prueba. No se necesitan fichas HTTP nuevas.

#266 añade `npm run verify:consumidor` desde audit-service, con PostgreSQL 16 y RabbitMQ aislados, proyecto/base únicos y volúmenes conservados. Probar concurrencia SQL real, restricciones y trigger existentes; reinicios reales de broker/base/servicio y huecos. Inyectar fallos identificados de commit/ack y confirmación de traslados/reenvío, diferenciando los puntos controlados de los cortes de red reales. Tolerar repeticiones conocidas cotejadas con sus originales; rechazar UUID desconocidos o cuerpos alterados. Si se amplía al productor real, su PostgreSQL debe ser PostGIS y continuar aislado; no hace falta acceder a su base para demostrar el consumidor.

Actualizar README de audit-service, contratos y guías de desarrollo/despliegue con activación, desactivación, recuperación, uso exacto de CLI y límites. No borrar volúmenes ni usar bases habituales. Registrar resultados y limitaciones únicamente en [el plan](plan.md).

## Fuentes técnicas consultadas

- [RabbitMQ: confirmaciones](https://www.rabbitmq.com/docs/confirms): ack de consumo y publisher confirms son independientes; un retorno mandatory puede preceder a una confirmación positiva.
- [RabbitMQ: seguridad del dead-lettering](https://www.rabbitmq.com/docs/dlx#safety): el traslado predeterminado sin confirms no acredita conservación en destino.
- [amqplib: Channel API](https://amqp-node.github.io/amqplib/channel_api.html): callbacks de confirmación, presión de búfer, prefetch, cancelación, get y ack por canal.

Consultadas el 2026-12-13; al implementar se contrastarán con las versiones instaladas y el broker real de prueba. Sus páginas actuales no acreditan funciones específicas disponibles en cualquier imagen RabbitMQ 4; la propuesta usa operaciones AMQP 0-9-1 ya utilizadas en el publicador.
