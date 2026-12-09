# 2026-12-09 - Plan de implementación: publicar los eventos pendientes en RabbitMQ

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, variante exacta no disponible.
- Objetivo: enviar pendientes a RabbitMQ con confirmación y enrutamiento, recuperación y conservación del evento original.
- Arquitectura: transporte AMQP y trabajador interno en `AuditoriaModule`, reserva temporal persistida en PostgreSQL y configuración compartida de Compose.
- Herramientas: NestJS 12, Prisma 7.10.1, TypeScript estricto/ESM, Vitest 4, pnpm 10.34.8 y RabbitMQ 4; añadir amqplib y tipos después de aprobar el diseño.
- Especificación: [spec.md](spec.md).
- Rama: `feature/publicador-outbox-auditoria`, desde `a7a36a9` de `feature/outbox-auditoria`.
- Estado: spec/plan aprobados por Artina; implementado y verificado el 2026-12-09 para #257 y #258–#261.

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

- [x] Crear proyecto Compose de prueba con PostGIS, RabbitMQ, puertos dinámicos y almacenamiento independiente; base nueva por ejecución. Conservar volúmenes al terminar.
- [x] Probar migración sobre filas pendientes previas y reaplicación sin alterar sus eventos.
- [x] Ejecutar dos trabajadores reales y verificar reservas, marcado y contenido recibido.
- [x] Verificar arranque sin broker y escritura de negocio/outbox con servicios reales; recuperar al volver el broker.
- [x] Quitar binding de prueba: demostrar return seguido de ack, fila pendiente y recuperación con binding restaurado.
- [x] Ocultar confirmación recibida con punto controlado de prueba; demostrar pendiente y posterior entrega del mismo UUID/cuerpo. Distinguir esta simulación de una pérdida real de red.
- [x] Probar cierre de canal en vuelo, caída de trabajador/reserva y fallo SQL tras aceptación, con recuperación y posible duplicado.
- [x] Reiniciar broker y verificar persistencia de un mensaje confirmado aún no consumido.
- [x] Ejecutar comprobaciones finales y documentar qué ejecutó el asistente y qué ejecutó Artina. Si Docker sigue bloqueado, proporcionar el comando concreto y mantener pendiente la evidencia necesaria.
- [x] Cerrar criterios, revisar cambios frente a a7a36a9 y preparar título/descripción detallada de PR hacia dev, sin push/PR.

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
| Baseline | npm test / run build / run lint | Nueva ejecución del asistente: 36 suites/511 pruebas; build y lint correctos con dos avisos heredados |
| Unitarias finales | npm test | 38 suites/549 pruebas correctas, ejecutadas por el asistente tras #260 |
| Compilación | npm run build | Correcta, ejecutada por el asistente; Artina también compila en verify:publicador |
| Lint | npm run lint | Sin errores; mismos avisos de dev-seed y spread de AuthService |
| Tipos | node node_modules/typescript/bin/tsc --noEmit | Correctos, ejecutados por el asistente |
| Prisma | node node_modules/prisma/build/index.js validate --config prisma7.config.ts | Esquema válido, ejecutado por el asistente |
| Compose | config --quiet raíz con/sin perfil audit usando .env.example; config del Compose de prueba | Correctos; no se inició la infraestructura habitual |
| Cliente AMQP real | Servidor TCP efímero local que acepta pero bloquea el handshake | Cancelación de apertura y salida en menos de 6,5 segundos correctas, sin RabbitMQ real; ejecutado por el asistente |
| Verificador real | npm run verify:publicador | Correcto en el cuarto recorrido de Artina: todos los casos pasan; tres repeticiones comprobadas contra su original. Base publicador_555562c4ebe146ab851f9fd92a61fbc7 |
| Documentos | Rutas/enlaces, marcadores y git diff --check | Enlaces locales y ausencia de marcadores comprobados; diff y espacios comprobados antes de entregar para revisión |

### Avance #258

Conexión/canal de confirmaciones, topología durable, publicación mandatory/persistente, correlación original y exclusión mutua de envíos implementados. Return prevalece sobre ack; nack, cierre y timeout invalidan la sesión. AbortSignal cancela el socket y las aperturas tardías. Configuración desactivada por defecto, ejemplos y Compose actualizados sin dependencia de arranque. Nest habilita sus hooks de cierre.

El asistente ejecutó dos suites focalizadas: 29 pruebas correctas (incluyen registrador existente y nuevo transporte). Build y lint correctos, con los dos avisos heredados. Artina instaló las dos dependencias y actualizó el lockfile con pnpm; el aviso de peer TypeScript de vite-tsconfig-paths ya corresponde a herramientas existentes. No se conectó un broker real.

### Avance #259

Migración aditiva y campos de reserva/reintento implementados; selección con un statement SQL parametrizado y SKIP LOCKED, publicación fuera de SQL y marcado protegido por token y caducidad. Trabajador opcional en segundo plano, sin modificar negocio ni evento. Cuatro suites focalizadas y 49 pruebas correctas; build, lint, tipos y esquema correctos. Dos avisos previos de lint. La primera prueba de inyección detectó que el módulo de Prisma necesitaba sustituir también DbSyncService en el doble; corregido sin conectar una base. Migración real pendiente del verificador aislado.

### Avance #260

Espera exponencial de 1–60 segundos con variación acotada; contador saturado y próxima fecha persistidos al reservar, con margen de reserva más espera para recuperación tras caída. Fallo confirmado aplaza desde el reloj SQL y solo libera su propio token vigente. Reconexión con espera creciente, avance entre filas y cierre acotado, incluido SQL bloqueado. Cuatro suites/54 pruebas correctas; build y lint correctos con dos avisos heredados. Recuperación real y duplicados pendientes del verificador de #261.

### Avance #261

Verificador reproducible preparado, con importaciones reales, sintaxis y Compose válidos. Proyecto/base nuevos por ejecución y volúmenes conservados. Migración anterior y pendiente previo; broker persistente, dos trabajadores, token obsoleto, return, espera persistida, arranque Nest sin broker y escritura real, confirmación ocultada al trabajador, corte de conexión en vuelo, caducidad real de reserva, fallo SQL tras enviar y contador saturado. El verificador anterior verify:outbox se adapta para aplazar también la migración dependiente hasta que exista la tabla.

Primer intento del asistente bloqueado al acceder al motor Docker. Primer recorrido de Artina: proyecto urbanpulse-publicador-92775aceca, base publicador_92775aceca1a4e7a94903df60845faa6. Las 12 migraciones previas, la migración nueva y la reaplicación pasan; se conserva el evento previo y el primer envío se confirma y marca. Tras reiniciar RabbitMQ, Docker reasigna el puerto dinámico y la inspección del broker falla con ECONNREFUSED sobre el anterior. Esta ejecución no acredita persistencia tras reinicio ni los casos posteriores. Se corrige el script para consultar el puerto actual y esperar disponibilidad local tras cada arranque. Contenedores retirados, volúmenes conservados; repetición solicitada a Artina.

Segundo recorrido de Artina: proyecto urbanpulse-publicador-fa1a5fee3f, base publicador_fa1a5fee3fa54eb5a73cf4ecb7bfa2e5. Migración/reaplicación, conservación del mensaje tras reiniciar broker y coordinación de dos trabajadores sobre ocho eventos correctas. El siguiente caso accedía a una reserva null al asumir elegibilidad inmediata de una fixture recién creada. Se fija una fecha vencida explícita para las fixtures que deben ser elegibles, se comprueban las reservas antes de usarlas y se calculan esperas con el reloj SQL para evitar dependencia del reloj anfitrión. No se altera el publicador ni el productor transaccional. Tercer recorrido solicitado.

Tercer recorrido de Artina: proyecto urbanpulse-publicador-9f30a14002, base publicador_9f30a14002c24497908ac8d14d338597. También pasan token obsoleto y dos fallos sin destino con espera persistida y recuperación. Arranque Nest sin broker, alta real de incidencia/outbox y publicación posterior llegan a ejecutarse; la inspección posterior encuentra un mensaje anterior en vez del esperado. El verificador asumía una entrega sin repeticiones entre esos casos. Se corrige para validar cada UUID y cuerpo contra el original guardado, reconocer reentregas de filas ya publicadas, registrarlas y seguir buscando el evento esperado. Se siguen rechazando mensajes desconocidos, alterados o pendientes ajenos sin resolver. No se cambia el publicador ni se promete exactamente una vez. Cuarto recorrido solicitado.

Tras abrir Docker Desktop, el motor existe pero el acceso desde el asistente sigue bloqueado por Access is denied sobre dockerDesktopLinuxEngine. Las pruebas reales de PostgreSQL/RabbitMQ se atribuyen a las ejecuciones de Artina.

### Resultado real de #261

Cuarto recorrido completo ejecutado por Artina el 2026-12-09, proyecto urbanpulse-publicador-555562c4eb, base publicador_555562c4ebe146ab851f9fd92a61fbc7. Migración/reaplicación con pendiente previo, persistencia tras reiniciar broker, ocho eventos con dos trabajadores, token obsoleto, dos fallos sin destino y recuperación, arranque Nest y alta real sin broker, confirmación real ocultada al trabajador y duplicado idéntico, cierre real de socket en vuelo, recuperación de reserva tras caducidad real, trigger SQL que falla después de enviar y posterior duplicado idéntico, y contador saturado: todos correctos. Se comprobaron tres repeticiones contra sus originales y finalizaron cero pendientes sin resolver. Contenedores/red retirados, volúmenes conservados. La ejecución incluye build correcto desde la terminal de Artina.

Los tres recorridos previos identificaron errores de suposiciones del verificador, corregidos antes de cerrar #261. No se consideran pasados sus casos posteriores al punto de fallo. El código de producción de #258–#260 permaneció sin cambios durante esas correcciones.

## Confirmación de implementación

- Estado final: implementado y verificado para el alcance aprobado.
- Fecha de revisión: 2026-12-09.
- Resultado entregado: transporte RabbitMQ, publicador con reservas, migración aditiva, reintentos persistentes, pruebas unitarias, verificador aislado y documentación operativa.
- Comprobaciones del asistente: 38 suites/549 pruebas; build, lint, tipos y esquema correctos. Lint conserva dos avisos heredados. Compose raíz con/sin perfil audit y Compose de prueba, enlaces, sintaxis de verificadores y diff correctos. Cliente AMQP real con handshake bloqueado cancelado dentro del límite previsto.
- Comprobaciones de Artina: instalación pnpm de amqplib/tipos y recorrido completo real de #261, diferenciado de los intentos parciales anteriores. No se atribuye al asistente la ejecución Docker.

| Criterio del spec | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1. Independencia del broker | Unitarias de activación y bootstrap; contexto Nest y alta real de incidencia/outbox con broker detenido | Cumplido |
| 2. Durabilidad e identidad | Mensaje confirmado conservado tras reiniciar RabbitMQ; JSON, UUID, versión, fecha y correlación originales comprobados en reenvíos | Cumplido |
| 3. Coordinación y propiedad | Dos trabajadores reales sobre ocho eventos, reservas distintas y token obsoleto rechazado; statement SQL termina antes del transporte | Cumplido |
| 4. Confirmación y enrutamiento | Return real conserva pendiente; unitarias return+ack, nack y timeout; confirmación ocultada y corte real de socket en vuelo | Cumplido |
| 5. Fallos entre broker y SQL | Trigger de marcado fallido tras aceptación, recuperación con cuerpo idéntico; reserva abandonada recuperada tras caducidad real | Cumplido |
| 6. Reintentos sin descarte | Dos esperas crecientes persistidas, trabajador nuevo respeta fecha; tope unitario y contador saturado real sin impedir el envío | Cumplido |
| 7. Migración y compatibilidad | Pendiente previo conservado y reaplicación sin cambios; DDL solo modifica outbox; regresión e identidad/autorización preservadas | Cumplido |
| 8. Cierre y documentación | Unitarias de cierre durante conexión/envío/SQL bloqueado; contexto Nest y script terminan; configuración y guías actualizadas | Cumplido |

- Decisiones y desviaciones: alcance incluye configuración compartida, por lo que ambos documentos están en la raíz. No se divide ninguna subissue por ahora.
- Límites de la evidencia: la pérdida de confirmación se simula ocultando al trabajador una confirmación recibida realmente, sin partición de red. La recuperación de trabajador se prueba con una instancia nueva y reserva abandonada, sin matar un proceso de producción. En token obsoleto y fallo SQL se adelantan solo los tiempos de la fila aislada; el caso de reserva abandonada sí espera su caducidad real. No se ejecutan HTTP e2e, AWS, consumidor ni pruebas de carga/alta disponibilidad. verify:outbox se adapta y comprueba por sintaxis/revisión; no se repite su recorrido real de #251 en esta entrega.
- Commits: #258 `3226680`, #259 `8fe8161`, #260 `216ca96`; #261 en el commit que incluye este cierre. No se hizo push ni se abrió PR.
- Dependencias reconsultadas al cierre: #292 y #293 siguen abiertas/no integradas, con dev en `9fbbc59` y puntas `0b0a785`/`a7a36a9`. Integrar #246, después #251 y finalmente #257. Revisar la base si se usa squash.
