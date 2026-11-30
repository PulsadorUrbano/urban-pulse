# 2026-11-30 - Plan: mapa municipal por ventana visible

- Desarrollador responsable: CodeJose21.
- Asistente de IA: Codex.
- Modelo exacto: no disponible en la sesión.
- Rama: `feature/mapa-incidencias-backend`, creada desde `dev` en GitHub.
- Especificación: [Contrato y criterios](spec.md).
- Estado: implementado con verificación pendiente.

## Restricciones y preparación

- [x] Leer instrucciones, diseño, ADR, guard, validación del listado, esquema y contratos existentes.
- [x] Confirmar alcance de backend y preservar frontend y cambios locales de ADR 0001 y 0003.
- [x] Revisar NestJS 12 y Prisma 7. Context7 no disponible; referencias oficiales consultadas en la especificación.
- [x] Crear rama independiente. La copia local sigue en `dev`: `.git` no admite escrituras en este entorno. Publicación mediante la conexión de GitHub.
- No ejecutar migraciones, conectar PostgreSQL/S3 ni realizar pruebas e2e o de integración. No instalar dependencias ni cambiar los lockfiles.

## Implementación

| Archivos desde la raíz | Responsabilidad |
| --- | --- |
| `backend/src/incidents/controllers/mapa-incidencias.controller.ts` | Ruta estática, guards y parámetros Swagger. |
| `backend/src/incidents/pipes/mapa-incidencias.pipe.ts` | Validación espacial y reutilización de filtros del listado. |
| `backend/src/incidents/services/mapa-incidencias.service.ts` | Ámbito y SQL parametrizado, agrupación previa al límite. |
| `backend/src/incidents/types/mapa-incidencias.ts` | Contrato público y tipos de consulta. |
| `backend/src/incidents/incidents.module.ts` | Registro del controlador antes de `/:id` y del servicio. |
| `backend/prisma/migrations/20261130000000_mapa_incidencias/migration.sql` | Extensión PostGIS e índice GiST sin nuevas columnas. |
| `backend/test/incidents/{controllers,pipes,services}/mapa-incidencias.*.spec.ts` | Unitarias de validación, autorización, SQL, límite y errores. |
| `backend/docs/spec/endpoint/get-incidents-map/README.md` y catálogo | Parámetros, permisos, ejemplos y despliegue. |

- [x] Definir contrato discriminado por modo, límites, filtros y ámbito de los seis roles municipales.
- [x] Implementar pipe, tipos, controlador y servicio sin alterar listado, detalle ni frontend.
- [x] Preparar migración espacial sin aplicarla.
- [x] Crear unitarias: entradas inválidas, roles, ámbito anterior a agrupación, parámetros SQL, truncamiento y errores internos.
- [x] Documentar ejemplos de ambos modos y límites iniciales del alcance.

## Comprobaciones

Se utilizaron los ejecutables ya instalados en `backend/node_modules/.bin/`. pnpm no está disponible en PATH y Corepack no pudo descargar pnpm 10.34.8 por `ENOTFOUND registry.npmjs.org`. No se modificaron dependencias.

La primera ejecución de Vitest quedó bloqueada por permisos de su directorio temporal. Se utilizó después un directorio temporal dentro de `backend/node_modules/.cache/`, sin cambiar la configuración versionada. El test del controlador se limitó a su propia ruta y guards para evitar cargar innecesariamente el módulo completo y sus dependencias de S3.

| Comprobación equivalente a los scripts del proyecto | Resultado real |
| --- | --- |
| `prisma generate --config prisma7.config.ts` | Correcto, cliente 7.10.1 regenerado; no conecta la base de datos. |
| `nest build` | Bloqueado por cuatro errores de módulos AWS ausentes en la instalación: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` y `@aws-sdk/cloudfront-signer`, referenciados en archivos existentes. |
| `oxlint --type-aware src/ test/` | Sin errores; dos advertencias en pruebas existentes de autenticación y seed. |
| `vitest run` | 401 pruebas correctas, una por timeout de 5 s en cambio de estado; tres suites no cargan por `@aws-sdk/client-s3` ausente. Las unitarias nuevas pasan dentro de esta ejecución. |
| Unitarias nuevas y revisión del timeout | 4 archivos y 55 pruebas correctas: las 42 nuevas del mapa y las 13 de cambio de estado. El timeout anterior no se reproduce en la ejecución dirigida. |
| Enlaces relativos y `git diff --check` | 15 enlaces relativos comprobados y diff sin errores de espacios. |

## Confirmación de implementación

- Fecha: 2026-11-30.
- Estado final: implementado con verificación pendiente.
- Criterios 1–6: cubiertos por implementación, contrato y las 42 unitarias nuevas. La revisión de consultas SQL con dobles no acredita ejecución real ni rendimiento de PostGIS.
- No se ha probado SQL real ni aplicado la migración. Quedan pendientes la validación de PostgreSQL/PostGIS e índice, rendimiento con 50.000 incidencias y la compilación/suite completa con las dependencias instaladas.
- Decisiones concretadas: cuadrícula geográfica de origen fijo, zoom 16, límite 500/1000 y `truncated`; no son mediciones de rendimiento ni valores impuestos por el diseño.
- No se amplían listado ni detalle: el analista puede leer el mapa pero su acceso al detalle sigue pendiente. El mapa móvil no cambia.
