# 2026-12-13 - Plan: consultas de auditoría con control de acceso

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, versión exacta no expuesta.
- Objetivo: historial, detalle e indicadores por backend, solo para admin/auditor activos.
- Arquitectura: backend autentica al usuario y al servicio; audit-service consulta su base independiente.
- Herramientas: Node observado 24.14.0; pnpm 10.34.8 requerido, usar npx --yes pnpm@10.34.8 si es necesario; NestJS 12, Prisma 7.10.1, TypeScript 6 y Vitest 4 según manifests. Versiones instaladas por confirmar antes de código.
- Especificación: [spec.md](spec.md).
- Rama: feature/consultas-auditoria desde ae0de8f, conservando dependencia de #296.
- Estado: aprobado por Artina el 2026-12-13 («adelante»); implementación en curso.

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
- [ ] Confirmar versiones instaladas y documentación oficial/Context7 de las APIs a usar.
- [ ] Baseline nuevo de unitarias/build/lint en ambos componentes tras aprobación; registrar problemas previos.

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

- [ ] Verificador con proyecto/base separados, PostGIS y audit-db; migración y reaplicación; fixtures v1 conocidos.
- [ ] HTTP real: login, admin/auditor/otros roles, no escalada, usuario ausente/inactivo y token antiguo tras cambiar rol; repetir con DEV_MODE.
- [ ] HTTP interno: proteger cada método, ausente/incorrecto/repetido; salud conserva acceso; rechazo interno mapea a 503 público.
- [ ] HTTP de filtros/cursor: empates, cambio de limit, manipulación, otros filtros, sin eventos, detalle inexistente y tardíos delante/detrás sin duplicados.
- [ ] Agregados reales con datos conocidos: ceros, 366/367 días, límites UTC, semanas lunes, recortes y sumas durante nuevas inserciones.
- [ ] Fallos reales de servicio/audit-db, límites temporales y recuperación; errores/cabeceras sin datos sensibles.
- [ ] Revisar OpenAPI generado, Authorize con DEV_MODE, tres fichas y auth, contratos, ejemplos y guías operativas.
- [ ] Ejecutar regresión del consumidor sin modificar sus garantías; conservar volúmenes de pruebas.
- [ ] Commit: test: documentar y verificar consultas de auditoría (#272).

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
| Documentos | git diff --check, comprobación Node de enlaces locales y blancos finales | Asistente: correcto; 8 enlaces locales válidos entre ambos documentos, sin blancos finales. Los archivos nuevos también se comprobaron explícitamente, pues aún no están en el índice Git. |
| Backend unitarias/build/lint/tipos | pnpm test; pnpm run build; pnpm run lint; pnpm exec tsc --noEmit | Pendiente de aprobación e implementación |
| audit-service unitarias/build/lint/tipos | pnpm test; pnpm run build; pnpm run lint; pnpm run typecheck | Pendiente de aprobación e implementación |
| Prisma | validate en ambos con --config prisma7.config.ts | Pendiente |
| Compose | config con/sin perfil audit y compose de consultas | Pendiente |
| Integración nueva | backend: npm run verify:consultas-auditoria | Pendiente de crear; Docker bloqueado actualmente |
| Consumidor | audit-service: npm run verify:consumidor | Pendiente de regresión; los resultados de #262 son históricos |

Si fetch sigue bloqueado, Artina puede ejecutar desde raíz del repositorio `git fetch origin`. Si Docker sigue bloqueado tras implementar el verificador, pedir su ejecución concreta desde terminal de Artina y continuar comprobaciones independientes. No presentar una verificación bloqueada como correcta.

## Confirmación de implementación

- Estado: pendiente; solo spec y plan nuevos, sin cambios de código ni commits.
- Fecha: 2026-12-13.
- Resultado preparado: contrato propuesto, decisiones de seguridad/cursor/cobertura y plan por subissue.
- Aprobación de Artina: «adelante», 2026-12-13.
- Criterios 1–8: pendientes de implementar y verificar; no se atribuyen resultados previos a esta issue.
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
