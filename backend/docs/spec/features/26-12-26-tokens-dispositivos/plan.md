# 2026-12-26 — Plan de implementación: tokens push de los dispositivos

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Objetivo: guardar a qué móviles se pueden enviar los avisos de cada ciudadano.
- Arquitectura: módulo `dispositivos` con pipe, servicio y controlador, y una tabla nueva.
- Herramientas: NestJS 12, Prisma 7 y Vitest 4, ya instaladas.
- Especificación: [Contrato y criterios](spec.md).
- Rama: `feature/321-tokens-dispositivos`, creada desde `dev` en `286ae6ad`.
- Estado: implementado y verificado.

## Restricciones generales

- Sin dependencias nuevas ni cambios en contratos o tablas existentes.
- No conectar con la base del proyecto.
- No registrar tokens en los logs.

## Focos de revisión

| Riesgo | Comprobación |
| --- | --- |
| Avisar a quien ya no usa el móvil | Prueba de cambio de persona |
| Borrar el móvil de otra persona | Prueba de borrado ajeno |
| Duplicados por registros simultáneos | Ocho registros a la vez en PostgreSQL embebido |
| Acceso sin permiso | Pruebas HTTP de 401 y 403 |

## Mapa de archivos

Rutas relativas a `backend/`.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Modificar | `prisma/schema.prisma` | Modelo `DispositivoPush` |
| Crear | `prisma/migrations/20261226000000_dispositivos_push/migration.sql` | Tabla `push_devices` |
| Crear | `src/dispositivos/` | Módulo, controlador, servicio, pipe y DTO |
| Modificar | `src/app.module.ts` | Incorporar el módulo |
| Crear | `test/dispositivos/` | Pruebas unitarias |
| Crear | `docs/spec/endpoint/put-devices-push-token/README.md` | Ficha del endpoint |
| Crear | `docs/spec/endpoint/delete-devices-push-token/README.md` | Ficha del endpoint |
| Modificar | `docs/spec/endpoint/README.md` | Catálogo |

## Tareas

- [x] Registrar el estado inicial: 688 pruebas unitarias correctas.
- [x] Crear el modelo y la migración. Criterios 1, 2 y 3.
- [x] Implementar el pipe y sus pruebas. Criterio 5.
- [x] Implementar el servicio y sus pruebas. Criterios 1, 2 y 3.
- [x] Implementar el controlador y sus pruebas. Criterio 4.
- [x] Comprobar la captura de la telemetría. Criterio 6.
- [x] Documentar los endpoints.

## Comprobaciones finales

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Unitarias | `pnpm test` | 719 correctas en 51 archivos; 688 antes del cambio |
| Compilación | `pnpm run build` | Correcta |
| Lint | `pnpm run lint` | Sin errores; dos avisos previos en archivos ajenos |
| Diff, desde la raíz | `git diff --check` | Correcto |

Comprobación puntual en PostgreSQL embebido (PGlite), fuera de la suite: se aplicó el SQL de todas las migraciones excepto `20261130000000_mapa_incidencias`, porque PGlite no incluye PostGIS. `prisma migrate diff` no encontró diferencias con el esquema. El servicio compilado registró, repitió, reasignó y eliminó móviles correctamente, también con ocho registros simultáneos, y el borrado en cascada funcionó.

## Confirmación de implementación

- Estado final: implementado y verificado dentro del alcance indicado.
- Fecha de revisión: 2026-12-26.
- Resultado entregado: `PUT` y `DELETE /devices/push-token`.

| Criterio | Evidencia | Resultado |
| --- | --- | --- |
| 1. Registro sin duplicados | `dispositivos.service.spec.ts` y PostgreSQL embebido | Cumplido |
| 2. Cambio de persona | `dispositivos.service.spec.ts` y PostgreSQL embebido | Cumplido |
| 3. Borrado solo del propio | `dispositivos.service.spec.ts` y PostgreSQL embebido | Cumplido |
| 4. Acceso | `dispositivos.controller.spec.ts` | Cumplido |
| 5. Validación | `token-push.pipe.spec.ts` | Cumplido |
| 6. Sin tokens en registros | Revisión del código: no hay logs propios y Observe no captura cuerpos por defecto | Cumplido |

- Decisiones y desviaciones: no se consultó Context7 porque no estaba disponible en la sesión; se siguieron los patrones existentes en el backend.
- Limitaciones y pendientes: no se ha probado con el PostgreSQL de Docker Compose. Ningún cliente usa todavía estas rutas (#317).
