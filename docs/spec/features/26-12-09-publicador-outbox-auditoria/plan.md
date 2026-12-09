# 2026-12-09 - Plan de implementación: publicar los eventos pendientes en RabbitMQ

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, variante exacta no disponible.
- Objetivo: enviar pendientes a RabbitMQ con confirmación y enrutamiento, recuperación y conservación del evento original.
- Arquitectura: transporte AMQP y trabajador interno en `AuditoriaModule`, reserva temporal persistida en PostgreSQL y configuración compartida de Compose.
- Herramientas: NestJS 12, Prisma 7.10.1, TypeScript estricto/ESM, Vitest 4, pnpm 10.34.8 y RabbitMQ 4; añadir amqplib y tipos después de aprobar el diseño.
- Especificación: [spec.md](spec.md).
- Rama: `feature/publicador-outbox-auditoria`, desde `a7a36a9` de `feature/outbox-auditoria`.
- Estado: spec/plan aprobados por Artina el 2026-12-09; implementación en curso.

## Restricciones y dependencias

- Una PR hacia `dev` para #257; inicialmente un commit por subissue. Los documentos aprobados se incluyen en #258 y se actualizan con cada entrega. No hacer push ni abrir PR.
- PR #292 (#246) y PR #293 (#251) abiertas, no integradas, consultadas el 2026-12-09. Mantener sus dependencias; integrar en ese orden antes de #257. Revisar la base si se usa squash, sin reescribir historia por anticipado.
- Programar/documentar en español, sin any, imports relativos .js y tipos Prisma generados. No modificar el flujo de negocio ni sus permisos aprobados.
- No tocar `.env` reales, bases habituales, volúmenes existentes, frontend ni consumidor de audit-service.
- Instalar únicamente dependencias necesarias con pnpm y mantener pnpm-lock.yaml; usar `npx --yes pnpm@10.34.8` si no existe el ejecutable. No generar package-lock.json. Si el entorno bloquea la instalación, pedir el comando concreto a Artina y continuar el trabajo independiente.
- Verificación real de #261 autorizada por esta petición; proyecto Compose y datos aislados. Todas las llamadas automatizadas `docker compose exec/run` llevan `-T`; nunca `down -v`.
- No presentar los resultados anteriores (511 pruebas y verify:outbox) como comprobaciones ejecutadas en esta entrega.

## Preparación

- [x] Leer AGENTS.md raíz/backend, CONTRIBUTING.md, #257 y #258–#261 y dependencias #246/#251.
- [x] Comprobar PRs #292/#293 y sus bases/puntas mediante GitHub; comprobar árbol inicialmente limpio y punta local a7a36a9 coincidente con remoto.
- [x] Leer diseño, ADR 0011, contratos, spec/plan de outbox y plantillas del backend; revisar productor, módulo, esquema, arranque, dependencias, Compose y ejemplos.
- [x] Determinar alcance: backend e infraestructura compartida; documentos juntos en docs/spec/features/26-12-09-publicador-outbox-auditoria/.
- [x] Consultar documentación oficial de RabbitMQ, amqplib y PostgreSQL; Context7 no está disponible en las herramientas de esta sesión.
- [x] Crear rama local desde feature/outbox-auditoria conservando dependencias.
- [x] Recibir visto bueno de Artina al spec y al plan.
- [x] Confirmar versiones exactas: amqplib 0.10.9 y @types/amqplib 0.10.8, instaladas por Artina con pnpm. Revisadas API oficial y fuentes/tipos locales, incluidos callback de confirms y paso de AbortSignal al socket Node.
- [x] Baseline del asistente: 36 suites/511 pruebas, build y lint correctos con dos avisos heredados. Scripts con npm, sin instalación ni lockfile npm.

## Mapa de archivos previsto

Rutas desde la raíz; ajustar nombres concretos sin ampliar el alcance.

| Archivo o carpeta | Responsabilidad |
| --- | --- |
| backend/package.json y backend/pnpm-lock.yaml | Cliente AMQP/tipos y comando de verificación |
| backend/src/auditoria/auditoria.module.ts | Registrar transporte y trabajador, reutilizando Prisma/configuración |
| backend/src/auditoria/services/conexion-rabbitmq.service.ts | Conexión, topología, confirmaciones, retornos y cierre acotado |
| backend/src/auditoria/services/publicador-outbox.service.ts | Reserva, envío, marcado condicionado y recuperación |
| backend/src/auditoria/configuracion/ y types/ si se necesitan | Configuración validada y tipos mínimos de resultado/error |
| backend/prisma/schema.prisma y nueva migración | Metadatos de reintento/reserva, índices y restricciones aditivas |
| backend/test/auditoria/ | Unitarias de transporte, trabajador y configuración; adaptar dobles afectados |
| backend/scripts/verificar-publicador.mjs y backend/test/auditoria/publicador/compose.yml | Recorrido real aislado con PostGIS y RabbitMQ |
| docker-compose.yml, .env.example y backend/.env.example | Activación explícita y URL de broker adecuada al entorno, sin depends_on nuevo |
| docs/auditoria/contratos.md | Topología/transporte y estado real del productor; consumidor sigue pendiente |
| backend/README.md y docs/development.md o docs/deployment.md según contenido vigente | Arranque, migración, desactivación y verificación reproducible |
| Esta carpeta | Spec y seguimiento de tareas, resultados y cierre en el plan |

No se requieren fichas nuevas del catálogo HTTP: esta issue no cambia rutas ni contratos HTTP.

## #258: conexión y topología de RabbitMQ

Commit previsto: `feat: configurar conexión y topología rabbitmq de auditoría (#258)`.

**Interfaces:** transporte con publicar(evento almacenado) y cierre, resultado confirmado/enrutado o error seguro; configuración independiente de DEV_MODE.

**Criterios:** 1, 2, 4 y 8 del spec.

- [x] Añadir dependencias compatibles con Node 22/ESM y documentar sus versiones exactas.
- [x] Validar activación y URL; desactivado no conecta. Broker inaccesible no bloquea bootstrap.
- [x] Declarar exchange direct, cola durable y binding, sin TTL ni descarte; usar persistent y mandatory.
- [x] Gestionar ack, return antes de ack, nack, error/cierre, timeout y presión del búfer sin confundirlos con éxito.
- [x] Acotar conexión/topología y cerrar recursos tardíos/cancelados, con listeners de error y cierre seguros.
- [x] Añadir unitarias relevantes y comprobar inyección; actualizar ejemplos, Compose y contrato de transporte.
- [x] Incluir spec/plan aprobados, revisar diff y registrar resultados antes del commit.

## #259: publicador de la outbox

Commit previsto: `feat: publicar pendientes de outbox con reservas coordinadas (#259)`.

**Interfaces:** reserva atómica de una fila con token, envío fuera de SQL y finalización condicionada al propietario vigente.

**Criterios:** 2, 3, 4, 5 y 7 del spec.

- [x] Añadir campos de reserva/reintento con migración aditiva, defaults, índices y restricciones; regenerar cliente.
- [x] Seleccionar pendiente elegible con SQL parametrizado/FOR UPDATE SKIP LOCKED y reloj SQL, reservarlo y cerrar transacción antes del envío.
- [x] Enviar únicamente evento almacenado; conservar UUID, versión, fecha y correlación; no tocar Incident ni historiales.
- [x] Marcar fechaPublicacion solo con confirmación sin retorno y token/reserva vigentes. No marcar al recibir publish=true ni al drenar búfer.
- [x] Arrancar trabajador en segundo plano solo si está habilitado; un envío simultáneo por instancia y sin ciclos superpuestos.
- [x] Probar ausencia de trabajo, reserva ocupada/caducada, token obsoleto, error SQL y no modificación del cuerpo/identidad.
- [x] Registrar comprobaciones y revisar diff antes del commit.

## #260: reintentos y recuperación

Commit previsto: `feat: recuperar publicaciones pendientes con espera creciente (#260)`.

**Interfaces:** fallo seguro con próxima fecha persistida, reconexión y cierre del trabajador.

**Criterios:** 1, 4, 5, 6 y 8 del spec.

- [x] Persistir intento/fecha antes de publicar; espera exponencial acotada con variación y contador saturado, sin máximo de entregas.
- [x] Ante fallo, liberar solo reserva propia y conservar pendiente; error SQL deja recuperación por caducidad.
- [x] Reconectar/redeclarar topología, sin errores no controlados ni bucle en caliente; tratar credenciales/topología incompatibles como indisponibilidad recuperable.
- [x] Recuperar pendientes/reservas caducadas tras reinicio; evitar que una fila fallida bloquee otras.
- [x] Cerrar temporizadores y recursos con espera acotada; ignorar callbacks tardíos de intentos invalidados.
- [x] Probar reloj, espera creciente/tope, reinicio, confirmación perdida, marcado SQL fallido y cierre durante envío.
- [x] Registrar comprobaciones y revisar diff antes del commit.

## #261: fallos reales de publicación

Commit previsto: `test: verificar fallos y recuperación del publicador rabbitmq (#261)`.

**Interfaces:** comando reproducible `npm run verify:publicador` desde backend/, con datos y servicios aislados.

**Criterios:** 1–8 del spec.

- [ ] Crear proyecto Compose de prueba con PostGIS, RabbitMQ, puertos dinámicos y almacenamiento independiente; base nueva por ejecución. Conservar volúmenes al terminar.
- [ ] Probar migración sobre filas pendientes previas y reaplicación sin alterar sus eventos.
- [ ] Ejecutar dos trabajadores reales y verificar reservas, marcado y contenido recibido.
- [ ] Verificar arranque sin broker y escritura de negocio/outbox con servicios reales; recuperar al volver el broker.
- [ ] Quitar binding de prueba: demostrar return seguido de ack, fila pendiente y recuperación con binding restaurado.
- [ ] Ocultar confirmación recibida con punto controlado de prueba; demostrar pendiente y posterior entrega del mismo UUID/cuerpo. Distinguir esta simulación de una pérdida real de red.
- [ ] Probar cierre de canal en vuelo, caída de trabajador/reserva y fallo SQL tras aceptación, con recuperación y posible duplicado.
- [ ] Reiniciar broker y verificar persistencia de un mensaje confirmado aún no consumido.
- [ ] Ejecutar comprobaciones finales y documentar qué ejecutó el asistente y qué ejecutó Artina. Si Docker sigue bloqueado, proporcionar el comando concreto y mantener pendiente la evidencia necesaria.
- [ ] Cerrar criterios, revisar cambios frente a a7a36a9 y preparar título/descripción detallada de PR hacia dev, sin push/PR.

## Comprobaciones y resultados

Los comandos del backend parten de backend/. Usar `npx --yes pnpm@10.34.8` en lugar de pnpm cuando sea necesario.

| Comprobación | Comando o evidencia | Resultado real de esta sesión |
| --- | --- | --- |
| Estado inicial | git status --short y git branch -vv | Árbol limpio; outbox en a7a36a9, infraestructura en 0b0a785, dev local en 9fbbc59 |
| GitHub | Issues y metadatos de PRs mediante conector | #257–#261 abiertas; #292/#293 abiertas y merged=false; bases/puntas verificadas |
| Fetch remoto | git fetch origin | Bloqueado: getaddrinfo() thread failed to start; no se actualizaron referencias locales |
| Herramientas | node --version y npm --version | Node 24.14.0, npm 11.9.0; pnpm no está en PATH |
| pnpm alternativo | npx --yes pnpm@10.34.8 --version | Bloqueado: ENOTFOUND al resolver registry.npmjs.org; no se instalaron dependencias |
| Docker | docker version --format '{{.Server.Version}}' | Motor inaccesible: no existe la tubería dockerDesktopLinuxEngine en esta ejecución |
| Baseline | pnpm test / run build / run lint | Pendiente tras aprobación; las 511 pruebas anteriores no cuentan como ejecución nueva |
| Unitarias finales | pnpm test | Pendiente |
| Compilación | pnpm run build | Pendiente |
| Lint | pnpm run lint | Pendiente; comparar avisos con baseline |
| Tipos | pnpm exec tsc --noEmit | Pendiente |
| Prisma | pnpm exec prisma validate --config prisma7.config.ts | Pendiente |
| Compose | Validación con/sin perfil audit y Compose de prueba | Pendiente |
| Verificador real | npm run verify:publicador | Pendiente de implementación y motor accesible; no ejecutado por Artina todavía |
| Documentos | Rutas/enlaces, marcadores y git diff --check | Enlaces locales y ausencia de marcadores comprobados; diff y espacios comprobados antes de entregar para revisión |

### Avance #258

Conexión/canal de confirmaciones, topología durable, publicación mandatory/persistente, correlación original y exclusión mutua de envíos implementados. Return prevalece sobre ack; nack, cierre y timeout invalidan la sesión. AbortSignal cancela el socket y las aperturas tardías. Configuración desactivada por defecto, ejemplos y Compose actualizados sin dependencia de arranque. Nest habilita sus hooks de cierre.

El asistente ejecutó dos suites focalizadas: 29 pruebas correctas (incluyen registrador existente y nuevo transporte). Build y lint correctos, con los dos avisos heredados. Artina instaló las dos dependencias y actualizó el lockfile con pnpm; el aviso de peer TypeScript de vite-tsconfig-paths ya corresponde a herramientas existentes. No se conectó un broker real.

### Avance #259

Migración aditiva y campos de reserva/reintento implementados; selección con un statement SQL parametrizado y SKIP LOCKED, publicación fuera de SQL y marcado protegido por token y caducidad. Trabajador opcional en segundo plano, sin modificar negocio ni evento. Cuatro suites focalizadas y 49 pruebas correctas; build, lint, tipos y esquema correctos. Dos avisos previos de lint. La primera prueba de inyección detectó que el módulo de Prisma necesitaba sustituir también DbSyncService en el doble; corregido sin conectar una base. Migración real pendiente del verificador aislado.

### Avance #260

Espera exponencial de 1–60 segundos con variación acotada; contador saturado y próxima fecha persistidos al reservar, con margen de reserva más espera para recuperación tras caída. Fallo confirmado aplaza desde el reloj SQL y solo libera su propio token vigente. Reconexión con espera creciente, avance entre filas y cierre acotado, incluido SQL bloqueado. Cuatro suites/54 pruebas correctas; build y lint correctos con dos avisos heredados. Recuperación real y duplicados pendientes del verificador de #261.

## Confirmación de implementación

- Estado final: pendiente; solo spec y plan preparados para revisión.
- Fecha de revisión: 2026-12-09.
- Resultado entregado: propuesta de diseño y ejecución; no hay código ni migración de #257 implementados.
- Criterios 1–8: pendientes de implementación y evidencia.
- Decisiones y desviaciones: alcance incluye configuración compartida, por lo que ambos documentos están en la raíz. No se divide ninguna subissue por ahora.
- Limitaciones: fetch de terminal bloqueado y motor Docker inaccesible. Los resultados de la issue anterior son contexto, no evidencia nueva. Consumidor, consultas y dashboard permanecen fuera del alcance.
