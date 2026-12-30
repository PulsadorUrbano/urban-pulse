# 2026-12-30 — Plan de implementación: consumidor idempotente de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Comportamiento y criterios](spec.md).
- Rama: `feature/312-consumidor-idempotente`, creada desde `dev` en `0c5ead17`.
- Estado: tablas, migración y guardado implementados; falta conectarlos al consumidor de #311.

## Mapa de archivos

Rutas relativas a `notification-service/`, salvo `docker-compose.yml`.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Modificar | `prisma/schema.prisma` | Modelos |
| Crear | `prisma/migrations/` | Migración |
| Crear | `src/consumo/registro-eventos.service.ts` | Guardar el evento y sus avisos |
| Crear | `test/consumo/registro-eventos.service.spec.ts` | Pruebas unitarias |
| Crear | `scripts/verificar-registro.mjs` | Verificación con PostgreSQL real |
| Modificar | `package.json` | Comandos `migrate:deploy` y `verify:registro` |
| Modificar | `Dockerfile` y `docker-compose.yml` | Aplicar la migración antes de arrancar |

## Tareas

- [x] Crear las tablas y su migración. Criterio 1.
- [x] Guardar el evento y sus avisos en una transacción. Criterios 2 y 4.
- [x] Aplicar la migración en Docker Compose. Criterio 5.
- [x] Añadir pruebas unitarias y verificación real.
- [ ] Conectar el guardado al consumidor, tras integrar #311. Criterio 3.
- [ ] Actualizar el README del servicio, la guía de despliegue y el aviso de activación (#313 en vez de #312).

## Comprobaciones

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Unitarias | `pnpm test` | 25 correctas; 21 antes del cambio |
| Compilación, tipos y lint | `pnpm build`, `pnpm typecheck` y `pnpm lint` | Correctos |
| PostgreSQL real | `pnpm verify:registro` | Correcta |
| Compose | `up --build --wait notification-service` | Migración aplicada y servicio saludable |
| Compose sin perfil | `docker compose config --services` | Los cinco servicios anteriores |

La verificación real inicia un PostgreSQL temporal en Docker. Comprobó la migración repetida, una entrega repetida, veinte parejas de entregas simultáneas, un fallo a mitad y un evento sin avisos.

Compose se probó en un proyecto separado con los valores de `.env.example`, cambiando solo los puertos.

## Decisiones

- La restricción única de PostgreSQL evita los duplicados. Comprobarlo antes solo ahorra trabajo: no basta con dos entregas simultáneas.
- Los intentos, las fechas de envío y el identificador del proveedor se añadirán con los envíos (#317 y #318).
