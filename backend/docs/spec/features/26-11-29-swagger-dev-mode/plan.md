# 2026-11-29 — Plan: acceso libre durante el desarrollo

- Especificación: [spec.md](spec.md). Rama: `feat/swagger-dev-mode`.
- Responsable humano pendiente; asistente Codex, modelo GPT-6.1-sol.
- Arquitectura: función central de configuración; guards reutilizados con identidad del seed; excepciones de autorización en transiciones y fotos. Sin nuevas dependencias.

## Restricciones y riesgos a comprobar

No confundir permiso con reglas de dominio. Verificar false/ausente, valores inválidos, producción, JWT inválido, recursos inexistentes, fotos ajenas y las comprobaciones dentro de la transacción. Mantener firma pública de servicios y no aceptar bypass desde cabeceras o cuerpos.

## Tareas

- [x] Añadir función central y validación de arranque en ConfigModule; probar configuración y JWT.
- [x] Probar y adaptar AccesoIncidenciasGuard para identidad admin/ciudadano de desarrollo; conservar la ruta normal.
- [x] Probar la transición exclusiva de técnico y las dos comprobaciones de propiedad de fotos; omitir solo autorización en modo activo.
- [x] Probar y adaptar el documento Swagger; actualizar ejemplos de entorno y README.
- [x] Asegurar que el fallo del seed impide arrancar en modo activo.
- [x] Ejecutar build, lint, unitarias y diff --check. Revisar el diff final y registrar resultados.

## Verificación

Se observaron fallos antes del cambio para JWT ausente/inválido, roles, fotos ajenas, transición de técnico y fallo/identidades inválidas del seed; pasan después del cambio. La suite completa pasa: 30 archivos y 387 pruebas. `pnpm run build` pasa; `pnpm run lint` termina sin errores, con los dos avisos existentes en dev-seed.service.spec.ts y auth.service.spec.ts. `git diff --check` pasa.

Una revisión independiente de solo lectura no encontró fallos bloqueantes en configuración, guards, fotos, transiciones, seed y Swagger. No se han ejecutado llamadas con servicios reales ni se ha validado en navegador. La entrega se publica desde la rama solicitada para revisión mediante PR hacia dev.
