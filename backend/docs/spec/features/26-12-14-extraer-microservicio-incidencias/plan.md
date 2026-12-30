# 2026-12-14 - Plan de implementación del servicio de incidencias sobre la base actual

- Objetivo: añadir un arranque exclusivo para incidencias que utilice la base actual.
- Arquitectura: dos puntos de entrada del mismo backend, con configuración, dominio y persistencia reutilizados.
- Herramientas: NestJS, TypeScript, Prisma, Vitest y pnpm fijados por el proyecto.
- Desarrollador responsable: pendiente de asignación.
- Asistente de IA: Codex. Coordinación de la implementación con GPT-6.2 Sol.
- Rama: `feature/servicio-incidencias`.
- Estado: arranque dedicado implementado; adaptación a dev revisada, validación de la última integración pendiente de CI.
- Especificación: [Contrato y criterios](spec.md).

## Preparación

- [x] Revisar las instrucciones del repositorio y del backend y el estado de Git.
- [x] Identificar las rutas de incidencias y categorías, el registro de JWT y las dependencias de persistencia.
- [x] Revisar Compose y el volumen `pgdata` para preservar la conexión y los datos actuales.

## Tareas

- [x] Separar el registro de la validación JWT de los controladores de autenticación. Mantener el comportamiento de ambos puntos de entrada.
- [x] Compartir la configuración del arranque e incorporar la composición de incidencias con sus módulos de salud, persistencia, autorización y fotos.
- [x] Añadir `pnpm run start:incidencias` para ejecutar el segundo punto de entrada compilado. Conservar los comandos que usa el despliegue actual.
- [x] Comprobar mediante pruebas unitarias pertinentes que las composiciones registran los módulos esperados. Reutilizar la cobertura existente para reglas, permisos y almacenamiento.
- [x] Ejecutar build, lint, unitarias y revisión del diff desde el repositorio correspondiente.

## Mapa de cambios

| Ubicación | Responsabilidad |
| --- | --- |
| `backend/src/main.ts` y `backend/src/main-incidencias.ts` | Arranques habitual y exclusivo de incidencias. |
| `backend/src/configuracion/` y módulos raíz | Configuración y composición de los dos arranques. |
| `backend/src/auth/` y `backend/src/incidents/incidents.module.ts` | Registro de JWT reutilizable con autenticación HTTP opcional según el arranque. |
| `backend/package.json` | Comando de arranque de incidencias. |
| `backend/test/` | Pruebas unitarias pertinentes. |

## Restricciones

- Preservar el esquema Prisma, las migraciones, la configuración de conexión y las referencias a fotos. Mantener los cambios locales ajenos.
- La conmutación de tráfico, Compose y la construcción de otros servicios quedan fuera de alcance.
- Las pruebas de integración o e2e y los ensayos con datos reales requieren una petición expresa. Durante esta tarea se utilizan comprobaciones estáticas y unitarias.

## Confirmación de implementación

Se incorporaron `src/main-incidencias.ts`, el módulo raíz de incidencias,
la configuración de arranque compartida y el módulo de validación JWT.
El README documenta cómo ejecutar el servicio y el arranque habitual.

- `pnpm run build` generó ambos puntos de entrada.
- `pnpm run lint` finalizó sin errores y con dos avisos existentes en pruebas.
- `pnpm test` aprobó 389 pruebas en 31 archivos. Las pruebas nuevas verifican
  las rutas de ambos arranques mediante la composición de Nest y su documento
  Swagger, con Prisma y Observe simulados.
- `git diff --check` pasó. La implementación conserva Compose, el esquema y
  las migraciones existentes.
- La validación con tráfico, base de datos y almacenamiento reales queda
  pendiente del despliegue. El arranque dedicado valida tokens ya emitidos;
  la emisión sigue disponible en el arranque habitual.

## Preparación de la PR sobre dev

- Base revisada: `e13ded05acb3495244622b547da8ec840b5c0ff0`.
- Se conserva el mapa, el módulo de auditoría, la geocodificación, los scripts del manifiesto y `enableShutdownHooks` incorporados en dev.
- La prueba de composición incluye ahora `GET /incidents/map` en ambos arranques.
- Los resultados de 389 pruebas, build y lint anteriores corresponden a la implementación inicial. La adaptación a dev se ha revisado estáticamente; repetir las comprobaciones en CI. La copia de validación no dispone de las dependencias añadidas por dev (`amqplib`) y el entorno bloquea su descarga.
- El checkout original conserva sus cambios locales y la modificación ajena del ADR, que queda fuera de esta PR.

## Resolución de conflictos sobre dev (2026-12-28)

- Base incorporada: `0c5ead17ad1c7b3bc9de54d4c6f7d814c7705438`.
- Se conserva el proveedor de contexto urbano en ambos arranques y el filtro de privacidad de telemetría en el módulo compartido.
- El arranque habitual mantiene autenticación, consultas de auditoría, dispositivos push y consulta interna de destinatarios; el módulo JWT se reexporta desde autenticación para conservar su contrato.
- La prueba de composición comprueba las rutas de contexto, auditoría y dispositivos y la presencia del controlador interno solo en el arranque habitual.
- No se cambia Compose, el esquema ni las migraciones. No se ejecutan servicios reales.
