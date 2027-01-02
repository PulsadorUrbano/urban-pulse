# 2026-12-19 - Especificación: validar el flujo completo de auditoría y preparar su operación

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, variante exacta no expuesta.
- Estado: #280-#283 implementadas y verificadas; [PR #331](https://github.com/PulsadorUrbano/urban-pulse/pull/331) integrada en `dev` el 2027-01-01 mediante squash `f70b183`, incluidas las correcciones de revisión. Validación HTTP de Nginx superada. Limpieza y revisión documental en la PR #349, abierta. Evidencias y límites en el plan.
- Última revisión: 2027-01-02; ADR 0011 aceptado como decisión arquitectónica, sin atribuir aceptación operativa del cliente.
- Rama: `feature/validacion-operacion-auditoria`, desde `origin/dev` en `286ae6ad46e7acc0eaf42485da083643d2f108bd`.
- Issue: [#279](https://github.com/PulsadorUrbano/urban-pulse/issues/279); subissues [#280](https://github.com/PulsadorUrbano/urban-pulse/issues/280), [#281](https://github.com/PulsadorUrbano/urban-pulse/issues/281), [#282](https://github.com/PulsadorUrbano/urban-pulse/issues/282) y [#283](https://github.com/PulsadorUrbano/urban-pulse/issues/283).
- Referencias: [plan](plan.md), [diseño final](../../../disenyo/disenyo.md), [ADR 0011](../../../adr/0011-microservicio-auditoria.md), [contratos](../../../auditoria/contratos.md).

## Objetivo y alcance

Demostrar el recorrido operación confirmada → outbox → RabbitMQ → audit-db → consulta autorizada; observar sus fallos, medir los objetivos locales propuestos y preparar activación, recuperación y copias reproducibles. Una PR hacia `dev`, con una unidad de commit por subissue y confirmación de Artina entre ellas. Los documentos iniciales se incluyen en el commit de #280.

Alcance multicomponente: backend, audit-service, proxy web, infraestructura de prueba y documentación compartida. Por ello, spec y plan se guardan juntos en `docs/spec/features/`, siguiendo las fases anteriores. No se crea una carpeta `work` ni se usa la que ya existe fuera del repositorio.

Se conservan eventos v1, actores, UUID, versiones, motivos y fechas originales, restricciones de solo adición, autenticación real y permisos actuales, incluso con DEV_MODE. No se incorporan acciones nuevas, importación histórica, limpieza de outbox, retención automática, cambios visuales, integración de contexto ni despliegue cloud. No se modifican los contratos de consultas ni se afirma alta disponibilidad o entrega exactamente una vez.

## Base y evidencias existentes

Consulta de GitHub del 2026-12-19: #279 está abierta, asignada a `artina09`, milestone Tercer Sprint; contiene exactamente #280–#283, abiertas y sin comentarios. #279 tampoco tiene comentarios. La dependencia #273 está cerrada; las PRs #292, #293, #295, #296, #297 y #298 están integradas en `dev`. Sus fases son antecedentes, no pruebas nuevas de esta issue.

La referencia local `origin/dev` coincide con la punta dev consultada en GitHub. El árbol estaba limpio en `feature/dashboard-auditoria-web` (`b567130`), ancestro de esa base. El intento de fetch falló por DNS; no se atribuye la coincidencia a un fetch correcto. La nueva rama parte de la referencia comprobada, sin actualizar `dev` local ni modificar las ramas anteriores.

| Antecedente | Evidencia registrada | Límite para #279 |
| --- | --- | --- |
| [Infraestructura](../08-12-26-infraestructura-auditoria/plan.md) | Migraciones, salud, inmutabilidad y persistencia reales ejecutadas por Artina | No demuestra flujo de negocio completo |
| [Outbox](../../../../backend/docs/spec/features/26-12-08-outbox-auditoria/plan.md) | Operaciones, identidad, versiones, concurrencia, rollback e idempotencia sobre PostgreSQL aislado | No incluye broker, consumidor y consultas juntos |
| [Publicador](../26-12-09-publicador-outbox-auditoria/plan.md) | Reservas, dos workers, retorno sin destino, fallos y reentrega; recorrido completo de Artina | No acredita recepción final y consulta del mismo cambio |
| [Consumidor](../26-12-13-consumidor-auditoria/plan.md) | Reentregas, conflictos, huecos, caídas, reintentos, fallidos y reinicio del broker | Usa eventos de prueba; no recorre todas las operaciones HTTP |
| [Consultas](../26-12-13-consultas-auditoria/plan.md) | Permisos, filtros, cursores, indicadores y fallos reales; regresión posterior del consumidor | No incluye el productor completo ni un colector externo; registra un problema previo de tipos backend |
| [Web](../../../../frontend-web/docs/spec/features/26-12-14-dashboard-auditoria-web/plan.md) | 339 pruebas y revisión conectada de UI, sesiones, temas, teclado y móvil 375 px | Los 32 eventos se preparan en persistencia; no prueban outbox/broker ni carga |

El DD-005 original se consultó en el historial Git, `docs/disenyo-auditoria:docs/disenyo/disenyo-auditoria.md`; en la base actual está consolidado en `docs/disenyo/disenyo.md`. Los objetivos 95 % < 5 s y p95 < 500 ms proceden del DD-005 y del ADR, no son resultados demostrados ni una carga acordada con el cliente.

## #280: observabilidad

Registrar publicaciones confirmadas/pendientes, persistencia/duplicados, traslados retry/failed y consultas, mediante logs estructurados con códigos seguros. Usar `eventId` y `correlationId` del evento validado para enlazar publicación y consumo; para consultas, la correlación HTTP existente. No confundir correlación de consulta con correlación histórica. No registrar éxito desde dentro de una transacción que aún pueda revertirse.

No copiar cuerpos, motivos, filtros, cursores, actorId, cabeceras, credenciales ni errores crudos. Un mensaje inválido se identifica por el código seguro y la huella ya existente, sin extraer datos de un cuerpo no validado. UUID y huellas solo en logs pertinentes, nunca como etiquetas de métricas.

Propuesta de exportación: `GET /internal/metrics` en cada proceso, formato Prometheus, activación independiente `AUDIT_METRICS_ENABLED=false` por defecto y Bearer `AUDIT_METRICS_TOKEN` independiente de JWT, consultas, cursores y notificaciones. Al activar, exigir secreto aleatorio base64url de 32 bytes; desactivado, no registrar la ruta ni exigir secreto. Al activar, rechazar que AUDIT_METRICS_TOKEN coincida con JWT_SECRET, AUDIT_INTERNAL_TOKEN, AUDIT_CURSOR_SECRET o NOTIFICATIONS_INTERNAL_TOKEN presentes en el entorno. Los errores no deben revelar el valor recibido. No concede acceso mediante JWT de usuario. Respuestas sin caché; excluir también esta ruta de captura automática HTTP. Documentar la ficha del endpoint backend y las variables en los ejemplos y Compose, sin modificar `.env` reales.

El proxy web debe rechazar con 404 `/api/internal` y todas sus subrutas antes de reenviar el resto de `/api/`, incluidas variantes de mayúsculas. Esto protege métricas y rutas internas de notificaciones, conservando el proxy de la API pública y la SPA. No sustituye el Bearer interno ni limita por sí mismo el puerto directo del backend. La comprobación HTTP real del proxy se registra por separado de las pruebas unitarias.

Reutilizar clientes y ciclo de vida; se propone `prom-client` para registros privados por aplicación, fijando versión compatible y lockfiles durante #280. Evitar el registro global y la duplicación de series al recrear módulos. La instrumentación no debe bloquear ni hacer fallar operaciones de negocio, publicaciones, persistencia o consultas.

| Familia propuesta | Semántica verificable |
| --- | --- |
| `urbanpulse_audit_outbox_pending` | Gauge SQL: filas sin fecha de publicación, también reservadas o aplazadas |
| `urbanpulse_audit_outbox_oldest_pending_seconds` | Antigüedad del pendiente más antiguo con reloj SQL; cero solo tras consulta correcta sin pendientes |
| `urbanpulse_audit_publish_total` | Counter de intentos finalizados por resultado acotado: confirmado, fallo o marcado incierto; no equivale a eventos únicos |
| `urbanpulse_audit_consume_total` | Counter por resultado acotado: insertado, duplicado, retry o failed; no equivale al tamaño de una cola |
| `urbanpulse_audit_queue_ready` | Gauge por cola fija events/retry/failed, mediante inspección AMQP; cuenta listos, excluye entregas sin ack |
| `urbanpulse_audit_query_total`, `urbanpulse_audit_query_duration_seconds` | Counter e histograma de consultas por ruta fija y estado HTTP; incluir errores de autenticación/validación y duraciones hasta fin de respuesta |
| `urbanpulse_audit_collection_success`, `urbanpulse_audit_collection_timestamp_seconds` | Estado y fecha del último muestreo por fuente fija SQL/AMQP; ante fallo omitir su gauge de datos, sin cero ficticio |

Muestreo como máximo cada 10 s, sin solapamientos, con tiempos de espera y cierre acotados. Scrapes no deben abrir conexiones por petición ni multiplicar el muestreo. Etiquetas cerradas de etapa/resultado/ruta/cola; nunca URL concreta ni excepciones arbitrarias. Contadores por proceso se reinician al reiniciar; gauges SQL/AMQP representan estado compartido y no se suman entre réplicas. Documentar alcance temporal y limitaciones.

No hay configuración Prometheus/Grafana versionada en la base revisada; backend tiene Observe, que ya excluye `/audit` para proteger filtros. Preparar catálogo y ejemplo de scrape autenticado para el entorno común y comprobar un scrape local aislado. La conexión al colector compartido y su aceptación por el equipo se registrarán como pendientes si no hay acceso; no contactar a terceros ni declarar desplegado el entorno común.

## #281: verificación del flujo completo

Comando implementado y verificado desde backend: `npm run verify:auditoria`, que compila ambos componentes y ejecuta un entorno con PostGIS, audit-db y RabbitMQ propios. Reutilizar patrones de los verificadores actuales, sin convertir la prueba en una concatenación costosa de los seis comandos anteriores.

- Crear cuentas y relaciones desechables, login/JWT real, altas y cambios de estado, prioridad manual y asignación por HTTP. Prioridad automática por el método interno real, sin inventar una ruta pública.
- Cubrir fotos con la confirmación transaccional real y almacenamiento S3 sustituido solo en el límite externo, siguiendo verify:outbox. Declarar expresamente que no acredita AWS ni subida real. Consultar las fichas de cada escritura antes de preparar los casos.
- Obtener cada evento original de outbox y verificar el mismo evento v1 más receivedAt en el detalle HTTP, actor derivado del servidor, cambios antes/después, UUID y versiones consecutivas. Comprobar indicadores del conjunto, filtros y recorrido con cursor sin duplicados al estabilizar entregas.
- Verificar rechazo sin evento adicional y rollback de negocio/versión/outbox ante fallo SQL inducido. Comprobar escrituras y lecturas con autenticación real, permisos actuales y pérdida de permisos durante sesión.
- Detener por separado broker, consumidor y audit-db; crear operaciones durante las caídas admitidas, observar conservación en el tramo correspondiente y recuperar. Si agota retry, conservar en failed y usar la CLI existente tras reparar. No exigir que todo siga indefinidamente en la cola principal.
- Reentregar un original conocido y comprobar una sola fila, receivedAt intacto y contadores de negocio sin incremento. Revisar outbox, historial y colas al estabilizar; no usar publicación confirmada como prueba de consumo.
- Verificar caída/recuperación del servicio de consulta con 503, métricas/logs seguros y conservación de datos. Diferenciar reinicio automático con dirección estable de recreación explícita de clientes tras un cambio de puerto dinámico.

Usar módulos productivos de negocio, transporte, consumo y consulta, sin dobles entre esos tramos. Aislar S3, geocodificación, contexto y colectores externos; registrar límites sobre AppModule/Observe e imagen productiva según lo realmente ejecutado. Los puntos de fallo controlados viven en scripts/pruebas, nunca como backdoors en producción.

## #282: mediciones locales propuestas

| Parámetro | Escenario inicial sometido a revisión |
| --- | --- |
| Datos iniciales | 10.000 eventos v1 válidos sobre 1.000 incidencias de prueba; registrar recuento real e índices, sin usar seeds habituales |
| Preparación | Carga histórica sintética por persistencia real, fuera de la ventana medida; distinguirla de operaciones completas |
| Producción medida | 5 cambios confirmados/s, 120 s: 600 programados mediante operaciones reales sobre incidencias válidas; registrar tasa lograda y descartados |
| Lecturas | k6 con 5 usuarios concurrentes totales, mezcla reproducible de listado global/filtrado, página con cursor, detalle e indicadores; registrar resultados por ruta |
| Calentamiento | 30 s, excluido del cómputo; después 120 s medidos con producción y lectura concurrentes |
| Recursos | Antes de ejecutar, registrar CPU/RAM del equipo y de Docker, versiones/imágenes, límites efectivos por servicio, memoria/CPU del propio proceso Node del ensayo y revisión del código; mantenerlos constantes. No enumerar los procesos de otras aplicaciones del anfitrión |
| Disponibilidad del evento | Sonda Node con reloj monotónico del mismo host, desde respuesta de escritura confirmada hasta primera consulta HTTP exitosa del evento esperado; intervalo de sondeo 100 ms y límite 30 s |
| Objetivos propuestos | Al menos 95 % de operaciones confirmadas con evento consultable estrictamente antes de 5 s; p95 de cada ruta medida estrictamente menor de 500 ms |

La respuesta HTTP es una cota posterior al commit, no el instante exacto del commit SQL. Registrar este límite de la medición; si hace falta medir desde el commit interno, se requerirá instrumentación específica y no se sustituirá por occurredAt. Registrar también la latencia HTTP de escritura. No calcular retraso restando relojes de servicios distintos ni usar receivedAt como instante físico del commit.

No excluir fallos, timeouts o eventos no observados para mejorar percentiles: registrar denominadores, número de operaciones confirmadas, errores, muestras, pendientes al acabar y latencias de éxito separadas. Un objetivo solo se considera superado si la carga programada se logra y no hay errores ni eventos confirmados ausentes; un recorrido corto de humo no acredita estos objetivos. Evaluar por ruta, sin ocultar una lenta con el agregado.

Preparar lanzador aislado `npm run verify:auditoria-carga` desde backend, sonda Node y escenario k6; usar k6 instalado o su imagen oficial fijada si está disponible. Conservar configuración, resumen Markdown y datos numéricos sin tokens ni contenido de eventos en `docs/auditoria/`, sin archivos de resultados en la raíz. Los logs extensos quedan fuera de Git. Antes de medir se completa el manifiesto real de recursos; si no puede obtenerse, la medición queda incompleta, sin inventar límites.

Los manifiestos e informes no deben contener listados de procesos del equipo ni el campo `procesosHost`. Las tres apariciones de ese campo en los dos informes ya existentes se retiran como corrección de privacidad posterior a la medición, conservando las demás muestras, recursos agregados, fechas, hashes originales, resúmenes y dictámenes. Se registra la retirada en [carga](../../../auditoria/carga.md); no se presenta como una ejecución nueva.

Si no se alcanza un objetivo, registrar el resultado y analizar el tramo responsable; no alterar los umbrales, recortar muestras ni añadir optimizaciones ajenas. Una corrección necesaria tendrá prueba y medición nueva solo del escenario afectado. El resultado es local y no demuestra capacidad cloud o de producción.

## #283: operación, copias y restauración

Crear `docs/auditoria/operacion.md` y actualizar arquitectura, despliegue, README de auditoría/backend y ADR 0011 con el estado implementado y enlaces a las evidencias. Corregir las frases que aún presentan consultas implementadas como futuras; conservar la diferencia entre implementación técnica y aprobación del cliente.

Documentar activación por etapas y comprobaciones de migración, productor, publicador, consumidor y consultas. El productor transaccional actual siempre captura las operaciones auditables: apagar el publicador no detiene la cobertura, solo el envío. El inicio real debe quedar en un registro operativo con fecha, revisión y operaciones cubiertas; no deducirlo del primer evento ni de este ensayo. `coverageStartedAt` permanece null mientras no exista una fuente global confirmada; no inventar una fecha ni ampliar la API en esta issue.

Describir diagnóstico mediante salud y métricas, reintentos 1/5/30, agotamiento, inspección/reenvío por huella y límites de CLI. Detener o recrear procesos sin purgar colas ni borrar volúmenes. Desactivar consultas, consumo y publicación independientemente; si se vuelve a un backend sin outbox, detener operaciones auditables o registrar explícitamente la interrupción de cobertura.

Copias: distinguir dump lógico de audit-db, copia de base principal con outbox/versiones y respaldo del broker con sus mensajes persistentes. Exportar definiciones RabbitMQ no respalda mensajes. Para una copia coordinada, pausar escrituras y procesos, drenar entregas en vuelo, registrar estado y usar procedimientos compatibles con cada motor; nunca copiar un volumen activo como si fuera consistente. No borrar publicados/outbox antes de acordar recuperación y retención.

Ensayar restauración en recursos nuevos: dump/restore SQL con esquema, restricciones y trigger de solo adición; conservar UUID, versiones y receivedAt. Recuperar pendientes por el mecanismo documentado y comprobar consulta y duplicado tras restaurar; si se necesita reproducir mensajes a partir de outbox, hacerlo en herramienta de prueba/documentada de uso explícito sin modificar cuerpos ni reinicializar masivamente el historial habitual. Registrar qué componentes se restauraron realmente y cuáles solo se documentaron. Mantener secretos, permisos y claves de cursor fuera de las evidencias versionadas.

## Aislamiento y limpieza

Cada ejecución crea un proyecto Compose, bases, volúmenes y puertos propios; rechaza destinos habituales y no lee credenciales del `.env` personal. Usar `exec -T`, comprobar SQL TCP desde host antes de DDL y volver a consultar puertos tras reinicios. No arrancar el Compose habitual ni fuentes externas para estas pruebas.

En éxito, fallo o cancelación, cerrar procesos hijos, HTTP, pools, AMQP, temporizadores y conexiones de métricas, retirar contenedores/red del proyecto aislado y verificar su ausencia. Conservar volúmenes de prueba identificados, sin `down -v`, purge ni eliminación de bases habituales. Eliminar únicamente directorios temporales propios tras validar su ruta. Si la limpieza falla, mostrarlo como fallo, sin imprimir éxito por haber ejecutado un finally.

## Criterios de aceptación

| ID | Criterio | Subissue | Evidencia necesaria |
| --- | --- | --- | --- |
| CA1 | Logs correlacionados sin contenido sensible y series de cardinalidad acotada | #280 | Unitarias de privacidad/resultados y captura de ejecución real |
| CA2 | Métricas privadas con token independiente, namespace interno bloqueado en proxy, gauges fiables ante caída y recursos cerrados | #280 | Configuración/auth, separación del secreto de notificaciones, comprobación HTTP del bloqueo en proxy, muestras SQL/AMQP y scrape local; integración común distinguida |
| CA3 | Mismas operaciones y eventos de extremo a extremo, identidad/versiones/valores correctos | #281 | Verificador completo con origen outbox y detalle HTTP; límites externos explícitos |
| CA4 | Fallos no producen pérdidas ni duplicados persistidos; permisos vigentes | #281 | Caídas, rechazo/rollback, reentrega, recuperación y CLI cuando proceda |
| CA5 | Carga definida y resultados trazables frente a 5 s/500 ms | #282 | Manifiesto real sin listados de procesos, datos/resultados por ruta, errores y dictamen cumplido/incumplido |
| CA6 | Activación, copia/restauración y desactivación conservando datos | #283 | Guía aplicable y ensayo de restauración aislado con comprobación posterior |
| CA7 | Documentación refleja implementación y límites reales | #283 | ADR/guías revisados; sin aprobación de cliente supuesta |
| CA8 | Pruebas aisladas, limpieza comprobada y estado honesto | Todas | Recursos identificados, cierre verificado y registro de superadas/fallidas/pendientes |

CA1–CA2 están implementados y verificados para #280: unitarias/HTTP local del asistente y recorrido SQL/AMQP/Prometheus aislado completo de Artina. La integración con el colector común permanece pendiente explícitamente. CA3-CA4 y el aislamiento/cierre de CA8 de #281 están verificados por el recorrido integrado completo de Artina del 2026-12-20 (12 eventos originales), con evidencia en el plan y la guía de pruebas integradas. La cancelación por señal está implementada y revisada, sin ensayo dinámico. CA5 y el aislamiento/cierre de CA8 de #282 quedan verificados por el recorrido completo urbanpulse-integrada-728e8fb935da: 600/600 eventos consultables antes de 5 s y p95 de todas las rutas menor de 500 ms, con recursos y evidencias en la guía de carga. CA6-CA7 y el aislamiento/cierre de CA8 de #283 quedan verificados con el recorrido completo del 2026-12-30: ambas bases restauradas, pendiente recuperado, duplicado, consultas y desactivación/reactivación, con dos cierres y seis volúmenes conservados. Broker físico, permisos SQL productivos y cancelación global por señal no se atribuyen al ensayo; evidencia y límites en la guía operativa. Los objetivos de rendimiento pueden resultar incumplidos: la entrega debe reflejarlo, sin marcar su cumplimiento por haber creado un script.

Actualización de la revisión de PR #331 (2026-12-31): la retirada de datos, la separación de secretos y el bloqueo del proxy están implementados. Las pruebas unitarias y las comprobaciones estáticas están registradas en el plan. La comprobación HTTP real del proxy de CA2 se supera ese mismo día con la plantilla del repositorio en un contenedor Nginx y un backend sustituido; detalle en el plan. No se atribuye a los ensayos históricos.
