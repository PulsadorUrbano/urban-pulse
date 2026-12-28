# 2026-12-25 — Plan de implementación: consulta interna de destinatarios de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Objetivo: que notificaciones pueda obtener el título de una incidencia y a quién avisar.
- Arquitectura: módulo `notificaciones` con guard, pipe, servicio y controlador; reutiliza `PrismaModule` y la validación de secretos de auditoría.
- Herramientas: NestJS 12, Prisma 7 y Vitest 4, ya instaladas.
- Especificación: [Contrato y criterios](spec.md).
- Rama: `feature/310-destinatarios-notificaciones`, creada desde `dev` en `286ae6ad`.
- Estado: implementado y verificado con pruebas unitarias.

## Restricciones generales

- Sin dependencias, migraciones ni cambios en contratos existentes.
- Solo pruebas unitarias; no conectar con la base real.
- No registrar correos ni el token en los logs.

## Focos de revisión

| Riesgo | Comprobación |
| --- | --- |
| Exponer correos sin autorización | Pruebas del guard: sin cabecera, token incorrecto y token sin configurar |
| Avisar a quien no corresponde | Pruebas del servicio por tipo de aviso, reasignación y cuentas inactivas |
| Devolver datos de más | Prueba de la respuesta exacta |
| Mostrar el secreto en un error | Prueba de la configuración |

## Mapa de archivos

Rutas relativas a `backend/`.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | `src/notificaciones/configuracion.ts` | Validar el token |
| Crear | `src/notificaciones/guards/acceso-notificaciones.guard.ts` | Comprobar el token |
| Crear | `src/notificaciones/pipes/destinatarios.pipe.ts` | Validar la consulta |
| Crear | `src/notificaciones/services/destinatarios.service.ts` | Obtener título y destinatarios |
| Crear | `src/notificaciones/controllers/destinatarios.controller.ts` | Ruta HTTP |
| Crear | `src/notificaciones/types/destinatarios.ts` | Tipos compartidos |
| Crear | `src/notificaciones/notificaciones.module.ts` | Registrar los componentes |
| Modificar | `src/app.module.ts` | Incorporar el módulo |
| Modificar | `src/consultas-auditoria/privacidad.ts` | Excluir `/internal` de la telemetría |
| Crear | `test/notificaciones/` | Pruebas unitarias |
| Modificar | `.env.example` y `../.env.example` | Documentar la variable |
| Crear | `docs/spec/endpoint/get-internal-incidents-id-recipients/README.md` | Ficha del endpoint |

## Preparación

- [x] Leer `AGENTS.md`, los archivos afectados y el estado de Git.
- [x] Consultar el catálogo de endpoints.
- [x] Registrar el estado inicial: `pnpm run build` correcto y 688 pruebas unitarias correctas.

## Tarea 1: acceso con token propio

**Criterios cubiertos:** 5, 6 y 8.

- [x] Validar la configuración al arrancar.
- [x] Implementar el guard con comparación en tiempo constante.
- [x] Excluir la ruta de la telemetría.
- [x] Añadir sus pruebas.

## Tarea 2: validación de la consulta

**Criterios cubiertos:** 7.

- [x] Implementar el pipe y sus pruebas.

## Tarea 3: consulta de destinatarios

**Criterios cubiertos:** 1, 2, 3, 4 y 7.

- [x] Implementar el servicio y sus pruebas.
- [x] Implementar el controlador y registrar el módulo.

## Tarea 4: documentación

- [x] Crear la ficha del endpoint y añadirla al catálogo.
- [x] Documentar la variable en los dos ejemplos de entorno.

## Comprobaciones finales

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Unitarias | `pnpm test` | 727 correctas en 53 archivos; 688 antes del cambio |
| Compilación | `pnpm run build` | Correcta |
| Lint | `pnpm run lint` | Sin errores; dos avisos previos en archivos ajenos |
| Diff, desde la raíz | `git diff --check` | Correcto |

Se hizo además una comprobación HTTP puntual del módulo compilado, con Prisma simulado y sin servicios externos. Confirmó los códigos 200, 400, 401 y 404, que el token se comprueba antes de consultar la base, la cabecera `no-store` y la ausencia en Swagger. No forma parte de la suite.

## Confirmación de implementación

- Estado final: implementado y verificado dentro del alcance unitario.
- Fecha de revisión: 2026-12-25.
- Resultado entregado: `GET /internal/incidents/:id/recipients`, protegido con un token propio.

| Criterio | Evidencia | Resultado |
| --- | --- | --- |
| 1. Alta al personal activo | `destinatarios.service.spec.ts` | Cumplido |
| 2. Asignación al técnico vigente | `destinatarios.service.spec.ts` | Cumplido |
| 3. Resolución a quien la creó | `destinatarios.service.spec.ts` | Cumplido |
| 4. Sin datos adicionales | `destinatarios.service.spec.ts` | Cumplido |
| 5. Acceso con token | `acceso-notificaciones.guard.spec.ts` | Cumplido |
| 6. Configuración inválida | `configuracion.spec.ts` y `destinatarios.controller.spec.ts` | Cumplido |
| 7. Errores 400 y 404 | `destinatarios.pipe.spec.ts`, `destinatarios.service.spec.ts` y comprobación HTTP | Cumplido |
| 8. Fuera de Swagger y telemetría | `privacidad.spec.ts` y comprobación HTTP | Cumplido |

- Decisiones y desviaciones: la carpeta usa la fecha real de inicio, 2026-12-25, en lugar del 24 previsto. No se consultó Context7 porque no estaba disponible en la sesión; se siguieron los patrones existentes en el backend.
- Limitaciones y pendientes: las consultas no se han ejecutado contra PostgreSQL real (#315) y todavía no hay consumidor (#313). Cerrar `/api/internal/` en Nginx queda como mejora aparte.
