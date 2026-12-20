# Pruebas integradas de auditoría (#281)

- Responsable: Artina (`artina09`), con asistencia de Codex, modelo GPT-6 (variante exacta no expuesta).
- Preparación: 2026-12-20. Resultados y pendientes en el [plan](../spec/features/26-12-19-validacion-operacion-auditoria/plan.md).
- Contratos: [eventos y consultas](contratos.md); alcance aprobado en el [spec](../spec/features/26-12-19-validacion-operacion-auditoria/spec.md).

## Ejecución

Desde `backend/`, con las dependencias de backend/audit-service instaladas y Docker Desktop accesible:

```bash
npm run verify:auditoria
```

El comando compila el backend y el servicio de auditoría, aplica sus migraciones reales y comprueba su reaplicación en bases nuevas. Requiere las imágenes PostGIS 16, PostgreSQL 16 y RabbitMQ 4 del Compose de prueba. No instala dependencias, usa AWS ni inicia el Compose habitual. La integración usa sus propias URL, credenciales y secretos; no utiliza credenciales del `.env` personal para conectarse. El build normal conserva su configuración habitual, sin conectar bases.

Incluye esperas reales de reintento de 1, 5 y 30 segundos y recuperaciones con espera creciente; tarda varios minutos. La salida completa, incluido el cierre, es necesaria para acreditar el recorrido. Un timeout, un fallo de contrato o una limpieza incompleta terminan con código distinto de cero; los casos posteriores al punto de fallo permanecen pendientes.

## Recorrido y aserciones

| Caso | Comprobación |
| --- | --- |
| Alta, estado, prioridad manual, asignación y fotos | HTTP con JWT real, operación y outbox atómicas; mismo evento en RabbitMQ, audit-db y detalle autorizado |
| Prioridad automática | Método interno real, actor backend.priority y versión compartida con las demás operaciones |
| Autoría y cambios | UUID de incidencia/evento, versión, UTC, correlación, actor/rol y before/after exactos; un evento incluye el efecto de estado de asignar |
| Fotos | Multipart real y transacción SQL real, UUID de foto en evento; repetir Idempotency-Key no crea versión/foto/evento |
| Lecturas | Varias páginas por cursor sin repetidos con datos estabilizados, filtros e indicadores del conjunto completo |
| Permisos | Ocho roles, ausencia de JWT, pérdida de rol con token anterior, inactividad y autenticación real con DEV_MODE; actor histórico conservado |
| Rechazo y rollback | No crean eventos; un trigger de prueba que rechaza outbox revierte alta, estado, ubicación/historial/fotos y versión; limpieza provisional del doble S3 |
| Broker sin responder | La escritura sigue confirmándose en PostgreSQL con pendiente observable; recuperación automática y consulta final del original |
| Consumidor desactivado | HTTP de consulta conserva datos anteriores y el broker conserva el evento no recibido; recuperación al recrear el servicio con consumo activo |
| Servicio detenido | Backend devuelve 503 en las tres consultas, conserva escrituras/eventos y recupera al iniciar de nuevo auditoría |
| Audit-db sin responder | Consultas 503, política real de reintentos, agotamiento y conservación en failed; inspección/reenvío con la CLI tras recuperar SQL |
| Reentrega | Mismo UUID/cuerpo, una fila y receivedAt intacto; estadísticas sin incremento y duplicado observado en métricas |
| Logs/métricas | Correlación entre publicación y consumo; sin motivos, descripciones ni tokens en registros; inspección final de colas sin descartar entregas |

Pause/unpause de RabbitMQ y audit-db conserva direcciones y permite probar recuperación de las mismas instancias, sin reajustar sus conexiones en el verificador. Representa indisponibilidad por proceso pausado y timeout, no pérdida del disco ni de la infraestructura. El consumidor desactivado y el servicio detenido se prueban separadamente; sus recreaciones se declaran expresamente y usan el mismo puerto de consulta.

Tras un timeout SQL no se presume ausencia de commit. Al recuperar audit-db puede haber una inserción tardía; el reenvío debe conciliarla sin modificar su primera recepción. Las copias de transporte conocidas se admiten: se exige unicidad del historial y correspondencia con los originales, no entrega exactamente una vez ni ausencia universal de mensajes repetidos.

## Aislamiento y recursos

El helper `backend/scripts/auditoria/entorno-integrado.mjs` solo construye destinos propios, a partir de puertos dinámicos del proyecto único `urbanpulse-integrada-...`. El Compose está en `backend/test/auditoria/integrada/compose.yml`. Ambas bases usan nombres nuevos por ejecución y credenciales separadas; la conexión TCP desde el host se comprueba antes de migrar. No acepta una URL externa o una base habitual como parámetro.

El broker y su healthcheck usan el usuario rabbitmq; la sonda espera una cookie existente y legible antes de invocar herramientas Erlang. La CLI de fallidos se ejecuta en un proceso separado con su URL AMQP propia y un archivo dotenv vacío (DOTENV_PATH y DOTENV_CONFIG_PATH fijados), para no cargar el entorno personal. Los fallos inducidos y las sustituciones existen en scripts de prueba, sin rutas ni opciones de bypass en producción.

Al cerrar, también tras error/cancelación, se recuperan primero los contenedores pausados y se cierran aplicaciones HTTP, publicador/consumidor, transporte, pools y procesos hijos. Se retiran contenedores/red del proyecto y se comprueba su ausencia; los tres volúmenes quedan conservados. Se elimina únicamente el temporal propio tras validar su ruta. Si falla la limpieza, se informa el proyecto afectado y no se imprime la confirmación final de verificación completa.

La inspección de colas mantiene entregas sin ack y las devuelve al cerrar; compara cada cuerpo/identidad con su outbox original. No purga ni descarta mensajes para encontrar otro y rechaza lotes que excedan su inspección máxima de 100. Las posibles copias conocidas recuperables al cierre se muestran en la salida.

## Resultado verificado

Recorrido completo ejecutado por Artina el 2026-12-20: `urbanpulse-integrada-e3d79c4a1ff6`, bases `integrada_5e5fc0e52412436488c1515bcc16def6`. Migraciones y reaplicación correctas; 12 eventos originales comprobados en todos los casos anteriores, historial e indicadores sin duplicados. Las colas events/retry/failed terminan con cero entregas. Cierre verificado de aplicaciones, pools y transporte, contenedores/red y temporales propios; tres volúmenes conservados.

Los dos recorridos anteriores fallaron durante el arranque de RabbitMQ, antes de los casos funcionales; el cierre también se comprobó. La cancelación por señal está implementada y revisada, sin ensayo SIGINT/SIGTERM. El [plan](../spec/features/26-12-19-validacion-operacion-auditoria/plan.md) conserva los fallos, la corrección y las comprobaciones independientes.

## Límites

Se usan módulos productivos de autenticación, incidencias, outbox, publicación, consumo, persistencia, consultas y observabilidad; no hay dobles entre estos tramos. El límite S3 se sustituye por almacenamiento en memoria y URL de prueba: no acredita subida, firma o recuperación real en AWS. Geocodificación se sustituye y contexto externo se desactiva; no son dependencias del flujo auditado.

No se ejecuta el AppModule del backend con Observe, la imagen productiva completa, frontend, un colector compartido, carga o despliegue cloud. La integración Prometheus aislada está acreditada por el [verificador de observabilidad](observabilidad.md). Los objetivos de 5 s/500 ms corresponden a #282 y la operación/copias/restauración a #283. La cobertura global permanece desconocida; no se importa historial anterior ni se inventa una fecha de activación.

Documentación de las APIs consultada: [Nest testing/overrideProvider](https://docs.nestjs.com/fundamentals/testing), [AMQP](https://amqp-node.github.io/amqplib/channel_api.html) y [Prisma config](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference).
