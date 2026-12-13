# 2026-12-13 — Plan de implementación: consumir y almacenar eventos de auditoría de forma fiable

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, versión exacta no expuesta.
- Objetivo: almacenar eventos válidos sin duplicar ni sobrescribir historial y conservar los fallos para recuperación explícita.
- Arquitectura: consumidor NestJS en audit-service, Prisma/PostgreSQL independientes y topología RabbitMQ aditiva con traslados confirmados.
- Herramientas: Node.js 24.14.0 y npm 11.9.0 observados en el asistente; proyecto compatible con Node >=22, pnpm 10.34.8, NestJS 12, Prisma 7.10.1 y Vitest 4.1.2. Añadir amqplib 0.10.9 y @types/amqplib 0.10.8 propios del servicio tras aprobación.
- Especificación: [spec.md](spec.md).
- Rama: `feature/consumidor-auditoria`, desde `origin/dev` en `e13ded05acb3495244622b547da8ec840b5c0ff0`.
- Estado: aprobado, implementado y verificado para el alcance de #262 el 2026-12-13.

## Restricciones generales

- Una PR hacia dev para #262 e inicialmente un commit por subissue. Los documentos aprobados entrarán en el primero. Se pueden hacer esos commits; no hacer push ni abrir PR. Proponer antes una división adicional si resulta necesaria.
- Programar y documentar en español, sin emojis; conservar nombres públicos del contrato y APIs de biblioteca, TypeScript estricto e imports ESM .js.
- Mantener autenticación real, permisos, Authorize de Swagger, outbox y publicador existentes. El servicio no consulta la base principal.
- No modificar ni borrar registros históricos; reutilizar modelo, restricciones y trigger. No añadir storedAt ni migración innecesaria.
- Aplicar las precisiones de validación descritas en el spec solo tras su aprobación y actualizar contratos antes del código correspondiente.
- Instalar únicamente dependencias propias necesarias con pnpm, usando `npx --yes pnpm@10.34.8` si no está disponible. No crear package-lock.json ni depender de módulos del backend.
- Integración autorizada expresamente por #266: exclusivamente proyectos, bases, colas y credenciales aislados. Usar -T en docker compose exec/run; nunca down -v ni pruebas sobre las bases habituales.
- No crear reportes separados: tareas, comandos, resultados, procedencia, limitaciones y cierre se registran aquí.

## Preparación

- [x] Leer AGENTS.md raíz y backend, CONTRIBUTING, las cinco issues, diseño, ADR 0011, contratos, plantillas y documentos del publicador.
- [x] Revisar implementación real: arranque/configuración, persistencia/migración de audit-service, outbox/actor/evento, transporte/confirmaciones y trabajador publicador; revisar Compose y Dockerfile.
- [x] Confirmar ausencia de AGENTS.md y plantillas propias de audit-service en archivos versionados; no tomar instrucciones de node_modules como reglas del componente.
- [x] Consultar estado actual de PRs #292/#293/#295 y ramas remotas: integradas; ramas eliminadas en remoto. No usar su estado histórico de abiertas.
- [x] Verificar los 13 commits de dependencias como ancestros de origin/dev: 622988e, 3b63d1b, cf5094f, 0b0a785, eebe7f4, 33410dc, bb85075, 8c08937, a7a36a9, 3226680, 8fe8161, 216ca96 y 470b979.
- [x] Comprobar árbol limpio y crear rama desde dev remoto actualizado, sin arrastrar trabajo ajeno. Quitar seguimiento automático a origin/dev para evitar un push accidental contra esa rama.
- [x] Determinar alcance entre aplicación e infraestructura compartida y crear ambos documentos juntos en docs/spec/features/26-12-13-consumidor-auditoria/.
- [x] Consultar documentación oficial de RabbitMQ y amqplib sobre confirms, DLX y canales.
- [x] Recibir visto bueno explícito de Artina al spec y al plan: «adelante», 2026-12-13.
- [x] Tras aprobación, registrar baseline nuevo de audit-service: 39 pruebas, build y lint correctos. Vitest instalado 4.1.12; package.json declara ^4.1.2.

## Focos de revisión

| Riesgo | Tarea y prueba que debe detectarlo |
| --- | --- |
| JSON.parse acepta claves repetidas o redondea una fracción a entero | #263: parser de claves decodificadas, números exactos, UTF-8, Unicode y límites adversariales. |
| Ack prematuro o commit incierto | #263/#266: operación SQL pendiente/fallida y proceso interrumpido después del commit antes del ack. |
| SELECT previo no evita duplicados concurrentes | #264/#266: inserción concurrente real contra ambas restricciones, conciliación y fechas intactas. |
| Igualdad depende del orden de propiedades | #264: representación canónica completa y reconstrucción del modelo, con propiedades/escapes equivalentes y cambios distintos. |
| Out-of-order tratado como inválido o huecos expandidos hasta MAX_SAFE_INTEGER | #264: versiones 3/1/2 y rangos enormes calculados por intervalos. |
| Cola retry pierde espera o presupuesto al reiniciar | #265/#266: metadatos persistentes, espera cancelable, no-antes y reinicio durante espera. |
| Confirmación sin enrutamiento o pérdida entre colas | #265/#266: return+ack, nack, timeout, cierre, publicación aceptada con confirmación ocultada y caída antes del ack de origen. |
| Reenvío afecta mensajes ajenos o genera ciclo masivo | #265/#266: inspección, selección por huella, lote limitado, una entrega, techo de reenvíos y fallo de destino. |
| Shutdown desconecta Prisma antes de terminar o usa delivery tags antiguos | #265: hooks y recursos reales/dobles, cancelación de consumidores y callbacks de sesión vieja. |

## Mapa de archivos previsto

Rutas desde la raíz; ajustar nombres mínimos durante implementación sin ampliar alcance.

| Archivo o carpeta | Responsabilidad |
| --- | --- |
| audit-service/src/consumo/consumo.module.ts | Proveedores de validación, persistencia y consumidor. |
| audit-service/src/consumo/validacion/ | Parser estricto, tipos del evento validado y reglas v1. |
| audit-service/src/consumo/services/persistir-evento.service.ts | Inserción y conciliación con restricciones existentes; reconstrucción e igualdad semántica. |
| audit-service/src/consumo/services/detectar-huecos.service.ts | Intervalos de versiones ausentes desde audit-db, sin endpoint. |
| audit-service/src/consumo/services/transporte-consumidor.service.ts | Conexión, topología, canales, publicación confirmada y recuperación. |
| audit-service/src/consumo/services/consumidor-auditoria.service.ts | Consumo manual, decisiones, espera y ciclo de vida. |
| audit-service/src/consumo/configuracion/ | Constantes, códigos seguros y validación de metadatos operativos. |
| audit-service/src/cli/reenviar-fallido.ts | Inspección y reenvío explícito limitado usando transporte compartido. |
| audit-service/src/app.module.ts, src/arranque.ts, src/configuracion/entorno.ts | Inyección/configuración y hooks de cierre. |
| audit-service/package.json y pnpm-lock.yaml | Dependencias propias y scripts audit:reenviar / verify:consumidor. |
| audit-service/test/consumo/ y test/cli/ | Unitarias con dobles; adaptar pruebas de arranque/configuración afectadas. |
| audit-service/scripts/verificar-consumidor.mjs y audit-service/test/consumo/infra/compose.yml | Recorrido real aislado y puntos controlados de fallos. |
| docker-compose.yml, .env.example y audit-service/.env.example | Activación y URL explícitas de consumo. |
| audit-service/README.md, docs/auditoria/contratos.md y docs/development.md / deployment.md | Estado real, fechas, validación, recuperación y CLI. |
| Esta carpeta | Spec y seguimiento de resultados. |

El esquema Prisma y su migración de solo adición se conservan. Si se identifica una necesidad real de migración, documentarla y revisarla antes de introducirla. No se requieren fichas HTTP nuevas ni cambios del backend.

## #263: validación y persistencia de eventos consumidos

Commit previsto: `feat: validar y persistir eventos de auditoría consumidos (#263)`.

**Interfaces:** validar bytes/propiedades AMQP → evento v1 tipado o código inválido; persistir evento → resultado confirmado o error transitorio. Cablear el consumo de producción al completar #265, evitando habilitar un consumidor que descarte fallos durante una etapa intermedia.

**Criterios cubiertos:** 1 y 2; compatibilidad de 8.

- [x] Documentar las precisiones aprobadas de Unicode/UUID/fechas/motivo y el uso de receivedAt en lugar de añadir storedAt.
- [x] Crear parser seguro: UTF-8 fatal, tamaño, claves duplicadas anidadas/escapadas, sintaxis completa, números exactos y profundidad acotada. Objetos sin efectos de __proto__/constructor.
- [x] Validar campos exactos, versiones, UUID, fechas, variantes actor/acción, motivos y cinco formas de changes, incluidos arrays ya ordenados y límites por puntos de código.
- [x] Implementar inserción con tipos Prisma generados, mapeo enum y default receivedAt SQL, sin sobreescritura ni acceso al backend.
- [x] Definir separación observable entre commit correcto, resultado incierto e inválido; no emitir ack antes de terminar SQL.
- [x] Ejecutar pruebas de aceptación/rechazo, límites 65536/65537 bytes y 1000/1001 puntos, fechas imposibles y toda forma de acción/actor.
- [x] Revisar diff y registrar resultados nuevos antes de commit, incluyendo los documentos aprobados.

Resultado #263 (asistente, 2026-12-13): 7 suites/146 pruebas correctas, build y typecheck correctos. La primera ejecución detectó dos fixtures inválidas mal construidas y el uso de isWellFormed fuera de la biblioteca ES2023 declarada; corregidos con fixtures explícitas y comprobación de puntos Unicode, sin cambiar el target. Lint detectó un escape innecesario en una prueba, eliminado. No se conectaron servicios. La emisión real del ack y la conservación en fallidos se cablean en #265 y se verifican con broker en #266; este commit no activa consumidores.

## #264: duplicados, conflictos y eventos desordenados

Commit previsto: `feat: conciliar duplicados y conflictos de auditoría (#264)`.

**Interfaces:** persistencia → insertado / duplicado idéntico / conflicto de UUID / conflicto de versión; detectar huecos de incidencia → intervalos ausentes, sin rango posterior a la máxima observada.

**Criterios cubiertos:** 3 y 4; conciliación de 2.

- [x] Detectar violaciones únicas de ambas restricciones sin degradar fallos de conexión/lectura a inválidos.
- [x] Comparar el evento reconstruido completo, sin receivedAt; orden canónico de objetos, orden intacto de arrays y cero dependencia del orden original de propiedades.
- [x] Probar llegada simultánea del mismo evento, mismo UUID alterado y UUID alternativo de versión; ningún UPDATE ni nueva fecha de recepción.
- [x] Probar colisión simultánea de UUID y pareja incidencia/versión, lectura posterior fallida y commit incierto.
- [x] Guardar versiones 3, 1 y 2; calcular huecos iniciales/internos en intervalos y contemplar MAX_SAFE_INTEGER sin expansión masiva.
- [x] Registrar unitarias/build/tipos/lint y revisar diff antes de commit. Las carreras SQL reales corresponden a #266.

Resultado #264 (asistente, 2026-12-13): 8 suites/153 pruebas, build, typecheck y lint correctos. La conciliación solo captura P2002; cualquier fallo de lectura/commit se propaga. La detección usa lag sobre versiones persistidas sin expandir rangos. Carreras SQL reales y llegada 3/1/2 pendientes de #266. Commit anterior #263: e68ef8d.

## #265: consumo, reintentos, fallidos y reenvío controlado

Commit previsto: `feat: recuperar consumo y reenviar fallidos de forma controlada (#265)`.

**Interfaces:** procesar entrega → ack tras commit/duplicado o traslado confirmado; transportar bytes originales → confirmado/enrutado o incierto; CLI → inspección o un reenvío explícito.

**Criterios cubiertos:** 1, 2, 5, 6, 7 y 8.

- [x] Añadir amqplib/tipos con pnpm y registrar versiones reales, sin reutilizar node_modules del backend.
- [x] Activación opcional, configuración, inyección y arranque no bloqueante; ejemplos/Compose sin dependencias nuevas para negocio.
- [x] Declarar topología actual sin cambios incompatibles y colas retry/failed nuevas sin DLX/TTL/descarte.
- [x] Configurar dos consumidores con prefetch=1, procesamiento acotado, ack individual y canal de confirmaciones con envíos serializados.
- [x] Aplicar tres reintentos con espera 1/5/30 segundos, contador/no-antes persistidos y validación de cabeceras; cancelar temporizadores sin perder el mensaje.
- [x] Conservar cuerpo e identidad exactos al trasladar; publicar mandatory/persistent y confirmar sin return antes de ack. Fallo incierto deja original recuperable y pausa reconexión.
- [x] Clasificar inválidos, conflictos y transitorios; códigos seguros sin motivos ni mensajes crudos en logs.
- [x] CLI por failure-id, inspección por defecto, confirmar huella, máximo 100 examinados/uno reenviado, no seleccionados sin ack y techo de un ciclo manual por cadena.
- [x] Gestionar desconexión/cancelación de consumidores, canal viejo, apertura tardía, broker bloqueado y cierre máximo de 5 segundos con orden correcto de Prisma.
- [x] Probar return seguido de ack, nack, timeout, presión de búfer, cierre/commit tardío y reenvío incierto; comprobar que no se confirma otro mensaje.
- [x] Actualizar contrato y guías operativas con límites de entrega/reintentos/reenvío, ejecutar comprobaciones y registrar resultados antes de commit.

Resultado #265 (asistente, 2026-12-13): 11 suites/184 pruebas, build, typecheck, lint sin avisos y esquema Prisma correctos. Dependencias amqplib 0.10.9 y tipos 0.10.8 instaladas por Artina; los intentos del asistente fallaron por ENOTFOUND. Ack probado pendiente de commit, tras duplicado o traslado confirmado; fallos/espera/sesión obsoleta/CLI y presión de búfer cubiertos con dobles. Prisma se desconecta en beforeApplicationShutdown, después del drenaje onModuleDestroy. Verificación RabbitMQ/PostgreSQL real pendiente de #266. Commit anterior #264: eef9d8f.

## #266: verificación real de recuperación

Commit previsto: `test: verificar recuperación del consumidor de auditoría (#266)`.

**Interfaces:** `npm run verify:consumidor` desde audit-service/; proyecto/base aislados por ejecución con almacenamiento persistente conservado.

**Criterios cubiertos:** 1–9, según caso; no sustituir unitarias del parser por unas pocas fixtures reales.

- [x] Crear Compose aislado PostgreSQL 16/RabbitMQ, nombres únicos, puertos dinámicos y credenciales de prueba; sin usar .env habituales ni eliminar volúmenes. Consultar puertos nuevamente tras reinicios.
- [x] Aplicar migración y reaplicar sobre historial previo; verificar trigger UPDATE/DELETE/TRUNCATE y restricciones únicas intactos.
- [x] Ejecutar dos consumidores reales con duplicados simultáneos, eventos con claves JSON reordenadas, conflictos de UUID y versión; comprobar exactamente una fila y receivedAt intacto.
- [x] Publicar versiones 3/1/2, observar huecos y su desaparición. Contrastar cuerpos/identidades conocidos, sin asumir siguiente entrega única u orden global.
- [x] Detener audit-service con pendiente y reiniciarlo; detener audit-db, agotar reintentos en un caso y recuperar antes del agotamiento en otro; después reenviar el agotado explícitamente.
- [x] Interrumpir un proceso hijo después del commit real y antes del ack mediante punto de prueba externo/controlado; demostrar redelivery y conciliación. No añadir interruptores peligrosos de prueba al arranque productivo.
- [x] Reiniciar RabbitMQ con pendientes en principal/retry/failed, verificar durabilidad y espera/contador tras reinicio.
- [x] Probar binding de retry/failed ausente, canal cerrado, confirmación real ocultada al consumidor y caída tras traslado antes de ack; verificar que el original no se retira sin prueba de conservación. Distinguir puntos simulados de corte de conexión real.
- [x] Probar CLI en inspección, huella inexistente, lote de 100, mensajes ajenos, reenvío confirmado y destino sin binding; simular fallo de confirmación/ack y validar duplicados conocidos.
- [x] Verificar un segundo ciclo manual rechazado y ausencia de consumidor automático de failed. Conservar cuerpo original incluso para UTF-8/JSON inválido.
- [x] Ejecutar comprobaciones finales y documentar evidencia nueva por criterio; si Docker está bloqueado, pedir el comando concreto a Artina y continuar el trabajo independiente sin cerrar como verificado.
- [x] Revisar diff completo contra la base dev, confirmar alcance y preparar título/descripción detallada de PR y comandos de push para Artina; no ejecutarlos.

## Comprobaciones y resultados

Fecha de preparación: 2026-12-13. Esta tabla distingue explícitamente las ejecuciones nuevas; los resultados históricos del publicador no son baseline del consumidor.

| Comprobación | Procedencia y comando/evidencia | Resultado real |
| --- | --- | --- |
| Git inicial | Asistente: git status --short y branch -vv | Árbol limpio; HEAD inicial feature/publicador-outbox-auditoria en 470b979. |
| GitHub actual | Asistente: conector, issues #262–#266, PRs y ramas | Issues abiertas, PRs #292/#293/#295 integradas el 10/12; ramas remotas de dependencia no encontradas. |
| Fetch del asistente | git fetch origin | Falló: getaddrinfo() thread failed to start. |
| Fetch de Artina | Artina confirmó ejecución de git fetch origin | origin/dev actualizado a e13ded05; comprobado después por el asistente. |
| Ancestros y rama | Asistente: git merge-base --is-ancestor para los 13 commits; git switch -c feature/consumidor-auditoria origin/dev | Los 13 presentes en dev; rama creada desde e13ded05 y sin seguimiento de origin/dev. |
| Herramientas | Asistente: node --version, npm --version, Get-Command pnpm | Node 24.14.0, npm 11.9.0; pnpm no localizado en PATH. No se intentó instalar todavía. |
| Docker actual | Asistente: docker version --format '{{.Server.Version}}' | No disponible: no existe la tubería dockerDesktopLinuxEngine. No se arrancaron servicios ni se tocaron bases. |
| Fuentes técnicas | Asistente: documentación oficial enlazada en spec | Consultadas confirms, seguridad DLX y API amqplib. |
| Documentos | Asistente: resolución de enlaces relativos, ausencia de marcadores de plantilla y caracteres de sustitución; git diff --check y git diff --no-index --check contra /dev/null para ambos archivos nuevos | Correctos. Git avisa de conversión futura LF a CRLF; no hay errores de espacios. La primera búsqueda genérica de marcadores coincidió con el formato literal de docker version; corregida la comprobación para distinguirlo de marcadores de plantilla. |
| Baseline del servicio | Asistente, audit-service/: npm test / npm run build / npm run lint | Nueva ejecución: 5 suites/39 pruebas, compilación y lint correctos. |
| Unitarias actuales | Asistente, audit-service/: npm test | 11 suites/194 pruebas correctas tras revisión de reconexión, cierre ordenado de CLI, los cinco mapeos Prisma y motivo truncado en blanco. |
| Compilación y tipos | Asistente, audit-service/: npm run build y npm run typecheck | Correctos tras los últimos cambios de producción. |
| Lint | Asistente, audit-service/: npm run lint | Correcto, sin avisos tras los últimos cambios. |
| Prisma | Asistente, audit-service/: npm run prisma:validate | Correcto; no se modifica el modelo ni se añade migración. |
| Compose | Asistente: config --quiet raíz con/sin perfil audit usando .env.example y Compose de prueba | Correctos. No se arrancó el entorno habitual. |
| Sintaxis | Asistente: node --check scripts/verificar-consumidor.mjs y consumidor-prueba.mjs | Correcta; importaciones compiladas disponibles. |
| Inyección y cierre Nest | Asistente: createApplicationContext de AppModule desactivado y close, usando clases compiladas | Correctos, sin consultas SQL ni conexiones AMQP. |
| Prueba TCP de handshake | Asistente: servidor TCP local efímero y cliente amqplib real | Bloqueada: connect EACCES al socket local, cero conexiones aceptadas. El rechazo temprano NO acredita el timeout de handshake; esa cancelación se cubre con dobles, no con una conexión real desde este entorno. |
| Recorrido real del asistente | audit-service/: npm run verify:consumidor | Compila, pero se detiene antes de crear recursos: tubería dockerDesktopLinuxEngine inexistente. |
| Primer recorrido de Artina | audit-service/: npm run verify:consumidor, proyecto urbanpulse-consumidor-27319486cc | Parcial: correctos los casos enumerados al final; fallo en aserción de segundo ciclo de CLI. No acredita los casos posteriores. |
| Recorrido completo de Artina | audit-service/: npm run verify:consumidor, proyecto urbanpulse-consumidor-bcb85b49b5 | Correcto completo; incluye build y todos los casos hasta reiniciar RabbitMQ. Cuatro casos de reentrega/traslado incierto comprobados. |
| Docker tras abrir Desktop | Asistente: docker version | Access is denied sobre dockerDesktopLinuxEngine. La evidencia real sigue siendo de Artina. |

Con pnpm ausente, usar `npx --yes pnpm@10.34.8`; si no se puede resolver el registro, proporcionar a Artina el comando de instalación necesario y registrar su resultado. Los scripts npm existentes pueden ejecutar herramientas ya instaladas sin crear otro lockfile.

## Confirmación de implementación

- Estado final: implementado y verificado para el alcance aprobado de #262 y #263–#266.
- Fecha de revisión: 2026-12-13.
- Resultado entregado: validador/persistencia, conciliación/huecos, consumidor opcional, traslados confirmados, CLI limitada, verificador aislado completo y documentación operativa.
- Visto bueno de Artina: recibido el 2026-12-13.
- Evidencia por criterios 1–9: tabla de cierre siguiente; verificación real completa atribuida a Artina, con límites concretos.
- Decisiones aprobadas: receivedAt como fecha de primera recepción/almacenamiento; precisiones de representabilidad; reintentos 1/5/30 segundos; colas adicionales sin DLX; reenvío de una entrega por huella con lote máximo de 100 y un ciclo manual por cadena.
- Límites previstos: entrega al menos una vez; presupuestos por cadena, no máximo global ante fallos continuos; CLI sin exclusión global entre copias del mismo fallo; durabilidad de un broker local, sin alta disponibilidad ni carga medida; funciones de consulta/indicadores fuera de alcance.
- Commits: #263 e68ef8d; #264 eef9d8f; #265 b054e8f; #266 en el commit que incluye este cierre. Push y PR: no realizados.

### Revisión durante #266

Las pruebas nuevas de apertura tardía y cierre con SQL pendiente pasan; el commit tardío no emite ack sobre la sesión cerrada. La revisión detectó que el contador de reconexión se reiniciaba al registrar consumidores, reduciendo a un segundo la espera entre fallos repetidos de traslado. Corregido: solo se reinicia después de procesar o conservar correctamente una entrega; los fallos consecutivos conservan espera creciente hasta 60 segundos. No cambia la política aprobada ni los tres reintentos por mensaje. Se registra esta corrección de producción con la verificación de #266.

Primer recorrido real de Artina, proyecto urbanpulse-consumidor-27319486cc, base consumidor_27319486cc844b3590d29f78291cb374: migración/reaplicación, protección de solo adición, ocho inserciones concurrentes, igualdad semántica, conflictos, huecos 3/1/2, dos procesos consumidores con reentregas e inválidos, SIGKILL tras commit/antes de ack, caída/recuperación de audit-db, tres reintentos con esperas reales 1/5/30, agotamiento, inspección/reenvío, return real sin binding de retry/failed y confirmación de traslado ocultada: correctos. Se detiene en la aserción del segundo ciclo de CLI: esperaba REENVIO_AGOTADO, pero la llamada resolvió. No acredita los casos posteriores (corte del socket, interrupción del ack de traslado, confirmación de reenvío ocultada, lote máximo y reinicio final del broker). Contenedores/red retirados y volúmenes conservados.

La revisión del cierre identifica una causa posible: la CLI abortaba el socket justo después de encolar el ack del original, permitiendo su reentrega con presupuesto anterior. Se añade cierre ordenado que espera close-ok del canal, acotado a 5 segundos, antes de cortar el socket. En inspección también espera la devolución de los no confirmados. Ante error/timeout de cierre siguen admitiéndose copias recuperables, sin prometer exactamente una vez. Se añade prueba unitaria de ack/cierre; es una corrección real de producción, no se modifica únicamente la aserción. Repetición del recorrido solicitada tras comprobaciones.

Revisión de compatibilidad de motivos: el registrador aplica trim antes de truncar a 1000 puntos, por lo que un motivo truncado válido puede terminar en blanco. La validación inicial exigía todos los extremos recortados también después del corte. Se precisa el spec/contrato y se corrige con prueba construida mediante el algoritmo real del productor: sin blancos iniciales; sin finales solo cuando truncated=false; truncated=true conserva sus 1000 puntos originales. No se toca el productor ni se reescribe el cuerpo. La corrección mantiene la regla original de trim antes de truncar y evita conservar como fallido un evento legítimo.

### Resultado completo de #266

Segundo recorrido ejecutado por Artina el 2026-12-13: proyecto urbanpulse-consumidor-bcb85b49b5, base consumidor_bcb85b49b59d4e51bcbdd21064b92bbb. Todos los casos terminan correctamente: migración/reaplicación con fila previa; trigger y restricciones; ocho inserciones simultáneas; comparación semántica y conflictos; huecos 3/1/2; dos procesos consumidores con entregas repetidas; inválidos/conflictos conservados en failed; SIGKILL tras commit real y antes del ack, con fila y receivedAt intactos; audit-db caída y recuperación antes del agotamiento; tres reintentos reales con esperas 1/5/30, agotamiento, inspección y reenvío; bindings de retry/failed ausentes; confirmación real de traslado ocultada; reenvío sin destino, recuperación y segundo ciclo rechazado; corte real de socket; fallo controlado entre traslado confirmado y ack; confirmación real de reenvío ocultada; lote de más de 100 y conservación de ajenos; cuerpos/identidades y metadatos de las tres colas conservados tras reiniciar RabbitMQ. Cuatro casos de reentrega/traslado incierto comprobados. Contenedores/red retirados, volúmenes conservados. Incluye compilación correcta desde la terminal de Artina.

La repetición confirma el segundo ciclo de CLI rechazado tras el cierre ordenado. El primer recorrido se conserva como parcial; no se presenta como verificación completa ni se atribuye al asistente. Los resultados nuevos del asistente son 11 suites/194 pruebas, build/typecheck/lint sin avisos, esquema válido, Compose raíz con/sin perfil y Compose de prueba válidos, sintaxis/importaciones y enlaces/diff comprobados; contexto Nest desactivado y cierre sin SQL/AMQP reales correctos.

| Criterio del spec | Evidencia | Resultado |
| --- | --- | --- |
| 1. Contrato estricto | Unitarias de parser/cinco acciones/actores/límites/Unicode/números; inválidos reales en failed | Cumplido |
| 2. Commit antes de ack | Unitarias con SQL pendiente; SIGKILL tras commit SQL real y recuperación con fila/receivedAt intactos | Cumplido |
| 3. Concurrencia y conflictos | Ocho inserciones simultáneas contra SQL real, dos procesos consumidores, comparación semántica y conflictos conservados | Cumplido |
| 4. Desorden y huecos | SQL real con versiones 3/1/2 y desaparición de huecos; intervalos grandes en unitarias | Cumplido |
| 5. Reintentos acotados | audit-db detenida, espera/contador persistidos, 1/5/30 reales, agotamiento y reenvío explícito | Cumplido |
| 6. Traslados conservados | Return real, socket cortado, confirmación ocultada y fallo tras traslado antes de ack; originales recuperables | Cumplido |
| 7. CLI limitada | Inspección, ruta ausente, confirmación oculta, lote >100, ajenos conservados y segundo ciclo rechazado | Cumplido |
| 8. Ciclo de vida y compatibilidad | Unitarias de activación/reconexión/prefetch/cierre/commit tardío; contexto Nest y procesos reales; cambios limitados al alcance | Cumplido |
| 9. Recuperación real | Recorrido completo de Artina descrito arriba, con proyectos/bases aislados y volúmenes conservados | Cumplido |

Límites de la evidencia: los procesos hijos ejecutan el contexto Nest y el consumidor real, sin servidor HTTP ni imagen productiva del servicio; la imagen Compose de producción se valida por configuración, no se reconstruye en este recorrido. Las confirmaciones ocultadas y el ack interrumpido son puntos controlados externos a src/, no particiones de red. Los casos de bindings fuerzan un error SQL simulado solo cuando se necesita aislar el traslado a retry; las caídas de audit-db sí son reales. El corte real destruye la sesión durante el envío y permite que exista o no copia en destino. Los tiempos se validan en una única máquina; no se acredita sincronización entre hosts, rendimiento, carga o alta disponibilidad. La persistencia tras reiniciar el broker se verifica con consumidores detenidos y metadatos conservados; la lógica de reconexión automática y espera se cubre en unitarias. No se ejecutan consultas de dashboard, frontend, HTTP e2e ni el productor completo de nuevo; no hubo cambios de su código. La captura histórica previa al encendido sigue fuera de alcance.
