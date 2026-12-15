# 2026-12-13 - Plan: consultas de auditoría con control de acceso

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, versión exacta no expuesta.
- Objetivo: historial, detalle e indicadores por backend, solo para admin/auditor activos.
- Arquitectura: backend autentica al usuario y al servicio; audit-service consulta su base independiente.
- Herramientas: Node observado 24.14.0; pnpm 10.34.8 requerido, usar npx --yes pnpm@10.34.8 si es necesario; NestJS 12, Prisma 7.10.1, TypeScript 6 y Vitest 4 según manifests. Versiones instaladas por confirmar antes de código.
- Especificación: [spec.md](spec.md).
- Rama: feature/consultas-auditoria desde ae0de8f, conservando dependencia de #296.
- Estado: implementado, unitarias e integración de consultas/consumidor completadas. Chequeo global de tipos backend pendiente por error previo ajeno.

## Restricciones generales

- Una PR #267 hacia dev; inicialmente un commit por subissue. Los documentos aprobados entrarán en #268. No hacer push ni abrir PR. Si hace falta dividir commits, proponerlo antes.
- No implementar hasta el visto bueno explícito de Artina sobre ambos documentos.
- Preservar cambios ajenos, bases y volúmenes; sin reset ni limpiezas destructivas. No tocar frontend ni ampliar #279.
- Español, sin emojis, TypeScript estricto/ESM .js, tipos Prisma regenerados; sin any ni package-lock.json. No cambiar dependencias por problemas ajenos.
- Integración de consultas/seguridad autorizada expresamente: solo entornos aislados, PostGIS en backend, -T y conservación de volúmenes.
- No modificar productores v1, outbox/publicador o consumidor salvo acotar tipos para conservar su contrato; no ampliar roles históricos.
- Registrar evidencia real con autor y limitaciones, sin reutilizar como nuevas las verificaciones históricas.

## Preparación

- [x] Leer AGENTS raíz/backend, CONTRIBUTING, issues #267–#272, diseño, ADR 0011, contratos, plantillas y documentos del consumidor.
- [x] Revisar autenticación, permisos, registro, dev-seed, Swagger, logging, persistencia, validación/reconstrucción del consumidor, Compose y manifests.
- [x] Listar catálogo de endpoints y leer fichas de autenticación afectadas.
- [x] GitHub: #292/#293/#295 integradas; #296 abierta y ae0de8f. Árbol limpio; cuatro commits en consumidor local/origin, merges anteriores ancestros de HEAD.
- [x] Crear feature/consultas-auditoria desde consumidor; no modificar dev local atrasado ni arrastrar cambios ajenos.
- [x] Crear spec y plan juntos en docs/spec/features/26-12-13-consultas-auditoria/ por alcance multicomponente.
- [x] Artina revisa y aprueba spec/plan: «adelante», 2026-12-13.
- [ ] Tras fetch correcto, volver a comprobar #296 y refs; si se integra, revisar integración de dev sin reescritura destructiva.
- [x] Confirmar versiones instaladas y documentación oficial de las APIs; Context7 no disponible.
- [x] Baseline nuevo de unitarias/build/lint en ambos componentes tras aprobación; problemas previos registrados.

## Focos de revisión

| Riesgo | Tarea / evidencia esperada |
| --- | --- |
| auditor se convierte en productor o administrador | #268: enum aditivo, contrato de actor acotado, registro y permisos existentes |
| token antiguo o DEV_MODE evita rol actual | #269: JWT real y consulta actual de users; casos con baja/cambio de rol |
| red interna o rol libre suplantan backend | #269: token independiente, comparación segura y rechazo en los tres métodos |
| timeouts solo dejan trabajo SQL acumulado | #269/#272: límites de conexión/transacción/SQL y recuperación real |
| parser oculta duplicados o fechas se normalizan | #270: query original, fechas bisiestas/imposibles, UTC y extremos |
| cursor permite cambiar filtros, repetir o saltar empates | #270/#272: AES-GCM, filtros canónicos, N+1 y orden estricto |
| agregados ven conjuntos diferentes | #271: única sentencia, inserción concurrente y coherencia de sumas |
| caída se presenta como cero o cobertura completa | #269/#271: 503 y coverageStartedAt null |
| secretos o motivos aparecen en errores/logs | #269/#272: fallos de guard/red/SQL y aserciones de cuerpo/log seguro |

## Mapa de archivos previsto

Rutas desde la raíz; ajustar nombres mínimos durante implementación sin ampliar alcance.

| Archivo/carpeta | Responsabilidad |
| --- | --- |
| backend/prisma/schema.prisma y nueva migración | Añadir rol auditor |
| backend/src/auth/, backend/src/dev-seed/ | Claims, respuestas y cuenta controlada |
| backend/src/auditoria/types/evento-auditoria.ts y services/outbox-auditoria.service.ts | Conservar roles productores v1 mediante tipo acotado |
| backend/src/consultas-auditoria/ | Módulo, controlador, guard actual, cliente HTTP, validación y errores |
| backend/src/app.module.ts, configuracion/swagger-desarrollo.ts | Registro del módulo y documentación de autenticación real |
| audit-service/src/consultas/ | Módulo opcional, guard interno, queries, cursor y serialización |
| audit-service/src/app.module.ts, arranque.ts, configuracion/entorno.ts | Configuración opcional validada |
| backend/test/consultas-auditoria/, test/auth/, test/dev-seed/, test/auditoria/ | Nuevos casos y regresiones backend |
| audit-service/test/consultas/ y test/configuracion/ | Query, autenticación, cursor, agregados y entorno |
| backend/scripts/verificar-consultas-auditoria.mjs y backend/test/auditoria/consultas/compose.yml | HTTP y bases aisladas; npm run verify:consultas-auditoria |
| backend/package.json | Script de verificación, sin dependencias nuevas previstas |
| docker-compose.yml y ejemplos de entorno raíz/backend/audit-service | Activación, URL fija y secretos sin valores reales |
| docs/auditoria/contratos.md, guías y README de componentes | Contrato y operación aprobados |
| backend/docs/spec/endpoint/ | Tres fichas, índice y autenticación actualizada |

## Tarea #268: rol lector y cuenta controlada

**Interfaces:** profile_role con auditor; actor productor con conjunto v1 explícito; login/me conservan forma pública.
**Criterios:** 1 y 8.

- [x] Añadir casos de rol en claims/login/me, registro sin escalada y denegación de privilegios; probar seed habilitado/deshabilitado y producción.
- [x] Crear migración aditiva, regenerar tipos y actualizar DTO OpenAPI.
- [x] Implementar cuenta dev con activación/contraseña explícitas, sin reactivar bajas ni crear citizen.
- [x] Acotar tipo productor sin aceptar auditor en eventos; conservar pruebas del consumidor y enum histórico SQL.
- [x] Verificar unitarias pertinentes/build/lint; registrar resultados y revisar diff.
- [x] Commit: feat: incorporar rol auditor a la autenticación (#268).

## Tarea #269: rutas y comunicación protegidas

**Interfaces:** guard con identidad actual; cliente interno de origen fijo; token de servicio independiente; error común seguro.
**Criterios:** 2, 3 y 7.

- [x] Implementar módulo backend y errores/correlación antes de guards, autenticación real por manejador y seguridad Swagger.
- [x] Guard actual con lectura de users acotada; comprobar 401/403/503, bajas y tokens antiguos.
- [x] Configurar consultas opcionales y secretos, registrar controladores internos solo al activarlas; mantener salud y consumidor.
- [x] Guard interno en todas las consultas, sin cabeceras libres de rol; cliente con límite temporal/tamaño, no redirecciones ni reintentos.
- [x] Probar activación, tokens ausentes/incorrectos/repetidos, DEV_MODE, datos internos inesperados y errores saneados.
- [x] Documentar configuración aprobada antes del código que concreta el nuevo contrato interno.
- [x] Commit: feat: proteger consultas y comunicación interna de auditoría (#269).

## Tarea #270: listado y detalle

**Interfaces:** filtros comunes de incidencia, actor, acción y fechas; listado por clave y detalle original, cursor AES-GCM v1.
**Criterios:** 4 y 5.

- [x] Parser estricto desde query original en ambos límites HTTP, fechas reales, UUID y normalización canónica.
- [x] Implementar consulta N+1, resumen y detalle mediante modelo existente; comprobar número seguro y receivedAt intacto.
- [x] Crear y validar cursor autenticado ligado a filtros, sin limit; sin offset ni snapshots ficticios.
- [x] Unitarias de empates, filtros combinados, parámetros repetidos/anidados, fechas imposibles, rangos, cursor ajeno/manipulado y página final.
- [x] Documentar contratos/fichas como implementados solo al completarlos.
- [x] Commit: feat: consultar listado y detalle de auditoría (#270).

## Tarea #271: indicadores coherentes

**Interfaces:** total/byAction/series y rango efectivo desde una sentencia agrupada parametrizada.
**Criterios:** 6 y 7.

- [x] Rango UTC 30 días por defecto; ambos extremos o ninguno; límite inclusivo 366.
- [x] Agrupar por acción y período en una sola sentencia; derivar total y cinco acciones desde la misma vista.
- [x] Generar intervalos día/semana lunes/mes, recortar extremos, completar ceros y serializar enteros seguros.
- [x] Probar filtros sobre conjunto completo, bisiesto, cruces de mes/año, semana, extremos parciales y errores sin ceros ficticios.
- [x] Commit: feat: consultar indicadores de actividad de auditoría (#271).

## Tarea #272: documentación y verificación aislada

**Interfaces:** npm run verify:consultas-auditoria desde backend; contrato OpenAPI y catálogo sincronizados.
**Criterios:** 1–8.

- [x] Verificador con proyecto/base separados, PostGIS y audit-db; migración y reaplicación; fixtures v1 conocidos.
- [x] HTTP real: login, admin/auditor/otros roles, no escalada, usuario ausente/inactivo y token antiguo tras cambiar rol; repetir con DEV_MODE.
- [x] HTTP interno: proteger cada método, ausente/incorrecto/repetido; salud conserva acceso; rechazo interno mapea a 503 público.
- [x] HTTP de filtros/cursor: empates, cambio de limit, manipulación, otros filtros, sin eventos, detalle inexistente y tardíos delante/detrás sin duplicados.
- [x] Agregados reales con datos conocidos: ceros, 366/367 días, límites UTC, semanas lunes, recortes y sumas durante nuevas inserciones.
- [x] Fallos reales de servicio/audit-db, límites temporales y recuperación; errores/cabeceras sin datos sensibles.
- [x] Revisar OpenAPI generado, Authorize con DEV_MODE, tres fichas y auth, contratos, ejemplos y guías operativas.
- [x] Ejecutar regresión del consumidor sin modificar sus garantías; conservar volúmenes de pruebas.
- [x] Commit: test: documentar y verificar consultas de auditoría (#272).

## Comprobaciones y procedencia

| Comprobación | Comando / fuente | Resultado real en esta sesión |
| --- | --- | --- |
| Git inicial | git status --short --branch, branch, log y --contains | Asistente: limpio en consumidor, cuatro commits local/origin |
| PRs e issues | GitHub conectado, #292/#293/#295/#296 y #267–#272 | Asistente: tres integradas, consumidor abierto; issues leídas |
| Fetch | git fetch origin | Asistente: bloqueado, getaddrinfo() thread failed to start |
| Base de dependencias | git merge-base --is-ancestor para tres merge SHA | Asistente: los tres ancestros de HEAD |
| Rama | git switch -c feature/consultas-auditoria feature/consumidor-auditoria | Asistente: creada desde ae0de8f |
| Node/pnpm | node --version; Get-Command | Asistente: Node 24.14.0; pnpm fuera de PATH |
| Docker | docker info --format '{{.ServerVersion}}' | Asistente: acceso denegado al motor Docker Desktop Linux |
| Conexiones TCP / instalación | No ejecutadas | Desconocido ahora; no extrapolar EACCES/ENOTFOUND históricos |
| Documentos | git diff --check, comprobación Node de enlaces locales y blancos finales | Asistente: correcto; 15 enlaces locales de spec/plan y fichas audit, validadores/errores equivalentes. Archivos nuevos comprobados explícitamente antes de indexarlos. |
| Backend unitarias/build/lint/tipos | npm test; npm run build; npm run lint; node node_modules/typescript/bin/tsc --noEmit | Asistente: 655 pruebas, build y lint correctos con dos avisos previos; tipos completos bloqueados por TS2352 previo de geocodificación, producción compila |
| audit-service unitarias/build/lint/tipos | npm test; npm run build; npm run lint; npm run typecheck | Asistente: 252 pruebas, build, lint y tipos correctos |
| Prisma | validate en ambos con --config prisma7.config.ts | Asistente: ambos esquemas válidos |
| Compose | config con/sin perfil audit y compose de consultas | Asistente: correcto, incluido healthcheck TCP aislado |
| Integración nueva | backend: npm run verify:consultas-auditoria | Artina: quinto recorrido completo correcto; cuatro previos incompletos documentados. Asistente bloqueado por Docker/TCP |
| Consumidor | audit-service: npm run verify:consumidor | Artina: regresión real nueva completa y correcta; 194 unitarias originales pasan dentro de las 252. Asistente bloqueado por Docker |

Si fetch sigue bloqueado, Artina puede ejecutar desde raíz del repositorio `git fetch origin`. Si Docker sigue bloqueado tras implementar el verificador, pedir su ejecución concreta desde terminal de Artina y continuar comprobaciones independientes. No presentar una verificación bloqueada como correcta.

## Confirmación de implementación

- Estado: implementado; pruebas unitarias, compilación y verificaciones reales completadas. Permanece pendiente el chequeo global de tipos backend por TS2352 previo de una prueba de geocodificación, fuera del alcance.
- Fecha: 2026-12-13.
- Resultado: rol auditor y cuenta controlada; JWT/roles actuales, secreto interno, listado/detalle, cursor AES-GCM, agregados consistentes, cobertura desconocida null, OpenAPI/catálogo, privacidad y verificador aislado entregados. Cinco commits previstos, uno por #268–#272; sin push ni PR.
- Aprobación de Artina: «adelante», 2026-12-13.
- Criterios 1–8: implementados y cubiertos por unitarias y verificación real nueva de Artina; se conservan los intentos parciales como antecedentes, sin confundirlos con recorridos completos.
- Desviaciones: fetch impedido por red; base contrastada con SHA actual de PR #296 y commits locales. Docker impedido por permisos. Sin otros bloqueos probados.
- Entrega final posterior: título y descripción detallada de PR hacia dev, dependencia #296 según estado actual y comandos de push para Artina; no ejecutar push ni crear PR.

### Evidencia nueva de preparación y #268

- Artina aprobó ambos documentos el 2026-12-13 con «adelante». GitHub vuelve a confirmar #296 abierta en ae0de8f; fetch repite fallo de resolución de red.
- Asistente, baseline antes de cambios de código: backend 564 pruebas, build y lint correctos con dos avisos existentes (logSpy sin uso y spread de DTO). audit-service 194 pruebas, build y lint correctos. npm scripts reutilizan herramientas ya instaladas; no se instalaron dependencias. Vitest instalado: backend 4.1.11, audit-service 4.1.12; Prisma 7.10.1 observado al generar.
- Context7 no está disponible en las herramientas. Consultadas fuentes oficiales: https://www.postgresql.org/docs/16/sql-altertype.html , https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions y https://nodejs.org/docs/latest-v24.x/api/crypto.html . Se conserva API Prisma v7; no usar documentación de las APIs ORM posteriores como si fuera Prisma Client 7.

- #268, asistente: 141 pruebas focalizadas correctas (auth, dev-seed y outbox); build correcto y lint sin errores, mismos dos avisos. `node node_modules/typescript/bin/tsc --noEmit` encuentra error previo en test/incidents/services/geocodificacion-inversa.service.spec.ts:107 (conversión de tupla vacía a [URL, RequestInit]); no se modifica ese archivo ajeno. Migración real/reaplicación y HTTP pendientes del verificador aislado #272.

### #269: seguridad implementada

- Asistente: 24 pruebas focalizadas backend y 9 audit-service correctas; build y lint en ambos correctos, dos avisos previos backend. Consultas internas todavía responden 503 tras autenticación hasta #270/#271; validación del cuerpo correcto del cliente se completa con sus contratos en esas tareas.
- Identidad usa pool dedicado de máximo 2 conexiones con connectionTimeoutMillis/query_timeout/statement_timeout=1000 ms, no una transacción sobre el pool compartido. Adquisición y ejecución están limitadas separadamente (~2 s nominales). Cambio documentado en spec antes de continuar; evita espera sin límite del adaptador sin alterar escrituras.
- Configuración opcional conserva verificadores anteriores sin secretos nuevos. Sin credenciales reales, redirecciones ni reintentos; límite total HTTP de 3000 ms y respuesta de 1 MiB. HTTP local requiere aceptación explícita.
- HTTP y fallos reales de seguridad quedan pendientes para #272 por Docker inaccesible.

### #270: listado y detalle implementados

- Asistente: 59 pruebas focalizadas backend y 43 audit-service correctas. Build correcto en ambos; lint de audit-service limpio. Lint backend detectó avisos nuevos de validación que se corrigieron mediante estrechamiento explícito de strings y Array.from para puntos de código; permanecen dos previos.
- Query estricta en ambos límites HTTP, UTC real, cursor AES-GCM versionado con nonce nuevo, N+1/predicado estricto y filtros canónicos sin limit. Modelo y receivedAt intactos, BigInt comprobado y serializado como número seguro.
- Cliente valida formas exactas de listado y detalle antes de devolverlos, incluyendo ausencia de campos externos. HTTP real y empates/tardíos sobre PostgreSQL pendientes del verificador #272.

### #271: indicadores implementados

- Asistente: 56 pruebas focalizadas audit-service y 59 backend correctas antes del último caso adicional de coherencia del proxy. Build y lint de ambos correctos, mismos dos avisos backend.
- Una sentencia SQL parametrizada agrupa acción/período UTC; total, cinco acciones y serie se derivan de esas mismas filas, sin consultar por página ni traer eventos completos. Pruebas de 366/367 días, bisiesto, extremos de semana/mes, ceros, año 9999 y desbordamiento de enteros.
- Cliente comprueba rango, tipos, intervalos contiguos y coherencia de sumas; fallos siguen siendo 503. Verificación SQL/HTTP real y concurrencia pendiente en #272.

### #272: comprobaciones del asistente y recorrido parcial de Artina

- Asistente: suite completa backend de 640 pruebas correcta antes de añadir las tres pruebas nuevas del filtro de errores; suite focalizada posterior de 64 correcta. Suite completa audit-service de 250 pruebas correcta (incluye las 194 del consumidor). Build y lint de ambos correctos; audit-service typecheck y Prisma validate correctos. Backend typecheck completo sigue detectando solo TS2352 previo en geocodificacion-inversa.service.spec.ts:107; producción compila.
- Asistente: Prisma validate backend correcto; Compose config con y sin perfil audit y compose aislado de consultas correctos. Node --check del verificador, equivalencia de validadores/errores entre componentes y 15 enlaces locales correctos. Sin nuevas dependencias ni lockfiles modificados.
- Asistente: verify:consumidor y verificador de consultas bloqueados por acceso denegado al motor Docker. Comprobación TCP local nueva: EACCES; no presentar las comprobaciones HTTP/SQL como ejecutadas por el asistente.
- Artina ejecutó npm run verify:consultas-auditoria en proyecto urbanpulse-consultas-70739857ca1a, base consultas_80569bbac90149f2b2540677576f8506. Confirmó migraciones antiguas, incorporación aditiva del rol, reaplicación sin pendientes en ambas bases, login/me auditor, registro público sin escalada y permisos actuales con DEV_MODE, bajas, inexistente y tokens antiguos. Se conservaron volúmenes al retirar contenedores.
- Ese recorrido falló en cabecera Authorization repetida (400 en vez de 401): el verificador construía headers como array sin Host, por lo que HTTP/1.1 lo rechazaba antes del guard. Se añadió Host explícito conservando la exigencia de 401; el asistente comprobó la cabecera generada por Node con/sin Host sin imprimir tokens reales. No cambia código de producción por ese ajuste. Resto del recorrido pendiente; repetición solicitada a Artina.

- Segundo recorrido de Artina: urbanpulse-consultas-cc204bc3f7b2, base consultas_0b52034df2634629aec121b78c1618cb. Falló antes de migrar con P1001 en puerto 57607, después de salud interna y CREATE DATABASE. No confirma el arreglo de cabecera ni casos posteriores. Se añadió espera acotada de SELECT 1 real desde host a ambas bases publicadas, reconsultando puertos, antes de migraciones. No se reintentan migraciones fallidas ni se cambian bases habituales.
- Verificación de compatibilidad CLI del asistente: docker compose start no admite --wait en la versión instalada; recuperación del verificador usa ahora up -d --wait --wait-timeout 60. Se mantiene la comprobación de puertos tras arrancar.
- Prueba adicional del asistente: módulo audit-service habilitado/deshabilitado resuelve proveedores sin conexiones externas (2 pruebas correctas); no requiere secretos con consultas desactivadas ni altera consumidor.

- Tercer recorrido de Artina: urbanpulse-consultas-7ee03d8aa461, base consultas_76f0b1f51bbd4216a2e3da5c3c7e4eef. Espera SQL, migraciones y permisos correctos; autenticación interna válida/ausente/incorrecta y duplicada superadas. Falló al exigir erróneamente el cuerpo público de auditoría a la ruta deliberadamente inexistente /audit/events del servicio interno. Se corrigió el ámbito de esa aserción: los errores de rutas públicas reales y las rutas internas protegidas conservan la exigencia del cuerpo común; una ruta no registrada devuelve 404 general. No cambia producción.

- Comprobación final nueva del asistente: backend 643 pruebas completas correctas; audit-service 252 completas correctas. Build y lint de ambos correctos (solo dos avisos previos backend); typecheck audit-service correcto. Ninguna dependencia nueva instalada. Las pruebas nuevas de módulo no abren conexiones externas.

- Cuarto recorrido de Artina: urbanpulse-consultas-1d8c2132c546, base prevista consultas_adb761ced9024ce48b468ba83d843ee5. Falló en CREATE DATABASE con «database system is shutting down», antes de migrar o consultar. Evidencia de salud prematura durante servidor temporal de inicialización: compose aislado pasa ahora -h 127.0.0.1 a pg_isready y espera SELECT 1 real desde host sobre consultas_check antes de CREATE DATABASE; después comprueba también las nuevas bases. Sin cambios en producción ni reintentos ciegos de DDL.

- Quinto recorrido de Artina completo y correcto: urbanpulse-consultas-ec4e42c6abe7, bases consultas_423729cead6344c3b3bc14b885f421f5. Verifica migración/reaplicación, login/registro/roles actuales/DEV_MODE, las tres rutas internas, filtros/detalle, cursor y tardíos sin duplicados, agregados conocidos y coherentes con inserción concurrente, timeout HTTP real, cuerpo excesivo/redirección/respuesta inválida, bloqueos SQL reales y recuperación al liberar, credenciales incorrectas, consultas desactivadas, caída real del servicio y de ambas bases.
- En ese recorrido cambian los puertos dinámicos de ambas bases tras detener/arrancar. El verificador los vuelve a consultar y recrea explícitamente clientes/servicios afectados; no acredita reconexión automática de un proceso con un puerto nuevo. Sí acredita recuperación de los mismos procesos tras liberar bloqueos SQL. Sin volúmenes borrados, carga, cloud ni #279.
- Revisión final de privacidad: SDK @nestjs/observe 0.3.7 instalado captura originalUrl. Se excluyen únicamente /audit y subrutas mediante http.ignore, manteniendo el logger HTTP seguro. Tipos/código local y documentación oficial https://www.observe.nestjs.com/documentation/sdk consultados; decisión registrada en spec antes del código. No se conectó telemetría real ni se cambió su política general. Regresión del consumidor solicitada a Artina.

### Cierre de #272

- Artina ejecutó de nuevo verify:consumidor en urbanpulse-consumidor-f37dcd47db, base consumidor_f37dcd47db694f5f90af86838b3c4193: recorrido completo correcto. Incluye migración/reaplicación con fila previa, protección de solo adición, ocho inserciones concurrentes, conflictos/huecos, dos procesos, SIGKILL tras commit/antes de ack, caída de audit-db, tres reintentos reales 1/5/30, agotamiento, traslados sin destino o confirmación oculta, corte real de socket, CLI sobre más de 100 entregas, límite de reenvío y persistencia de principal/retry/failed tras reinicio RabbitMQ. Cuatro casos inciertos comprobados. Esta es evidencia NUEVA de regresión de #267; no reutiliza la ejecución histórica #262. Volúmenes conservados.
- Asistente, después del ajuste de privacidad: 76 pruebas focalizadas y 655 pruebas completas backend correctas; build y lint correctos con dos avisos previos. audit-service mantiene 252 pruebas completas, build/lint/typecheck correctos. La política http.ignore se contrastó también con el código instalado del SDK (omisión de snapshots/proveedores instrumentados); no se conectó un colector externo ni se ejecutó el AppModule con Observe en la integración aislada.
- No se ejecutó carga, recorrido #279 ni despliegue cloud; HTTP de Compose sigue siendo excepción local explícita, no transporte confidencial. La cobertura global permanece desconocida. Las recuperaciones con puerto dinámico nuevo recrearon procesos de prueba explícitamente; las recuperaciones tras bloqueo SQL no.
- Fetch sigue bloqueado en el asistente; GitHub confirma #296 abierta en ae0de8f en la última comprobación. La rama conserva dependencia. Integrar primero #296 y revisar después el diff de esta rama contra dev.

| Criterio | Evidencia final | Resultado |
| --- | --- | --- |
| 1. Rol lector/registro/migración | Unitarias auth/seed/permisos, migración y login/me/registro HTTP reales | Cumplido |
| 2. JWT/rol vigente/DEV_MODE | Recorrido de permisos reales con baja, eliminación y token antiguo | Cumplido |
| 3. Autenticación interna y fallos | Tres métodos con secretos ausentes/incorrectos/repetidos, fallos HTTP/SQL/servicio y bases reales | Cumplido |
| 4. Filtros y detalle | Unitarias y HTTP de intersección, fechas UTC, vacío, UUID, resumen y evento original | Cumplido |
| 5. Cursor y tardíos | AES-GCM, manipulación/otros filtros, empates y recorrido real sin duplicados al variar limit | Cumplido |
| 6. Agregados | Datos conocidos, 366/367 días, ceros, granularidades y sumas bajo inserciones concurrentes | Cumplido |
| 7. Cobertura/indisponibilidad | null/eventual y errores 503 reales sin vacíos ficticios | Cumplido |
| 8. Documentación/regresión | OpenAPI generado, catálogo/guías/ejemplos, 252 unitarias y verify:consumidor nuevo | Cumplido con límites descritos |

## Entrega prevista hacia dev

Desde la raíz del repositorio, Artina puede ejecutar:

```bash
git push -u origin feature/consultas-auditoria
```

Abrir en GitHub con base dev y compare feature/consultas-auditoria. Título: `feat: exponer consultas de auditoría con control de acceso (#267)`. No integrar antes de #296; mientras siga abierta, el diff hacia dev incluye también sus cambios.

### Descripción propuesta de PR

Implementa historial, detalle e indicadores de auditoría a través del backend, exclusivos para admin y auditor activos.

- #268: añade auditor mediante migración aditiva, actualiza tipos/respuestas y prepara cuenta de desarrollo con activación/contraseña explícitas. Registro público sigue creando civic; actores históricos v1 no se amplían.
- #269: exige JWT real y rol actual en DB, también con DEV_MODE; autentica las tres consultas internas con token independiente, limita conexión/SQL/HTTP/tamaño y sanea errores. Salud y autenticación de escrituras conservan su comportamiento.
- #270: añade GET /audit/events y GET /audit/events/:eventId, filtros estrictos por intersección, fechas UTC, listado resumido, detalle original con receivedAt y cursor AES-GCM ligado a filtros. Orden por occurredAt/eventId, sin offset; cambiar limit permitido y entregas tardías documentadas.
- #271: añade GET /audit/statistics con total, cinco acciones y serie UTC diaria/semanal/mensual, ceros y extremos recortados. Rango máximo 366 días; una sentencia da una vista consistente.
- #272: documenta OpenAPI/catálogo/operación, añade verificador aislado de consultas y protege filtros/cursores frente a captura HTTP automática. coverageStartedAt permanece null y consistency eventual.

Validación del asistente: 655 pruebas backend y 252 audit-service, build y lint correctos; tipos audit-service, ambos esquemas Prisma, configuraciones Compose, sintaxis y enlaces correctos. Backend conserva dos avisos de lint y TS2352 previo en una prueba de geocodificación al ejecutar el chequeo global de tipos; producción compila.

Validación real nueva de Artina: verify:consultas-auditoria completo (migración, permisos, filtros/cursor/tardíos, estadísticas concurrentes, fallos HTTP/SQL y recuperación) y verify:consumidor completo (concurrencia, reentregas, reintentos, fallos/reenvío y persistencia). Proyectos/bases separados, volúmenes conservados. Los reinicios con cambio de puerto recrean explícitamente los clientes/procesos de prueba.

Depende de #296, todavía abierta en la última comprobación; integrar primero. Sin frontend #273, carga, despliegue cloud ni recorrido completo #279. No se conectó telemetría real, no se importó historial anterior y no se garantiza exactamente una vez.

Closes #267
Closes #268
Closes #269
Closes #270
Closes #271
Closes #272
