# 2026-11-29 — Plan de implementación: mejoras del mapa móvil

- Objetivo: eliminar las peticiones de detalle por marcador sin ampliar permisos.
- Arquitectura: extender el listado existente y reutilizar el detalle para fotos bajo demanda.
- Herramientas: NestJS, Prisma y Vitest existentes; Expo, React Native y Jest existentes.
- Especificación: [contrato y criterios](spec.md). Rama: `feat/include-map-limitations`.
- Estado: en curso. Responsable humano pendiente; asistente Codex, modelo GPT-6 (versión exacta no disponible).

## Restricciones y revisión

Sin frontend web, nuevas dependencias, cambios de esquema ni ampliación de acceso. Mantener compatibilidad del listado, cursores y mock. Revisar ubicación nula, categorías nulas, errores de sesión, cambios de cuenta y páginas múltiples.

## Tareas

La continuación móvil se coordina en [la issue #223](https://github.com/PulsadorUrbano/urban-pulse/issues/223), asignada a Sofía Si Villalba (@Soviji13). Esta entrega publica la primera parte del backend; no cierra esa issue.

- [ ] Backend: ampliar selección y respuesta de `backend/src/incidents/incidents.service.ts` y tipos en `incident.ts`; mantener autorización en `incidents.controller.ts`. Añadir unitarias de campos, nulos y aislamiento; actualizar `backend/docs/spec/endpoint/get-incidents/README.md` y OpenAPI.
- [ ] Móvil: actualizar `src/services/incident.service.ts`, tipos de resumen y mapa, hook y hoja para cargar el detalle solo al seleccionar. Mantener mock, filtros y recarga. Añadir pruebas unitarias de páginas, selección, error y cambio de cuenta.
- [ ] Decidir el significado del filtro de assets y documentar una entrega posterior cuando haya una fuente o catálogo acordado.
- [ ] Confirmar visibilidad de incidencias ajenas, ubicación y fotos antes de diseñar o implementar acceso adicional.
- [ ] Revisar icono y datos del mock con el equipo; no inventar recursos.
- [ ] Ejecutar build, lint y unitarias de backend; lint, typecheck y pruebas de móvil. Registrar comandos y resultados reales.
- [ ] Comprobar manualmente backend real, Android e iOS cuando se disponga de entornos; registrar resultados y pendientes.

## Confirmación de implementación

Primera parte: el listado devuelve categoría, asset y coordenadas sin ampliar los permisos. Se añadió una prueba que falló antes del cambio y pasa después. En backend se ejecutaron `pnpm run build` y `pnpm test` (28 archivos, 364 pruebas correctas), y `pnpm run lint` (sin errores, dos avisos en pruebas existentes). Quedan pendientes la conexión móvil y los casos adicionales de nulos y autorización. No se han realizado pruebas en dispositivos ni contra servicios reales en esta rama.
