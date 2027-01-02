# 2026-12-19 - Plan: validar auditoría y preparar su operación

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, variante exacta no expuesta.
- Especificación: [spec.md](spec.md).
- Issue: [#279](https://github.com/PulsadorUrbano/urban-pulse/issues/279). PR [#331](https://github.com/PulsadorUrbano/urban-pulse/pull/331) integrada en `dev` el 2027-01-01 mediante squash `f70b183`.
- Rama creada: `feature/validacion-operacion-auditoria`, base `286ae6ad46e7acc0eaf42485da083643d2f108bd`.
- Estado: implementación y correcciones de revisión integradas mediante #331. Prueba real de Nginx superada; evidencias históricas al final. Limpieza y actualización documental en la PR #349, todavía abierta.
- Última actualización: 2027-01-02. ADR 0011 aceptado por Artina como decisión arquitectónica; pendientes operativos y límites de pruebas conservados.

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

- [x] Redactar activación por etapas, cobertura conocida/desconocida, diagnóstico y límites de salud/métricas, con comandos aplicables al Compose actual.
- [x] Documentar recuperación y CLI limitada de fallidos, diferenciando publicador, consumidor, consultas y captura transaccional siempre activa.
- [x] Documentar copias coordinadas de bases/outbox y persistencia de RabbitMQ; explicar que sus definiciones no contienen mensajes y que las copias activas de volumen no son respaldo consistente.
- [x] Preparar ensayo aislado de dump/restauración a recursos nuevos, comprobación de filas/UUID/versiones/receivedAt, restricciones/solo adición, pendientes, reentrega y consultas tras recuperar.
- [x] Ejecutar el ensayo y registrar exactamente qué se restauró; no probar procedimientos destructivos sobre volúmenes habituales. Integrado como modo independiente `npm run verify:auditoria-operacion` desde backend, sin repetir carga.
- [x] Actualizar arquitectura/despliegue/README/ADR 0011 con implementación y resultados reales. Mantener pendiente la aprobación del cliente y retención definitiva.
- [x] Revisar rutas, comandos y enlaces y `git diff --check`; ejecutar código/pruebas pertinentes del ensayo.
- [x] Entregar cierre por criterio, comprobaciones/limitaciones, comandos de push y PR Markdown con cierres #279-#283. Dar último comando de commit; no ejecutarlo.

## Matriz de verificación prevista

Ejecutar después del visto bueno y de los cambios correspondientes. No repetir verificadores largos íntegros por defecto: seleccionar regresión según el código alterado y evidencia pendiente.

| Comprobación | Carpeta / comando | Estado nuevo de #279 |
| --- | --- | --- |
| Build, lint y unitarias backend | `backend/`: `npm run build`, `npm run lint`, `npm test` | Correctos: última suite completa 728 pruebas/51 suites; 8 nuevas focalizadas de restauración correctas; dos avisos previos de lint |
| Tipos backend | `backend/`: `node node_modules/typescript/bin/tsc --noEmit` | Fallan por TS2352 de geocodificación y TS7016 de perf, ambos presentes en baseline |
| Build, lint, tipos y unitarias servicio | `audit-service/`: `npm run build`, `npm run lint`, `npm run typecheck`, `npm test` | Correctos: 277 pruebas/19 suites |
| Compose y sintaxis | Raíz: config --quiet con ejemplos; node --check sobre scripts nuevos | Correctos, con/sin perfil audit y sintaxis del verificador |
| Observabilidad | Unitarias y scrape aislado preparado en #280 | Correcto: unitarias/HTTP local y tercer recorrido completo de Artina con SQL, AMQP, Prometheus y recuperación |
| Recorrido completo | `backend/`: `npm run verify:auditoria` (nuevo) | Correcto, Artina 2026-12-20: 12 originales y recuperación/permisos, cierre verificado |
| Carga | `backend/`: `npm run verify:auditoria-carga` (nuevo) | CUMPLIDO, Artina 2026-12-20: 600/600 antes de 5 s; p95 18–34 ms; k6 en Docker |
| Restauración | `backend/`: `npm run verify:auditoria-operacion` (nuevo) | COMPLETADO, Artina 2026-12-30: ambas bases, pendiente, duplicado, desactivación/reactivación y dos cierres |
| Consumidor, si cambia consumo/cierre | `audit-service/`: `npm run verify:consumidor` | Regresión condicionada a cambios reales |
| Publicador/outbox/consultas, según cambios | `backend/`: verificadores específicos ya existentes | Regresión condicionada a cambios reales |
| Web | Suite/verificador existente solo si cambia su código o contrato | Sin cambio previsto; evidencia histórica conservada |
| Documentos/diff | Enlaces, coherencia, git diff --check y espacios de archivos nuevos | Correctos tras #283; desde el recorrido completo solo cambia documentación |

## Registro de ejecución y confirmación

Preparación del 2026-12-19: consultas GitHub y revisión estática realizadas; rama creada; no se han modificado código, dependencias o datos ni se han ejecutado suites, migraciones o servicios. El motor Docker devolvió tubería `dockerDesktopLinuxEngine` inexistente. No atribuir este resultado a una prueba de integración fallida: todavía no se ha intentado el nuevo verificador.

Tras cada subissue, sustituir pendientes por resultado real con fecha, responsable de ejecución, comando, alcance y recursos. Conservar intentos fallidos y su punto de parada. Salidas de Artina se registran como ejecutadas por ella; las pruebas históricas no se cuentan como nuevas. Si el entorno bloquea una prueba, entregar el comando existente y exacto, carpeta y salida requerida cuando el script esté preparado.

| Criterio | Estado actual | Evidencia nueva |
| --- | --- | --- |
| CA1–CA2 | Cumplidos en #280 | Unitarias, HTTP local y recorrido completo de Artina; colector común pendiente explícito |
| CA3-CA4 | Verificados en #281 | 12 originales, permisos, rollback, caídas, CLI y reentrega; cierre completo |
| CA5 | Cumplido para el perfil local #282 | 600/600 antes de 5 s y p95 por ruta 18–34 ms; manifiesto real y cero errores |
| CA6-CA7 | Verificados con límites en #283 | Dos bases restauradas, pendiente, duplicado, consultas y desactivación; guías/ADR actualizados; broker físico y permisos productivos no ensayados |
| CA8 | Aislamiento y cierres verificados en las cuatro fases | Contenedores/red/temporales retirados, volúmenes conservados e intentos incompletos preservados; cancelación global por señal sin ensayo |

- [x] Visto bueno inicial de Artina recibido el 2026-12-19.
- [x] #280 terminada, verificada y commit confirmado: 21cc3ab.
- [x] #281 terminada, verificada y commit confirmado: 62c9167.
- [x] #282 terminada, resultados reales revisados y commit confirmado: d755e2b.
- [x] #283 terminada, restauración/documentación verificadas; comando de commit entregado.
- [x] Commit de #283 confirmado: a739565, también presente en origin/feature/validacion-operacion-auditoria.
- [x] Revisión final de todos los criterios, limitaciones, diff y referencias de GitHub consultadas.
- [x] Comandos de push y título/descripción detallada de PR entregados sin ejecutarlos.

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

### Inicio #283 - 2026-12-30

Commit d755e2b de #282 y árbol limpio confirmados; Artina autoriza retomar la última subissue. Reconsulta de #279/#283: abiertas, sin comentarios; #283 pide activación, cobertura, reenvío, copias, restauración, desactivación y actualización de arquitectura/despliegue/ADR. Instrucciones y contratos de alta/estado/prioridad/detalle revisados. APIs de pg_dump/pg_restore de PostgreSQL 16 y backup de RabbitMQ contrastadas con documentación oficial; Context7 no está disponible. Se conserva la base de rama existente, sin merge/rebase/push ni cambios en GitHub.

Preparados docs/auditoria/operacion.md y verify:auditoria-operacion. Reutiliza el entorno integrado con opciones solo de prueba: arranque con publicador/consumidor desactivados, parada de backend y restauración previa a migraciones desde copias de otra instancia aislada detenida. Destinos y rutas se generan internamente; no acepta parámetros para apuntar a bases o archivos habituales. Los valores por defecto de los verificadores anteriores se conservan. Se comprueba base nueva antes de restore, sin --create/--clean, sin borrar datos ni volúmenes.

Escenario preparado: origen con dos eventos consumidos y un tercero confirmado mientras el publicador está apagado; cierre de aplicaciones y colas vacías. Copias binarias custom de ambas bases por archivo de contenedor y compose cp, sin redirección de texto en PowerShell. Destino nuevo: restore completo, migrate deploy sin pendientes, comparación de negocio/ubicación/outbox/historial/receivedAt/esquema, pruebas de unicidad/check/solo adición, login y consultas reales. Reanudar publicador/consumidor recupera el pendiente; reentrega conserva fila/receivedAt e indicadores; desactivación/reactivación conserva datos. El broker de destino es nuevo: no acredita restauración física de mensajes ni roles/ACL SQL de producción. Cierre separado y verificado de ambos proyectos; seis volúmenes conservados. Ejecución real todavía pendiente.

Actualizados README de ambos componentes, arquitectura, despliegue y ADR 0011: consultas/dashboard implementados, métricas y carga con resultados locales reales; guía operativa enlazada. El ADR permanece propuesto para revisión formal/cliente; cobertura global, colector común y retención definitiva no se presentan como resueltos. Los protocolos documentados de copia física de broker y restauración real de permisos no se atribuyen al ensayo SQL.

Comprobaciones independientes: build y lint backend correctos (los mismos dos avisos previos), 728 pruebas/51 suites correctas. Sintaxis Node, UTF-8/enlaces locales y git diff --check correctos. No cambia producción ni dependencias; audit-service solo cambia documentación, sin repetir sus suites ni la carga #282. Intento del verificador bloqueado en docker info por Access is denied a dockerDesktopLinuxEngine; ambos cierres confirman que no se crearon recursos Docker. Solicitado a Artina `npm run verify:auditoria-operacion` desde backend, con salida completa hasta cierre de origen/destino. CA6 y la comprobación final de #279 quedan pendientes de esta evidencia; no se propone aún el commit como listo.

Primer recorrido de Artina, leído completo del adjunto Texto pegado(7).txt y contrastado con el JSON local: origen urbanpulse-integrada-b228c1aaa49b/base integrada_61641c8bd0684987af367d1729800353; destino urbanpulse-integrada-fd8dae4894a5/base integrada_dbcdb21f677d482789d5521206651822. Build/migraciones/reaplicación y preparación del punto coordinado correctos. Copias de principal (71.605 bytes) y auditoría (9.211 bytes) creadas y sus hashes registrados. El restore principal aborta en CREATE SCHEMA tiger porque PostGIS ya inicializó ese esquema en su base de arranque. No acredita restauración ni los casos posteriores. Cierre de ambos proyectos correcto, temporales propios retirados y seis volúmenes conservados; informe original mantiene INCOMPLETO.

Se corrige únicamente el destino del ensayo: Compose conserva una base de inicialización separada con sufijo _inicial; createdb crea las dos bases de restauración desde template0 antes de abrirlas desde host. Los nombres efectivos y las URLs mantienen el identificador único del proyecto; no hay DROP, --clean ni desactivación de restricciones. Protocolo/API contrastados con PostgreSQL 16 createdb/SQL dump y guía operativa actualizada. Sintaxis/diff correctos y chequeo local sin SQL/Docker confirma que la variable de Compose usa la base de arranque cuando corresponde y conserva el valor predeterminado en los demás verificadores. Repetición real pendiente; no se atribuye éxito al arreglo estático.

Segundo recorrido de Artina, leído completo del adjunto Texto pegado(8).txt y contrastado con JSON: origen urbanpulse-integrada-962aaf916b93/base integrada_cc5ceda502b04d019aa5d6d83c6a66ec; destino urbanpulse-integrada-bcd3cd865318/base integrada_14d820cea0c243b7b7aee4db113147cb. Las dos restauraciones SQL desde template0 terminan sin error y migrate deploy del destino indica sin pendientes en ambas bases. Falla después la comparación exacta de la instantánea, antes de restricciones/consultas/recuperación: el mensaje inicial no identifica el apartado discrepante. Todavía no acredita equivalencia de datos/esquema ni los casos posteriores. Cierre de ambos proyectos correcto, temporales propios retirados y seis volúmenes conservados; informe mantiene INCOMPLETO.

Se amplía solo diagnóstico, manteniendo la misma aserción exacta: registra rutas de campos distintos sin valores y, si difiere, las definiciones estáticas de restricciones/índices/triggers. No guarda cuerpos, motivos o secretos. Comprobación local con objeto/fecha discrepantes confirma detección sin valores privados; sintaxis/diff correctos. No se relaja ni normaliza el esquema sin conocer la discrepancia. Repetición solicitada para identificar la causa; CA6 continúa pendiente.

Tercer recorrido de Artina, leído completo de Texto pegado(9).txt y contrastado con JSON: origen urbanpulse-integrada-9a55887db768/base integrada_f30d17b2b8314c14867d3561de07849e; destino urbanpulse-integrada-6f984b1ad9fb/base integrada_c0f1aadf31d84aa48f3c0536ad892559. Restauraciones y migraciones sin pendientes correctas; única diferencia diagnosticada en restricciones[0].definicion, audit_events_actor_check. Negocio, ubicación, outbox, eventos/UUID/versiones/receivedAt, índices, triggers y demás restricciones coinciden. El origen convierte ARRAY de varchar a text[] y el destino convierte cada elemento varchar a text: misma lista cerrada de siete roles y demás condiciones idénticas. No acredita todavía los casos posteriores. Cierre de ambos proyectos correcto, seis volúmenes conservados; informe original mantiene INCOMPLETO.

Tras contrastar pg_get_constraintdef y subtransacciones PL/pgSQL con PostgreSQL 16, se añade normalizador limitado a esas dos representaciones exactas del array del CHECK de actor. No es un parser SQL general ni elimina casts/condiciones o roles distintos. Ocho nuevas pruebas unitarias correctas y lint focalizado correcto: equivalencia, roles añadidos/quitados/cambiados, otra columna/tipo/operador, restricciones ajenas e inmutabilidad. Comprobación adicional con el DDL completo del informe real confirma equivalencia de ese único cast sin cambiar las demás condiciones. Se añade matriz de 16 casos de aceptación/rechazo SQL de actores en origen y destino, con inserciones revertidas por subtransacción; no concede permisos HTTP ni relaja el consumidor. Fuente del normalizador incluida en hashes del nuevo informe. Sintaxis/diff correctos; ejecución real de la matriz y del resto del recorrido pendientes. No se modifican producción ni las migraciones, y los informes anteriores no se reescriben.

### Cierre técnico de #283 y revisión de #279 - 2026-12-30

Cuarto recorrido de Artina, leído completo de Texto pegado(10).txt y contrastado con JSON: origen urbanpulse-integrada-5c5fb24257da/base integrada_5cc4a1fcdd104498b09483181047fe26; destino urbanpulse-integrada-c9d4939f6542/base integrada_60ff42210df542b291eb66f921d3803c. Dictamen COMPLETADO, sin error; hashes de las tres fuentes coinciden con los archivos ejecutados. Desde este resultado solo se actualiza documentación; no se repiten integración, carga ni suites costosas sin nuevos cambios de código.

Copias de principal 71.592 bytes y auditoría 9.211 bytes, restauradas en bases nuevas desde template0, sin borrar origen ni desactivar restricciones. Migraciones de destino sin pendientes. Datos de negocio/ubicación/outbox y dos eventos previos conservados exactamente, incluyendo versiones/UUID/receivedAt. Catálogo, índices y triggers coinciden, reconociendo solo la conversión equivalente observada del array de roles. Matrices SQL de 16 casos correctas en origen y destino; unicidad de evento/versiones, schemaVersion y bloqueo UPDATE/DELETE/TRUNCATE comprobados. Consultas por JWT real, detalle, cursor e indicadores correctos.

Un pendiente recuperado automáticamente por publicador/consumidor reales del destino, sin reconstruir eventos: tres originales íntegros. Duplicado conciliado sin cambiar fila/receivedAt ni indicadores; desactivación/reactivación conserva datos. Ambos cierres confirman aplicaciones/pools/transporte cerrados, contenedores/red retirados, temporales propios eliminados y seis volúmenes conservados. Informes anteriores se mantienen INCOMPLETO con sus causas y cierres; el cuarto es la evidencia completa.

Revisión final por criterio: CA1 logs seguros y CA2 métricas/scrape local verificados en #280, con colector común pendiente explícito; CA3-CA4 flujo/permisos/fallos verificados en #281; CA5 perfil y recursos locales cumplidos en #282 (600/600 antes de 5 s, p95 por ruta 18–34 ms); CA6 restauración SQL/pendiente/duplicado/desactivación comprobada y copias físicas del broker documentadas sin atribuirles ensayo; CA7 guías/ADR/README reflejan implementación y límites reales; CA8 aislamiento y cierre comprobados en las cuatro fases. Cancelación global por señal, broker físico, roles/ACL SQL de producción, AWS/Observe/cloud no se presentan como verificados. No se inventa cobertura global, retención acordada ni aceptación del cliente.

Checks independientes de #283: build/lint backend y 728 pruebas/51 suites correctos; ocho nuevas unitarias focalizadas y lint focalizado correctos. Tipos globales backend mantienen los dos problemas previos registrados en #280. Audit-service no cambia código desde sus 277 pruebas verificadas. Revisión final de enlaces/UTF-8, informes sin secretos y git diff --check; sin cambios de dependencias, contratos ni producción en #283. No se repiten las suites históricas solo por documentos.

Reconsulta final de #280/#281/#282 y comentarios el 2026-12-30: mismo alcance, abiertas y sin comentarios nuevos; #279/#283 ya consultadas en este cierre. Nueva ejecución de tipos globales confirma exactamente TS2352 de geocodificación y TS7016 de perf previamente registrados, sin errores nuevos de la restauración. Se aclara en README que apagar el consumidor no apaga el muestreo AMQP independiente de métricas.

Entrega para último commit: `docs: documentar y verificar la operación de auditoría (#283)`. Instrucciones de push y PR hacia dev entregadas con cierres #279–#283, sin ejecutar commit, push, publicación, cierre ni merge. Pendiente únicamente la acción manual de commit/push/PR de Artina y los límites externos declarados.

### Resolución de conflictos con dev - 2026-12-30

Artina confirma fetch y autoriza explícitamente incorporar dev y resolver los conflictos, dejando commit/push para ella. Árbol limpio inicialmente en a739565, cuatro commits de auditoría conservados y subidos. Referencia origin/dev comprobada: 897e4ffcf44e8985e19786f86db86f83751e5015, con el nuevo arranque de incidencias. Aplicado git merge --no-commit --no-ff origin/dev, sin crear commit.

Cinco conflictos resueltos: .env.example y backend/.env.example conservan bloques de auditoría/notificaciones/contexto, sin claves duplicadas; privacidad.ts adopta la exclusión de todas las rutas /audit e /internal, que también cubre métricas; sus pruebas conservan ambos grupos de casos. AppModule mantiene la composición nueva de dev. ObservabilidadModule.configurar se incorpora al módulo compartido AplicacionIncidenciasModule para conservar métricas en ambos arranques, sin registrar dos veces el módulo ni retirar autenticación/notificaciones/dispositivos del arranque habitual.

La prueba de composición comprueba ObservabilidadService en ambos arranques. Primer recorrido completo: 818 correctas y una fallida porque el fixture de AppModule intentaba construir el pool dedicado de identidad sin DATABASE_URL. Corregido únicamente el fixture con un doble de IdentidadAuditoriaService, igual que Prisma; no se modifica ni relaja autorización real. Regresión focalizada correcta: 41 pruebas/4 suites. Segundo recorrido completo backend correcto: 819 pruebas/62 suites. Build correcto, lint correcto con los dos avisos previos. Tipos globales conservan exactamente TS2352 de geocodificación y TS7016 de perf, sin errores nuevos. Compose config --quiet correcto con ejemplos y perfiles audit/notifications, sin arrancar servicios.

Índice sin archivos sin resolver, marcadores de conflicto retirados y diff comprobado. No se repiten Docker/carga/restauración: los cambios propios de resolución se limitan a composición, privacidad, ejemplos y fixture; los informes anteriores conservan sus revisiones y límites, sin presentarlos como ejecuciones nuevas. Los cambios de otros componentes provienen de dev y se conservan. Merge listo para revisión/commit/push manuales; el asistente no publica ni integra la PR en GitHub.


### Correcciones de revisión de la PR #331 - 2026-12-31

Artina solicita resolver los comentarios de Sofía (Soviji13). Las correcciones se preparan en la rama base feature/validacion-operacion-auditoria y se trasladan a la limpieza en curso respetando sus nombres en inglés. No se crean commits, no se hace push ni se reescribe historial.

- Informes: retiradas las tres apariciones de procesosHost de las dos ejecuciones de carga, comprobando igualdad estructural exacta del resto del JSON con la revisión original. Se eliminan también Get-Process/ps y el campo del generador. Se conservan las muestras, recursos agregados, resúmenes, dictámenes y hashes originales de ejecución. La guía carga.md documenta expresamente la retirada posterior. Para impedir que ese campo entre en la historia de dev, integrar con squash; los commits ya publicados siguen accesibles en GitHub.
- Secretos: backend y audit-service rechazan AUDIT_METRICS_TOKEN igual a NOTIFICATIONS_INTERNAL_TOKEN cuando las métricas están activas. La regresión incluye rechazo, valor distinto admitido, modo desactivado sin exigencias y mensaje sin el secreto. Actualizadas guía, ficha de métricas y especificación.
- Proxy: Nginx devuelve 404 para /api/internal y subrutas, incluidas variantes de mayúsculas. Se usa una location regular sin distinción de mayúsculas para cubrir también la raíz sin barra; el resto del bloque /api/ y la SPA se conservan. Referencia de semántica y precedencia: https://nginx.org/en/docs/http/ngx_http_core_module.html#location. Se comprueba estáticamente la configuración; no se atribuye una prueba HTTP real.

Verificación de la rama base: build/lint backend correctos (los dos avisos previos), 820 pruebas/62 suites; build/tipos/lint audit-service correctos, 278 pruebas/19 suites. Se usan las dependencias ya instaladas, sin instalación nueva ni cambios de lockfile. Tipos globales backend mantienen solo TS2352 de geocodificación y TS7016 de perf previamente registrados. Sintaxis del generador y diff comprobados. Docker Desktop no tiene motor disponible y no hay nginx local: quedan pendientes nginx -t y la comprobación HTTP del proxy, sin repetir carga/integración/restauración.

Comprobación final de la retirada: tres campos eliminados, igualdad del resto de ambos JSON y de ambos resúmenes (normalizando solo saltos de línea de checkout). Tabla estática del proxy: siete rutas internas bloqueadas y seis rutas públicas ajenas al bloqueo; los bloques previos de proxy y SPA no cambian. Esta tabla no sustituye nginx -t ni HTTP real. La adaptación a la rama de limpieza también pasa build/tipos/lint y 278 pruebas de auditoría; el resto de sus cambios previos se contrasta mediante hashes y permanece intacto.

Alineación de spec/plan tras la revisión: la especificación incorpora expresamente la prohibición de inventariar procesos, la independencia frente al secreto de notificaciones y el bloqueo de rutas internas en el proxy, con CA2/CA5 ajustados. Se actualiza el estado de ambos documentos a la PR real y se mantiene pendiente la comprobación HTTP de Nginx. Esta actualización documental se replica también en la rama de limpieza, conservando la historia de verificaciones anteriores.

### Comprobación HTTP del proxy - 2026-12-31

Realizada durante la revisión de la PR, sobre `c438764`. Cierra la comprobación de Nginx que los apartados anteriores dejaban pendiente. Se carga `frontend-web/nginx/default.conf.template` en un contenedor `nginx:alpine` (1.31.11), la imagen base del Dockerfile web, con otro Nginx como backend sustituido; contenedores y red temporales, retirados al terminar.

- `nginx -t`: correcto.
- 404 sin llegar al backend en las 12 variantes probadas: `/api/internal` con y sin barra, métricas con y sin parámetros, destinatarios, tokens push, mayúsculas, caracteres codificados, barra doble y `..`.
- Las rutas públicas (`/api/incidents`, `/api/audit/events`, `/api/auth/login`, `/api/health`) y una de nombre parecido, `/api/internals`, siguen llegando al backend sin el prefijo. `/` y una ruta de la SPA devuelven la página web.

No se construye la imagen web completa ni se usa el backend real; el puerto directo del backend queda fuera de esta comprobación.
