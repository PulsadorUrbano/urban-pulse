# 2026-12-30 — Plan de implementación: consumidor idempotente de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Comportamiento y criterios](spec.md).
- Rama: `feature/312-consumidor-idempotente`, creada desde `dev` en `0c5ead17`.
- Estado: implementado y verificado en local.

## Mapa de archivos

Rutas relativas a `notification-service/`, salvo `docker-compose.yml`.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Modificar | `prisma/schema.prisma` | Modelos |
| Crear | `prisma/migrations/` | Migración |
| Crear | `src/consumo/registro-eventos.service.ts` | Guardar el evento y sus avisos |
| Modificar | `src/consumo/procesador-eventos.service.ts` y `src/consumo/consumo.module.ts` | Terminar sin hacer nada si el evento está repetido |
| Crear | `test/consumo/registro-eventos.service.spec.ts` y `test/consumo/procesador-eventos.service.spec.ts` | Pruebas unitarias |
| Crear | `scripts/verificar-registro.mjs` | Verificación con PostgreSQL real |
| Modificar | `package.json` | Comandos `migrate:deploy` y `verify:registro` |
| Modificar | `Dockerfile` y `docker-compose.yml` | Aplicar la migración antes de arrancar |
| Modificar | `README.md`, `.env.example` y, en la raíz, `.env.example` y `docs/deployment.md` | Uso y aviso de activación |

## Tareas

- [x] Crear las tablas y su migración. Criterio 1.
- [x] Guardar el evento y sus avisos en una transacción. Criterios 2 y 4.
- [x] Aplicar la migración en Docker Compose. Criterio 5.
- [x] Añadir pruebas unitarias y verificación real.
- [x] Conectar el guardado al consumidor, tras integrar #311. Criterio 3.
- [x] Actualizar el README del servicio, la guía de despliegue y el aviso de activación (#313 en vez de #312).

## Comprobaciones

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Unitarias | `pnpm test` | 97 correctas tras integrar `dev`; 7 son de este cambio |
| Compilación, tipos y lint | `pnpm build`, `pnpm typecheck` y `pnpm lint` | Correctos |
| Esquema de Prisma | `pnpm prisma:validate` | Correcto |
| PostgreSQL real | `pnpm verify:registro` | Correcta |
| Consumidor y correo | `pnpm verify:consumidor` y `pnpm verify:correo` | Correctas |
| Compose | `up --build --wait notification-service` | Migración aplicada y servicio saludable |
| Compose, consumidor encendido | `up --build --wait notification-service rabbitmq` | Evento repetido confirmado; evento nuevo en reintentos |
| Compose sin perfil | `docker compose config --services` | Los cinco servicios anteriores |

La verificación real inicia un PostgreSQL temporal en Docker. Comprobó la migración repetida, una entrega repetida, veinte parejas de entregas simultáneas, un fallo a mitad, un evento sin avisos y la respuesta del procesador a un evento repetido y a uno nuevo.

Compose se probó en un proyecto separado con los valores de `.env.example`, cambiando los puertos y, para la prueba con RabbitMQ, encendiendo el consumidor. Con un evento ya registrado, las tres colas quedaron vacías y no se creó ningún aviso. Uno nuevo pasó a la cola de reintentos sin registrarse; no se esperó a los cinco reintentos de un minuto, porque `verify:consumidor` ya comprueba el paso a fallidos con esperas cortas. No se ha probado con eventos del backend (#315).

## Decisiones

- Hasta #313, el procesador no registra los eventos nuevos: hacerlo sin avisos los daría por procesados y se perderían.
- La restricción única de PostgreSQL evita los duplicados. Comprobarlo antes solo ahorra trabajo: no basta con dos entregas simultáneas.
- Los intentos, las fechas de envío y el identificador del proveedor se añadirán con los envíos (#317 y #318).
