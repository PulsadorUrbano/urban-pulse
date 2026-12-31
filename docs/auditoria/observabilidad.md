# Observabilidad del flujo de auditoría

- Responsable: Artina (`artina09`), con asistencia de Codex, modelo GPT-6 (variante exacta no expuesta).
- Revisión: 2026-12-31; implementación #280. Evidencias y pendientes en el [plan](../spec/features/26-12-19-validacion-operacion-auditoria/plan.md).

## Activación y acceso

Backend y audit-service registran resultados seguros de publicación, consumo y consultas. Las métricas se activan independientemente con `AUDIT_METRICS_ENABLED=true` y `AUDIT_METRICS_TOKEN`: 32 bytes aleatorios en base64url, distintos de JWT_SECRET, AUDIT_INTERNAL_TOKEN, AUDIT_CURSOR_SECRET y NOTIFICATIONS_INTERNAL_TOKEN. Generar con `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"`; guardar fuera de Git. No reutilizar los tokens de consultas ni de notificaciones. En Compose ambas aplicaciones reciben las variables; recrearlas para aplicarlas. Los ejemplos permanecen desactivados y no cambian el entorno habitual.

`GET /internal/metrics` exige exactamente una cabecera `Authorization: Bearer` con ese token. Sin credencial válida o con cabecera repetida responde 401 sin métricas; JWT de usuario no concede acceso. Desactivado, no se registra la ruta y no se abren conexiones de muestreo. Responde texto Prometheus 0.0.4 con `Cache-Control: no-store`; si no puede serializarlo, 503 sin detalles. [Ficha backend](../../backend/docs/spec/endpoint/get-internal-metrics/README.md).

El endpoint es de operación: no incorporarlo a la interfaz ni consultas de usuarios. El proxy Nginx de la web rechaza con 404 el espacio /api/internal y sus subrutas, sin distinguir mayúsculas, antes de reenviar el resto de /api/ al backend; cubre métricas y consultas internas de notificaciones. Esta barrera del proxy no sustituye la autenticación interna ni limita por sí sola el puerto directo del backend. Restringir su acceso a la red/colector de operación; el puerto existente del backend puede estar publicado más ampliamente. HTTP solo en el entorno local controlado; usar TLS para el colector fuera de él. El SDK Observe del backend excluye `/audit` y `/internal/metrics` para evitar capturar filtros, cursores y credenciales de métricas.

## Métricas y límites

Cada aplicación tiene un registro propio, sin el registro global, métricas por defecto ni envío de datos a un proveedor externo. Backend recoge SQL de outbox mediante un cliente independiente: máximo una conexión, timeouts de conexión/consulta/statement de un segundo. Audit-service inspecciona las tres colas con conexión AMQP exclusiva de muestreo, limitada a dos segundos y cerrada al finalizar. Usa AUDIT_RABBITMQ_URL aunque el consumidor esté apagado; sin URL, informa fallo de la fuente y no intenta usar credenciales predeterminadas. Solo ejecuta checkQueue: no declara topología, consume, confirma ni purga mensajes. Las colas deben existir.

Primera recogida en segundo plano al arrancar; las siguientes esperan diez segundos desde que termina la anterior. No hay solapamiento ni conexión por petición de scrape. Mientras se muestrea se expone el último resultado y su fecha. Tras fallo, se retiran los gauges de esa fuente y se informa success=0; se conserva la fecha de su última muestra correcta. Al cerrar se cancelan temporizadores, apertura AMQP y sus sockets, y se cierra el pool SQL. Un fallo de telemetría no altera los cambios de negocio ni sus confirmaciones.

| Nombre | Tipo / etiquetas | Interpretación |
| --- | --- | --- |
| `urbanpulse_audit_outbox_pending` | Gauge; fuente=sql | Todas las filas sin fechaPublicacion, incluidas reservadas o aplazadas |
| `urbanpulse_audit_outbox_oldest_pending_seconds` | Gauge; fuente=sql | Edad de la más antigua con reloj SQL; cero si la consulta correcta no encuentra pendientes |
| `urbanpulse_audit_publish_total` | Counter; resultado=confirmado/fallo/marcado_incierto | Resultado de intentos del publicador; confirmado exige confirmación y marcado SQL propio. No cuenta eventos únicos |
| `urbanpulse_audit_consume_total` | Counter; resultado=insertado/duplicado/retry/failed | Persistencia conciliada o traslado confirmado; no cuenta eventos únicos ni tamaño de cola |
| `urbanpulse_audit_queue_ready` | Gauge; cola=events/retry/failed | Solo mensajes listos. Excluye los entregados sin ack; un retry que está esperando puede no aparecer |
| `urbanpulse_audit_query_total` | Counter; ruta=listado/detalle/estadisticas, estado HTTP o abortada | Respuestas GET terminadas, incluidos errores de validación/guards; no identifica usuarios |
| `urbanpulse_audit_query_duration_seconds` | Histogram; mismas etiquetas | Tiempo hasta finish/close de respuesta, con reloj monotónico; buckets 0,01/0,05/0,1/0,25/0,5/1/2/5 s |
| `urbanpulse_audit_collection_success` | Gauge; fuente=sql/amqp | 1 si la última recogida fue correcta; 0 si no hubo éxito o falló |
| `urbanpulse_audit_collection_timestamp_seconds` | Gauge; fuente=sql/amqp | Fecha Unix de última muestra correcta; 0 si no hubo ninguna |

Los contadores se reinician con el proceso y se agregan con rate/increase por instancia. Los gauges SQL/colas describen recursos compartidos: no sumarlos entre réplicas; seleccionar una muestra válida/fresca o un único recolector. Comprobar success y frescura antes de interpretar gauges; ni ausencia de serie ni up=1 equivalen a cero pendientes. El muestreo tampoco prueba cobertura completa ni disponibilidad del evento en la consulta.

Los registros privados contienen las familias definidas, pero solo emiten muestras etiquetadas para etapas observadas/fuentes iniciadas. Un scrape del servicio no debe interpretarse como contador global del backend. Los dos niveles de consulta (backend y audit-service) son saltos distintos: no sumarlos como si fueran peticiones de usuario adicionales.

## Logs y correlación

Los registros de resultado son JSON con etapa y resultado, más eventId/correlationId válidos cuando corresponda. Se emiten al publicar/marcar o después de persistir/conciliar/confirmar un traslado, nunca desde una transacción de negocio sin confirmar. Un resultado de persistencia no implica que el broker haya procesado ya el ack.

Las consultas usan correlación HTTP generada por backend; el servicio interno conserva la correlación validada por su guard. En errores previos a la autenticación interna puede generar otra. Esa correlación identifica la consulta, no la operación histórica. Los inválidos no extraen IDs de cuerpos no validados; el log de fallidos existente conserva código y failure-id para inspección.

No se copian motivos, cuerpos, actorId, filtros, cursores, cabeceras, credenciales o errores crudos. Los UUID no son etiquetas de métricas. Los logs deben conservarse con acceso de operación restringido.

## Integración con el entorno común

No hay un Prometheus/Grafana común configurado en la base revisada. [prometheus.example.yml](prometheus.example.yml) define los dos jobs para un colector conectado a la red Compose. Montar su archivo de credencial fuera de Git, adaptar direcciones/TLS y coordinar su incorporación con el responsable del entorno común. No se ha contactado a terceros ni desplegado ese entorno; su conexión y aceptación siguen pendientes. No se necesita introducir Grafana o un nuevo stack permanente para completar la exportación.

Implementación con prom-client 15.1.3, fijado en ambos lockfiles e instalado por Artina. Su aviso de deprecación indica el sucesor @prometheus-io/client; se registra ese estado y se conserva la API de la versión fijada para esta entrega. Las actualizaciones requieren revisar compatibilidad y ejecutar los checks afectados. Documentación consultada: [API v15.1.3](https://github.com/prometheus/client_js/tree/v15.1.3), [middleware Nest](https://docs.nestjs.com/middleware), [AMQP checkQueue](https://amqp-node.github.io/amqplib/channel_api.html#channel_checkQueue) y [scrape autenticado](https://prometheus.io/docs/prometheus/latest/configuration/configuration/).

## Verificación aislada

Desde `backend/`, ejecutar `npm run verify:observabilidad`. Compila ambos componentes y crea un proyecto/base con nombres únicos, PostgreSQL 16, RabbitMQ 4 y Prometheus v3.5.0. Requiere dependencias de ambos servicios, Docker accesible y descarga de las imágenes si faltan. Los puertos se asignan dinámicamente. No lee `.env` personales para conexiones ni modifica servicios habituales.

Comprueba ruta desactivada, credenciales incorrectas/duplicadas, formato/privacidad, gauges SQL y colas reales, counters y middleware HTTP con respuestas controladas, scrape autenticado de ambos registros y fallos reales de las fuentes mediante pause/unpause. Mantiene puertos y aplicaciones, por lo que la recuperación no depende de recrear clientes. Prometheus local debe poder acceder al anfitrión por host.docker.internal; un bloqueo de red/firewall queda como fallo del recorrido, no como scrape correcto.

El SQL usa una fixture mínima de las columnas muestreadas y las rutas de consulta son controladas. No acredita migraciones, permisos de negocio, pipeline completo, carga ni colector compartido. Esas comprobaciones corresponden a los otros verificadores/#281–#282. La regresión del consumidor o publicador usa sus verificadores específicos cuando se cambie su comportamiento.

El cierre cancela aplicaciones y pools, retira contenedores/red y comprueba su ausencia; conserva los volúmenes del proyecto identificado. Elimina solo su directorio temporal tras comprobar ruta, incluido el token efímero. Si la limpieza falla, finaliza con error y muestra el proyecto que debe revisarse; no declara éxito por haber llegado a finally. Las evidencias nuevas y pendientes se registran en el plan, diferenciadas de pruebas históricas.
