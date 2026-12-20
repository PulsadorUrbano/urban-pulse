# 2026-12-19 - Plan: validar auditoría y preparar su operación

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, variante exacta no expuesta.
- Especificación: [spec.md](spec.md).
- Issue/PR prevista: [#279](https://github.com/PulsadorUrbano/urban-pulse/issues/279), hacia `dev`.
- Rama creada: `feature/validacion-operacion-auditoria`, base `286ae6ad46e7acc0eaf42485da083643d2f108bd`.
- Estado: #280 confirmada en 21cc3ab; #281 confirmada en 62c9167; #282 verificada el 2026-12-20, pendiente de commit de Artina. #283 sin iniciar.

## Preparación y base

- [x] Leer AGENTS raíz y backend, CONTRIBUTING, diseños final e histórico DD-005, ADR 0011, contratos y documentos de las seis fases anteriores.
- [x] Confirmar #279 y subissues #280–#283; consultar sus comentarios (ninguno). #273 cerrada y las seis PRs anteriores integradas según GitHub el 2026-12-19.
- [x] Revisar Git: árbol limpio inicialmente en `feature/dashboard-auditoria-web`, ancestro de `origin/dev`. Fetch falló por DNS; referencia local dev remota comprobada contra SHA de GitHub, idéntica.
- [x] Crear rama desde esa base comprobada, sin alterar `dev` local ni arrastrar cambios. Sin upstream hasta el push explícito de Artina.
- [x] Examinar productor, publicador, consumidor/persistencia, consultas, Observe/logger, Compose, manifests y verificadores. Catálogo de endpoints listado y fichas de consultas/alta/prioridad consultadas; leer las restantes fichas de escrituras al preparar #281.
- [x] Detectar que la documentación mantiene frases obsoletas de consultas futuras y que los verificadores separan tramos. La UI usa eventos preparados, no acredita el recorrido completo.
- [x] Comprobar entorno sin arrancar servicios: Node 24.14.0; Docker CLI disponible, motor inaccesible por tubería inexistente; k6 y pnpm no encontrados en PATH.
- [x] Crear ambos documentos juntos bajo docs/spec/features/ por alcance compartido; adaptar las plantillas existentes `plan-template.md` y `spec-template.md`.
- [x] Artina aprueba el plan el 2026-12-19 y autoriza comenzar #280 con el spec asociado.
- [x] Tras aprobación, confirmar versiones instaladas y documentación de las APIs a introducir. Context7 si está disponible; documentación oficial como alternativa. No instalar paquetes para resolver problemas ajenos.
- [x] Ejecutar baseline nuevo de build/lint/test en backend y audit-service; typecheck del servicio y chequeo global backend para distinguir el problema previo documentado de errores nuevos.

## Restricciones de ejecución

No modificar código antes de aprobación. Tras ella, completar una subissue, registrar evidencia, dar comandos de staging/commit explícitos y esperar confirmación de Artina antes de continuar. No ejecutar commits, push, comentarios/publicaciones GitHub, cierres ni merges.

Conservar contratos y comportamiento de negocio; español, sin emojis, TypeScript estricto y ESM. Usar pnpm/lockfiles de ambos componentes; npm run puede ejecutar scripts ya instalados sin instalar con npm. Las integraciones están expresamente solicitadas, exclusivamente con servicios y datos aislados. No tocar `.env` reales ni la carpeta `work` preexistente fuera del repositorio.

## Archivos previstos

Los nombres auxiliares pueden ajustarse a la estructura real sin ampliar el alcance; concretarlos al comenzar cada subissue.

| Ruta | Responsabilidad |
| --- | --- |
| `backend/src/auditoria/`, `backend/src/consultas-auditoria/`, logger HTTP seguro | Hooks de publicación y consultas, sin cambiar eventos ni respuestas |
| `backend/src/observabilidad/`, `audit-service/src/observabilidad/` | Registro privado, métricas protegidas, muestreo y cierre |
| `audit-service/src/consumo/`, `audit-service/src/consultas/`, arranque/módulos | Hooks de consumo y consultas; registrar observabilidad opcional |
| `backend/test/observabilidad/`, `audit-service/test/observabilidad/` y suites afectadas | Comportamiento, privacidad, auth, errores y recursos |
| Ambos `package.json`/`pnpm-lock.yaml`, ejemplos de entorno y Compose | prom-client propuesto, scripts y activación explícita |
| `backend/docs/spec/endpoint/get-internal-metrics/README.md` | Ficha del endpoint interno nuevo del backend |
| `backend/scripts/verificar-auditoria.mjs`, auxiliares y `backend/test/auditoria/integrada/compose.yml` | Recorrido integrado aislado y control de recursos |
| `backend/scripts/verificar-auditoria-carga.mjs`, `backend/perf/auditoria.js` y auxiliares mínimos | Carga reproducible, k6 y sonda de disponibilidad |
| `docs/auditoria/observabilidad.md`, configuración de scrape de ejemplo | Catálogo, etiquetas, límites, integración común y diagnóstico |
| `docs/auditoria/mediciones.md` y datos numéricos de la ejecución | Parámetros efectivos, revisión, resultados y límites |
| `docs/auditoria/operacion.md`, verificador/auxiliares de restauración | Activación, copias, recuperación y desactivación |
| ADR 0011, arquitectura, despliegue, desarrollo y README afectados | Reflejar lo implementado y enlazar evidencias sin duplicar guías |
| Esta carpeta | Spec y seguimiento de resultados/criterios, sin informes de sesión adicionales |

## #280: observabilidad del flujo

**Criterios:** CA1, CA2, CA8. **Commit propuesto:** `feat: observar el flujo de auditoría con logs y métricas (#280)`.

- [x] Confirmar API/versiones y añadir prom-client con pnpm, lockfiles coherentes; si descarga bloqueada, solicitar el comando exacto a Artina cuando sea necesario.
- [x] Definir resultados y etiquetas cerradas; registros privados por aplicación, sin singletons globales ni cardinalidad por entidad.
- [x] Añadir logs seguros de publicación, consumo/traslado y consulta, preservando correlaciones existentes y sin exponer cuerpos o secretos.
- [x] Añadir exportación privada y opcional con token independiente, configuración y ficha de endpoint. Excluir métricas de capturas automáticas HTTP.
- [x] Añadir gauges SQL y AMQP, frescura/éxito y contadores/histogramas según spec. Preservar operaciones de negocio ante fallo de telemetría y evitar ceros ficticios.
- [x] Probar autenticación, desactivación, fallos, registro múltiple, cierre, cardinalidad y privacidad con valores sensibles centinela. Incluir guard/errores en las mediciones de consultas.
- [x] Probar muestreo real y scrape local aislado; preparar ejemplo de integración común. Distinguir colector local probado de colector compartido pendiente.
- [x] Ejecutar checks de los componentes modificados, registrar evidencia, revisar diff y actualizar spec/plan.
- [x] Comando entregado y commit de Artina comprobado: 21cc3ab, del 2026-12-19 a las 13:09 +0100; árbol limpio al iniciar #281.

## #281: recorrido integrado y recuperación

**Criterios:** CA3, CA4, CA8. **Commit propuesto:** `test: verificar el flujo completo y la recuperación de auditoría (#281)`.

- [x] Leer fichas de estado/asignación/fotos y reutilizar las fixtures y patrones de los verificadores previos; no copiar sus suites enteras.
- [x] Preparar proyecto/bases/puertos nuevos, credenciales exclusivas de prueba, SQL TCP antes de migrar y login real. Compilar ambos componentes automáticamente.
- [x] Cubrir las cinco acciones y actor automático real, con diferencias de frontera declaradas para fotos/S3 y dependencias externas.
- [x] Comparar evento de outbox con audit-db y detalle HTTP, más filtros, cursor y agregados del conjunto estabilizado.
- [x] Probar rechazo/rollback, permisos actuales, caídas separadas, acumulación, recuperación, fallido/reenvío y reentrega sin cambiar fila/receivedAt/conteos.
- [x] Verificar métricas y logs seguros durante esos fallos. Si hay un defecto de producción que bloquea el criterio, corregirlo con prueba útil y registrar el cambio.
- [x] Cerrar recursos y comprobar limpieza en éxito y error; preservar volúmenes identificados. Cancelación implementada y revisada, sin ensayo SIGINT/SIGTERM. Informar fallos de limpieza, sin ocultarlos con catch silencioso.
- [x] Ejecutar `npm run verify:auditoria` desde backend; si Docker está bloqueado, completar checks independientes y solicitar salida completa a Artina, incluido cierre y código de salida.
- [x] Revisar evidencia, documentación y diff; dar comando de commit y esperar confirmación antes de #282.

## #282: medir carga y disponibilidad

**Criterios:** CA5, CA8. **Commit propuesto:** `test: medir carga y retraso del flujo de auditoría (#282)`.

- [x] Preparar lanzador separado que reutilice el entorno aislado, escenario k6 de consultas y sonda Node de disponibilidad. No modificar lanzadores generales de k6 ajenos.
- [x] Fijar imágenes/versiones usadas y registrar manifiesto real del equipo, recursos, revisión, índices y recuentos antes de medir. No rellenar recursos con suposiciones.
- [x] Cargar 10.000 eventos iniciales; comprobar 1.000 incidencias y datos representativos para filtros, cursores, detalle y estadísticas. Preparación fuera del tiempo medido.
- [x] Ejecutar humo corto y registrar sus fallos; después escenario completo de spec superado: 30 s calentamiento, 120 s medidos, 5 cambios/s y 5 VUs. No reclasificar como correcto el humo incompleto.
- [x] Registrar disponibilidad observada desde confirmación HTTP, intervalo de sondeo, timeouts, errores, descartados, tasas logradas y denominadores. Latencias separadas por ruta.
- [x] Evaluar 95 % < 5 s y p95 < 500 ms, documentar si se cumplen o incumplen y sus límites. Una ejecución incompleta queda pendiente, nunca superada.
- [x] Guardar resumen y datos numéricos sin secretos; comprobar limpieza/persistencia y evitar repetir carga si no hay cambios o dudas que lo justifiquen.
- [x] Dar comando de commit; esperar confirmación antes de #283.

Manifiesto real antes/después, preparación sintética, escenario completo e informes numéricos/Markdown verificados en urbanpulse-integrada-728e8fb935da; límites y resultados en el registro final. No se atribuye éxito a los humos incompletos.

## #283: operación y restauración

**Criterios:** CA6, CA7, CA8. **Commit propuesto:** `docs: documentar y verificar la operación de auditoría (#283)`.

- [ ] Redactar activación por etapas, cobertura conocida/desconocida, diagnóstico y límites de salud/métricas, con comandos aplicables al Compose actual.
- [ ] Documentar recuperación y CLI limitada de fallidos, diferenciando publicador, consumidor, consultas y captura transaccional siempre activa.
- [ ] Documentar copias coordinadas de bases/outbox y persistencia de RabbitMQ; explicar que sus definiciones no contienen mensajes y que las copias activas de volumen no son respaldo consistente.
- [ ] Preparar ensayo aislado de dump/restauración a recursos nuevos, comprobación de filas/UUID/versiones/receivedAt, restricciones/solo adición, pendientes, reentrega y consultas tras recuperar.
- [ ] Ejecutar el ensayo y registrar exactamente qué se restauró; no probar procedimientos destructivos sobre volúmenes habituales. Integrarlo como modo independiente `npm run verify:auditoria-operacion` desde backend para no repetir carga.
- [ ] Actualizar arquitectura/despliegue/README/ADR 0011 con resultados reales. Mantener pendiente la aprobación del cliente y retención definitiva cuando corresponda.
- [ ] Revisar rutas, comandos y enlaces y `git diff --check`; ejecutar código/pruebas pertinentes si el ensayo incorpora scripts nuevos.
- [ ] Entregar cierre por criterio, comprobaciones/limitaciones, comandos de push y PR Markdown con cierres #279–#283. Dar último comando de commit; no ejecutarlo.

## Matriz de verificación prevista

Ejecutar después del visto bueno y de los cambios correspondientes. No repetir verificadores largos íntegros por defecto: seleccionar regresión según el código alterado y evidencia pendiente.

| Comprobación | Carpeta / comando | Estado nuevo de #279 |
| --- | --- | --- |
| Build, lint y unitarias backend | `backend/`: `npm run build`, `npm run lint`, `npm test` | Correctos: 713 pruebas/50 suites; dos avisos previos de lint |
| Tipos backend | `backend/`: `node node_modules/typescript/bin/tsc --noEmit` | Fallan por TS2352 de geocodificación y TS7016 de perf, ambos presentes en baseline |
| Build, lint, tipos y unitarias servicio | `audit-service/`: `npm run build`, `npm run lint`, `npm run typecheck`, `npm test` | Correctos: 277 pruebas/19 suites |
| Compose y sintaxis | Raíz: config --quiet con ejemplos; node --check sobre scripts nuevos | Correctos, con/sin perfil audit y sintaxis del verificador |
| Observabilidad | Unitarias y scrape aislado preparado en #280 | Correcto: unitarias/HTTP local y tercer recorrido completo de Artina con SQL, AMQP, Prometheus y recuperación |
| Recorrido completo | `backend/`: `npm run verify:auditoria` (nuevo) | Pendiente; Docker actualmente inaccesible |
| Carga | `backend/`: `npm run verify:auditoria-carga` (nuevo) | Pendiente; k6 no está en PATH |
| Restauración | `backend/`: `npm run verify:auditoria-operacion` (nuevo) | Pendiente |
| Consumidor, si cambia consumo/cierre | `audit-service/`: `npm run verify:consumidor` | Regresión condicionada a cambios reales |
| Publicador/outbox/consultas, según cambios | `backend/`: verificadores específicos ya existentes | Regresión condicionada a cambios reales |
| Web | Suite/verificador existente solo si cambia su código o contrato | Sin cambio previsto; evidencia histórica conservada |
| Documentos/diff | Enlaces, coherencia, git diff --check y espacios de archivos nuevos | Correctos para #280; sin cambios después de verificación salvo documentación |

## Registro de ejecución y confirmación

Preparación del 2026-12-19: consultas GitHub y revisión estática realizadas; rama creada; no se han modificado código, dependencias o datos ni se han ejecutado suites, migraciones o servicios. El motor Docker devolvió tubería `dockerDesktopLinuxEngine` inexistente. No atribuir este resultado a una prueba de integración fallida: todavía no se ha intentado el nuevo verificador.

Tras cada subissue, sustituir pendientes por resultado real con fecha, responsable de ejecución, comando, alcance y recursos. Conservar intentos fallidos y su punto de parada. Salidas de Artina se registran como ejecutadas por ella; las pruebas históricas no se cuentan como nuevas. Si el entorno bloquea una prueba, entregar el comando existente y exacto, carpeta y salida requerida cuando el script esté preparado.

| Criterio | Estado actual | Evidencia nueva |
| --- | --- | --- |
| CA1–CA2 | Cumplidos en #280 | Unitarias, HTTP local y recorrido completo de Artina; colector común pendiente explícito |
| CA3–CA4 | Pendientes | Ninguna; propuesta #281 |
| CA5 | Pendiente | Sin resultados ni recursos de medición inventados |
| CA6–CA7 | Pendientes | Procedimientos/ensayo de #283 sin implementar |
| CA8 | Cumplido para #280; pendiente en las siguientes fases | Proyecto aislado y cierre verificado en los tres recorridos de Artina, volúmenes conservados |

- [x] Visto bueno inicial de Artina recibido el 2026-12-19.
- [x] #280 terminada, verificada y commit confirmado: 21cc3ab.
- [ ] #281 terminada, verificada y commit confirmado por Artina.
- [ ] #282 terminada, resultados reales revisados y commit confirmado por Artina.
- [ ] #283 terminada, restauración/documentación verificadas y commit confirmado por Artina.
- [ ] Revisión final de todos los criterios, limitaciones, diff y referencias actuales de GitHub.
- [ ] Comandos de push y título/descripción detallada de PR entregados sin ejecutarlos.

### Avance #280 — 2026-12-19

- Línea base nueva del asistente: backend 688 pruebas correctas (48 suites), build/lint correctos con dos avisos previos; audit-service 252 pruebas (17 suites), build/lint/typecheck correctos. Tipos globales backend fallan por TS2352 previo de geocodificación y TS7016 previo de evaluar-recuperacion.js en test/perf; ambos anteriores al cambio. No se corrigen por ser ajenos.
- Instalación del asistente bloqueada por ENOTFOUND registry.npmjs.org. Artina instaló prom-client 15.1.3 en ambos componentes con pnpm 10.34.8; manifests/lockfiles comprobados. Dependencia marcada deprecated por cambio al sucesor @prometheus-io/client; se conserva versión fijada, con documentación oficial v15.1.3 contrastada. pnpm resuelve el peer opcional OpenTelemetry de Vitest al añadir la dependencia transitiva; no se actualiza Vitest ni TypeScript.
- Implementación: registros privados, endpoint opcional con secreto independiente, sampler SQL/AMQP separado del scrape y cerrado, resultados de publicación/consumo y middleware que mide también rechazos/aborto. No se cambia el evento v1, persistencia, ack, reintentos o permisos. El muestreo solo inspecciona las colas existentes.
- Verificación completa del asistente después de los cambios: backend 713 pruebas/50 suites; audit-service 277 pruebas/19 suites. Build y lint de ambos correctos, mismos dos avisos backend; tipos audit-service correctos, backend mantiene exactamente sus dos errores previos. Ajuste posterior menor para que fallo del logger tampoco impida incrementar contadores: regresión focalizada correcta: 22 pruebas backend y 24 audit-service; lint correcto con los dos avisos previos backend.
- HTTP real local mínimo: módulo y middleware Nest resueltos con ruta controlada; 401 sin token, 200 privado con formato/no-store y contador de consulta 401 comprobados. El muestreo se sustituyó en este chequeo puntual para evitar conexiones. No acredita SQL/AMQP ni integración externa.
- Nuevo comando backend verify:observabilidad: módulos reales de observabilidad, fixture SQL de las columnas muestreadas y colas reales, endpoints de consulta controlados, colector Prometheus v3.5.0 aislado y pause/unpause de fuentes conservando direcciones. Sintaxis revisada y tercer recorrido Docker completo por Artina. No acredita #281, migraciones de negocio, permisos de consultas ni carga.
- Docker ahora presenta su tubería, pero el asistente obtiene Access is denied sobre dockerDesktopLinuxEngine. No se han creado recursos Docker desde el asistente; la ejecución real completa corresponde a Artina. Colector común no disponible: ejemplo de scrape/catálogo entregados, conexión/aceptación por el equipo pendientes, sin enviar mensajes.

Primer recorrido de Artina de verify:observabilidad: proyecto urbanpulse-observabilidad-c8f4e0bd6ccc, base observabilidad_d293b49796f0433c88348503b45fd5f0. Compilaciones y arranque de PostgreSQL/RabbitMQ correctos; la apertura AMQP del inspector se corta durante handshake, antes de HTTP y del colector. No acredita los casos posteriores. Cierre verificado: aplicaciones/pools cerrados, contenedores/red retirados, temporales eliminados y volúmenes conservados. Se corrige el verificador con espera de handshake AMQP real desde host, intentos de 3 s y plazo de 60 s; no cambia producción ni se debilita ninguna aserción. Repetición solicitada entonces; el tercer recorrido acredita el resultado completo.

Segundo recorrido de Artina: urbanpulse-observabilidad-1ebee43da405, base observabilidad_0bb27717bdb845fca05a9aa9f2822d14. La apertura AMQP avanza; el recorrido termina en una aserción sin contexto antes del mensaje de HTTP completo. Cierre/volúmenes verificados. Comprobación HTTP local nueva del asistente identifica un defecto del fixture: lanzar UnauthorizedException de la instalación Nest del backend dentro de audit-service devuelve 500, mientras que usar la clase de su propia instalación devuelve 401. Se corrige únicamente el controlador controlado del verificador, usando la excepción de audit-service; se añaden mensajes a las aserciones y un punto de progreso tras autenticación. No se modifica la aplicación ni se acepta 500 como éxito. Prometheus y caídas/recuperación quedaban pendientes en ese recorrido; se acreditan en el tercero.

### Cierre técnico de #280 — 2026-12-19

Tercer recorrido completo ejecutado por Artina: proyecto urbanpulse-observabilidad-5231af14efcc, base observabilidad_44625f280edd453ea80585acfb3e92ee. Build de ambos componentes correcto; SQL TCP y apertura AMQP reales disponibles. Ruta desactivada, credenciales ausentes/incorrectas/duplicadas, privacidad y formato, gauges SQL/AMQP y middleware HTTP controlado correctos. Prometheus v3.5.0 recoge los dos registros privados con up=1. Pause/unpause real de PostgreSQL y RabbitMQ verifica retirada de muestras ante fallo y recuperación de las mismas aplicaciones sin recrear procesos ni cambiar puertos; posteriormente se verifica un cero real en outbox.

El cierre comprueba aplicaciones/pools cerrados, contenedores/red retirados, temporales propios eliminados y los tres volúmenes del proyecto conservados. La salida termina con Verificación de observabilidad completada. Los dos intentos anteriores se conservan como parciales, con sus arreglos limitados al verificador. No se repiten suites ni recorridos costosos después de esta evidencia porque solo se actualiza documentación.

Resultados nuevos finales: backend 713 pruebas/50 suites y audit-service 277 pruebas/19 suites; build/lint de ambos y tipos del servicio correctos. Regresión focalizada posterior del logger: 22 pruebas backend y 24 audit-service; nueva aserción del servicio comprobada también en sus 21 casos comunes. Backend conserva dos avisos de lint y los errores globales de tipos TS2352/TS7016 presentes antes de implementar. Los hooks de telemetría preservan la secuencia de confirmación, persistencia y ack en sus pruebas; sin cambios de lógica de negocio que justifiquen repetir ahora los verificadores históricos completos.

Límites: la integración común de métricas sigue pendiente de acceso/aceptación del equipo; se entregan contrato y ejemplo de scrape, sin contactar a terceros. El verificador usa fixture SQL mínima y rutas HTTP controladas: no acredita migraciones, permisos de negocio, pipeline #281, carga #282 ni operación/restauración #283. El aviso de deprecación de prom-client está documentado. CA1, CA2 y la parte de CA8 de #280 quedan verificados con estos límites.

Entrega para commit: `feat: observar el flujo de auditoría con logs y métricas (#280)`. Sin commit, push ni cambios en GitHub ejecutados. Esperar confirmación del commit de Artina antes de comenzar #281.

### Inicio #281 — 2026-12-20

Commit 21cc3ab y árbol limpio confirmados; Artina autoriza continuar. Reconsulta de #279/#281 en GitHub: abiertas, sin comentarios nuevos; #281 conserva el alcance de operación a consulta, permisos y recuperación. Leídas instrucciones, fichas de escrituras y verificadores previos. APIs de Test/overrideProvider, AMQP y Prisma config contrastadas con documentación oficial; Context7 no está disponible. Docker sigue denegando acceso al asistente.

Preparado entorno compartido en scripts/auditoria/entorno-integrado.mjs y Compose en test/auditoria/integrada/: proyectos/bases/puertos nuevos, credenciales separadas, migraciones reales y reaplicación; módulos productivos de negocio/autenticación/publicación/consumo/consultas. Se sustituyen únicamente S3 y geocodificación, se desactiva contexto y no se arranca AppModule con Observe. Las fotos se prueban por HTTP multipart y su transacción SQL real, sin acreditar AWS. La CLI de fallidos se ejecuta en proceso separado con DOTENV_CONFIG_PATH apuntando al archivo vacío propio, para evitar leer .env personales.

El escenario aplica pause/unpause real a broker/audit-db para conservar puertos y probar recuperación de las mismas instancias. Durante el fallo de audit-db no se presupone que un timeout excluya un commit tardío: la recuperación/reenvío admite esa incertidumbre y exige conciliación sin alterar fila/receivedAt. No se aceleran reintentos ni se cambia producción para forzar resultados. Evidencia funcional nueva pendiente.

Comprobaciones independientes nuevas del asistente para #281 (2026-12-20): build/lint backend correctos (mismos dos avisos previos), 713 pruebas/50 suites correctas. Scripts formateados y válidos con node --check; Compose aislado válido con base de prueba explícita. Importaciones resueltas después de compilar; un intento previo durante regeneración de dist no podía importar el cliente, sin llegar a ejecutar casos. El recorrido posterior se bloquea en docker info por Access is denied, antes de crear recursos; cierre confirma que no se crearon recursos Docker. No se repiten unitarias de audit-service, cuyo código no cambia en #281. Verificación real solicitada a Artina mediante npm run verify:auditoria desde backend; pendiente de salida completa.

Primer recorrido de Artina de verify:auditoria: urbanpulse-integrada-6e17234901b5, bases integrada_94a2de9f750d44c1a24835a4ac83478c. Build backend correcto; PostgreSQL y audit-db saludables. RabbitMQ termina con código 1 durante up --wait, antes de migrar o iniciar aplicaciones. No acredita ningún caso funcional. Contenedores/red retirados, temporales propios eliminados y tres volúmenes conservados. Se añade diagnóstico de ps/logs del broker antes de cleanup cuando falle el arranque; causa del cierre aún sin determinar. No se altera producción ni topología para asumir una solución sin logs.

Segundo recorrido de Artina: urbanpulse-integrada-6ea64f51fd4f, base integrada_cf3d3ae9be63480c8acbc682c8eeffaa. Mismo fallo de arranque, ahora diagnosticado: RabbitMQ no puede leer /var/lib/rabbitmq/.erlang.cookie (eacces). Sin migraciones ni casos funcionales ejecutados; cierre correcto y volúmenes conservados. Revisados entrypoint y Dockerfile Alpine oficiales y documentación de cookie: broker y healthcheck se ejecutan ahora como usuario rabbitmq, y el healthcheck comprueba que la cookie exista y sea legible antes de lanzar herramientas Erlang. Evita creación adelantada como root; no se amplían permisos de la cookie, no se usan valores alternativos ni se borran volúmenes. Solo cambia el Compose de pruebas.

Revisión adicional de aislamiento: dotenv 18 soporta DOTENV_PATH con prioridad sobre el nombre heredado DOTENV_CONFIG_PATH. El runner fija ambos nombres y quiet explícitamente para que un valor ambiental no seleccione un archivo personal; API confirmada con README/código instalado. Sintaxis y Compose revisados tras los ajustes.

### Cierre técnico de #281 - 2026-12-20

Tercer recorrido ejecutado por Artina: proyecto urbanpulse-integrada-e3d79c4a1ff6, bases integrada_5e5fc0e52412436488c1515bcc16def6. La salida completa termina con Verificación integrada completada. RabbitMQ arranca correctamente con el ajuste de usuario/healthcheck. Migraciones reales: 14 del backend y una de auditoría aplicadas, y segunda aplicación sin pendientes; compilación de ambos componentes correcta.

Comprobados 12 eventos originales de extremo a extremo: cinco acciones y actor automático, valores/identidad/versiones y detalle exactos, fotos idempotentes con S3 sustituido, filtros/cursor/indicadores, ocho roles, permisos vigentes y DEV_MODE con JWT real. Rechazos y fallo SQL de outbox revierten negocio, versión y evento; operación posterior confirmada correctamente. Caídas separadas de broker, consumidor, servicio y audit-db conservan los eventos y recuperan consultas; agotamiento de tres reintentos reales, failed e inspección/reenvío CLI correctos. Reentrega sin modificar fila/receivedAt ni incrementar indicadores; logs correlacionados sin contenido centinela ni tokens.

Al cerrar se comprueban cero entregas en events/retry/failed en este recorrido, aplicaciones/pools/transporte cerrados, contenedores/red retirados, temporales propios eliminados y tres volúmenes conservados. Los dos intentos anteriores siguen registrados como fallos de arranque, con cierre comprobado, sin atribuirles pruebas funcionales. Cancelación por señal implementada/revisada, sin ensayo SIGINT/SIGTERM; no se presenta como verificada dinámicamente.

Checks independientes: build/lint backend y 713 pruebas/50 suites correctos; dos avisos de lint previos. Tras recibir el recorrido completo solo cambia documentación y se revisan sintaxis, rutas y diff, sin repetir integración ni suites costosas. CA3, CA4 y aislamiento/cierre de CA8 correspondientes a #281 verificados con estos límites. No acredita AWS, Observe/AppModule completo, frontend, colector común, rendimiento #282 ni restauración #283.

Entrega para commit: `test: verificar el flujo completo y la recuperación de auditoría (#281)`. Sin commits, push ni cambios en GitHub ejecutados. Esperar confirmación del commit de Artina antes de comenzar #282.

### Inicio #282 - 2026-12-20

Artina confirma el commit de #281: 62c9167 comprobado y árbol limpio antes de empezar. Reconsulta de #282 en GitHub: abierta, título «Auditoría: Preparar y ejecutar mediciones de carga y retraso de auditoría», mismo alcance aprobado, sin comentarios. Instrucciones y contratos de prioridad/listado/indicadores revisados. APIs k6 contrastadas con documentación oficial; Context7 no está disponible. Se fija grafana/k6:1.6.1 con resumen legacy explícito, sin instalar dependencias ni modificar escenarios de rendimiento ajenos.

Preparados verify:auditoria-carga, escenario k6, preparación histórica sintética y evaluador con pruebas de límites/errores/denominadores. Se reutiliza el entorno integrado, conservando sus valores por defecto; solo el lanzador de carga solicita bind 0.0.0.0 para k6 en Docker Desktop. La historia inicial pasa por el validador productivo y Prisma, fuera de medición; no se atribuyen operaciones HTTP ni publicaciones históricas a esa preparación. El manifiesto registra recursos e índices reales, imágenes/revisión y hashes de scripts; informes bajo docs/auditoria/resultados-carga/, sin JWT ni cuerpos. Se conservan muestras de ambas fases, pendientes al acabar la ventana y reconciliación posterior, sin ocultar fallos.

Checks independientes: build y lint backend correctos (los mismos dos avisos previos), suite completa de 727 pruebas/51 suites correcta. Tras añadir un caso que impide dar por bueno un humo con errores, suite focalizada de 15 casos correcta y lint focalizado correcto; no se repite la suite completa solo por esa ampliación de pruebas. Sintaxis Node, UTF-8, enlaces locales y git diff --check correctos. No cambia producción ni código de audit-service, por lo que no se repiten sus pruebas anteriores.

Chequeo independiente de la preparación con el validador v1 real y límites SQL/HTTP sustituidos: detectó que el actor de alta sintética debía ser civic, no admin. Corregido en la fixture; los 10.000 eventos pasan el contrato, con 1.000 identificadores de detalle y prioridad final low. Este chequeo no acredita persistencia, consultas ni carga reales.

Intento de humo del asistente bloqueado en docker info por Access is denied a dockerDesktopLinuxEngine, antes de crear recursos. Cierre confirma que no se llegaron a crear recursos Docker. Solicitado a Artina `npm run verify:auditoria-carga -- --humo` desde backend, con salida completa y cierre. Humo real, manifiesto del equipo de ejecución, medición completa, objetivos y CA5 siguen pendientes; no hay resultados numéricos inventados ni commit propuesto como listo.

Primer humo de Artina: urbanpulse-integrada-dd91c6cf583f, bases integrada_f21fbf115f7841bbb4b40c6c5c5f713b. Migraciones/reaplicación, módulos y topología correctos; imagen k6 1.6.1 descargada (digest sha256:a5ad6bc089a08d77c3ec49f3db8c6fa7a148e4073efcac44c675dbaf3568d8e1). La preparación falla antes de iniciar carga: createMany de Incident sin ubicación infringe el trigger diferido de 20261118000000_close_model. Se corrige solo la fixture, insertando incidencias y ubicaciones en una misma transacción y exigiendo 1.000 filas de cada modelo; se conserva la restricción de producción. Cierre correcto, temporales propios eliminados y tres volúmenes conservados. El mensaje de contenedor k6 ausente procedía del intento de limpieza previo a su creación: ahora se comprueba su existencia antes de retirarlo. No hay latencias ni objetivos acreditados por este intento; repetición del humo pendiente.

Segundo humo de Artina: urbanpulse-integrada-60aea27ddd53, bases integrada_cf70b59c16044c49b2c678175467f68b. Preparación real correcta: 1.000 incidencias/ubicaciones y 10.000 eventos, outbox vacía. Manifiesto y límites efectivos k6 (una CPU, 512 MiB) registrados. Se ejecuta k6: 15/15 escrituras medidas confirmadas y observadas, sin errores de sondeo; cinco rutas con peticiones sin errores. El recorrido falla después, en la inspección final: el runner usa events en vez de urbanpulse.audit.events. Se corrige la reconciliación para usar las constantes de nombres productivos y la sesión devuelta por abrir, sin cambiar broker ni producción. El primer inspect de k6 también esperaba un contenedor aún no creado; ahora se espera su existencia antes de inspeccionarlo, evitando ese diagnóstico transitorio. La deprecación de summary legacy es conocida y no causó el fallo; se mantiene versión fijada y parser.

El informe original resultado.json conserva INCOMPLETO y el cierre verificado (temporales propios, aplicaciones, contenedores/red retirados, volúmenes conservados); no se reescribe para atribuir éxito posterior. Los datos del humo no acreditan 5 s/500 ms ni reconciliación completa. Tras comprobación estática del arreglo de nombres se solicita el escenario completo, que volverá a ejecutar preparación, carga y reconciliación; no se repite otro humo solo para comprobar esa corrección determinista. CA5 permanece pendiente de dicho recorrido y dictamen.

### Cierre técnico de #282 - 2026-12-20

Recorrido completo de Artina: urbanpulse-integrada-728e8fb935da, bases integrada_f2a3b145682749c48031c9d1b7d46ebe. Build y migraciones/reaplicación correctos, 1.000 incidencias/ubicaciones y 10.000 eventos iniciales validados. Calentamiento 30 s/150 escrituras; medición 120 s/600 escrituras programadas y cinco VUs. Dictamen CUMPLIDO confirmado por salida completa, revisión del JSON y recálculo independiente con el evaluador. Hashes de todos los scripts coinciden con el manifiesto al recibir el resultado.

Confirmadas y visibles 600/600, todas dentro de la ventana, sin descartes ni errores de sondeo; 100 % consultables antes de 5 s, máximo observado 1.358,26 ms. Tasa lograda 5/s. Lecturas medidas: 5.345, cero errores; p95 global 20 ms, filtrado 20 ms, cursor 22,55 ms, detalle 18 ms e indicadores 34 ms. Son datos locales desde respuesta HTTP confirmada, no desde el commit SQL exacto.

Manifiesto real completo: i7-1165G7/ocho CPU lógicas, RAM host 8.379.490.304 bytes; Docker 28.4.0/ocho CPU/3.999.506.432 bytes; Node 24.14.0. k6 una CPU y 512 MiB efectivos. Recursos estables y límites/índices/versiones registrados en JSON. Backend, audit-service, productor y sonda comparten proceso host; el resultado no representa despliegue cloud ni capacidad con procesos aislados.

Al acabar la ventana se registran cinco pendientes de outbox; los recuentos separados no representan instantánea SQL. Reconciliación final: 750 originales reales, 10.750 recibidos, cero ausentes/pendientes, integridad exacta y tres colas con cero mensajes listos. Cierre comprobado: aplicaciones/pools/transporte, contenedores/red y temporales propios retirados, tres volúmenes conservados. Informe completo en docs/auditoria/resultados-carga/urbanpulse-integrada-728e8fb935da/; informe del humo anterior conservado como INCOMPLETO.

Avisos: k6 legacy deprecado pero fijado; espera Node negativa de aproximadamente 0,31 ms por cruzar el plazo entre dos lecturas de performance.now. Se corrige solo la función de espera para calcular una vez el restante y retornar si ya venció. Comprobados localmente cruce de plazo y cancelación de la función con reloj/control de espera sustituidos, sin temporizadores negativos. Los informes/hashes originales se conservan; este ajuste de espera no cambia perfil, umbrales ni contratos y no justifica repetir carga. Cancelación global por señal sigue sin ensayo dinámico.

Checks de esta subissue: suite backend completa de 727 pruebas/51 suites, ampliación posterior focalizada de 15 casos correcta, build/lint correctos con dos avisos previos; sintaxis, enlaces/UTF-8 y diff revisados. No se modifican dependencias ni producción. CA5 y aislamiento/cierre de CA8 de #282 verificados dentro de estos límites; colector común y #283 siguen pendientes.

Entrega para commit: `test: medir carga y retraso del flujo de auditoría (#282)`. Sin commits, push ni cambios en GitHub ejecutados. Esperar confirmación del commit de Artina antes de comenzar #283.
