# 2026-11-22 — Plan de implementación: geocodificar direcciones de incidencias

- Objetivo: asociar automáticamente una dirección fiable a las coordenadas de una incidencia sin cambiar los consumidores.
- Arquitectura: servicio Nest de geocodificación inversa con Nominatim, integrado antes de la transacción actual.
- Herramientas: Node.js 22, NestJS 12, Prisma 7.10.1, Vitest y `fetch` nativo.
- Especificación: [Contrato y criterios](spec.md).
- Rama: `feature/210-normalizar-direcciones`.
- Estado: implementado y verificado, incluido el ajuste de latencia; no desplegado.

## Restricciones generales

- No modificar `frontend-mobile/` ni `frontend-web/`.
- Mantener la petición y la estructura pública de respuesta de `POST /incidents`.
- No añadir entidad ni migración: conservar `Address`, su clave compuesta y la FK opcional desde `IncidentLocation`.
- No ejecutar peticiones reales a Nominatim, migraciones ni servicios externos durante las pruebas.
- La consulta externa no debe ejecutarse dentro de una transacción SQL ni impedir la creación si falla.
- La petición al geocodificador transmite coordenadas precisas a un tercero; no enviar texto de la incidencia ni datos de identidad.
- El servicio público Nominatim no debe recibir más de una consulta por segundo desde una instancia.

## Focos de revisión

| Riesgo | Tarea y caso unitario |
| --- | --- |
| Número, código postal o distrito ausente | La normalización devuelve `null` sin inventar valores. |
| Caída del geocodificador | La incidencia se guarda con `location.address: null`. |
| Respuesta HTTP con cuerpo bloqueado | Timeout cubre `fetch` y `response.json()`; la incidencia se guarda sin dirección. |
| Espera en cola bloqueada | La solicitud abandona la cola al segundo y nunca llama al proveedor después; la incidencia se guarda sin dirección. |
| Dirección manual sobrescrita | El servicio de incidencias no consulta al geocodificador cuando recibe `address`. |
| Repetición de coordenadas | El servicio reutiliza la respuesta cacheada sin repetir `fetch`. |
| Cambios accidentales en consumidores | Revisar el listado de archivos modificados y confirmar cero cambios frontend. |

## Mapa de archivos

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | `backend/src/incidents/services/geocodificacion-inversa.service.ts` | Consulta, mapeo, limitación y caché. |
| Modificar | `backend/src/incidents/incidents.service.ts`, `backend/src/incidents/incidents.module.ts`, `backend/src/incidents/incidents.controller.ts` | Integrar resolución, registrar el servicio y describir el comportamiento en Swagger. |
| Crear/modificar | `backend/test/incidents/services/geocodificacion-inversa.service.spec.ts`, `backend/test/incidents/services/geocodificador-inverso.fake.ts`, pruebas de servicios de incidencias | Aislar el proveedor y comprobar el comportamiento. |
| Modificar | `.env.example`, `backend/.env.example`, `backend/README.md` | Documentar opciones y límites del proveedor en entorno local y Compose. |
| Modificar | `database/diagram.dbml`, `backend/prisma/schema.prisma` | Mantener sincronizado el significado de `Address.street`, sin alterar columnas. |
| Modificar | `backend/docs/spec/endpoint/post-incidents/README.md` | Actualizar el comportamiento observable del endpoint. |
| Crear | `MSG.md` | Propuesta de título y descripción para la PR, incluido el pendiente de coordinación. |
| Crear/actualizar | Esta especificación y este plan | Registrar requisitos, tareas y resultados reales. |

## Tarea 1: servicio de geocodificación

**Archivos:** servicio Nest y pruebas unitarias propias.

**Interfaces:** `resolver(latitude, longitude): Promise<IncidentAddress | null>`.

- [x] Normalizar vía, número, código postal y distrito sin inventar componentes.
- [x] Añadir cabeceras identificativas, timeout, caché y límite de frecuencia.
- [x] Probar mapeo, rechazo de resultados incompletos, cabeceras, caché, deduplicación y fallo de red mediante dobles.

## Tarea 2: integración backend y documentación

**Archivos:** servicio y módulo de incidencias, endpoint, modelo DBML y documentación del backend.

- [x] Priorizar una dirección manual y consultar solo cuando se omite.
- [x] Ejecutar la consulta antes de la transacción y persistir el resultado usando el `upsert` existente.
- [x] Registrar el geocodificador como proveedor Nest e inyectar un doble en pruebas.
- [x] Documentar configuración, compatibilidad, política de fallos y semántica de `street`.

## Revisión de latencia del POST

- Observación: la consulta externa se ejecuta durante `POST /incidents`; una cola de hasta cinco segundos más el timeout del proveedor podía acercar la respuesta al timeout de diez segundos del cliente móvil y activar su fallback al mock.
- Decisión: mantener la geocodificación síncrona y limitar a un segundo la espera en cola. Si se supera, se omite la búsqueda y se guarda la incidencia con `location.address: null`; se conserva el límite de una consulta por segundo a Nominatim.
- [x] Reducir el tiempo máximo de cola y probar que una consulta vencida no llama al proveedor ni bloquea el alta.
- [x] Actualizar la especificación y la ficha de `POST /incidents`.

## Revisión de PR y sincronización con `dev` (2026-12-12)

- [x] Resolver el conflicto de `IncidentsModule` conservando mapa, auditoría y geocodificador.
- [x] Resolver conflictos de `IncidentsService` y pruebas conservando la autenticación y auditoría nuevas de `dev`, además de la geocodificación.
- [x] Corregir el User-Agent con el identificador de repositorio `PulsadorUrbano/urban-pulse` en el valor por defecto y ambos ejemplos de entorno.
- [x] Mover esta especificación y el plan a una carpeta de feature conjunta.
- [ ] Confirmar con el equipo la aceptación del envío de coordenadas a Nominatim; no se registra como confirmado hasta recibir esa respuesta.
- [x] Añadir cobertura de timeout durante lectura del cuerpo y expiración de espera en cola, incluyendo alta de incidencia sin dirección.

La rama se sincronizó mediante el merge `0ce7abb6` con la punta actual de `origin/dev` (`168fcd0f`). Los archivos frontend que aparecen por el merge provienen de esa rama; no se modificaron como parte de este feature. La comparación neta contra `origin/dev` no muestra cambios bajo `frontend-mobile/` ni `frontend-web/`.

## Comprobaciones finales

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Unitarias | `pnpm.cmd test` desde `backend/` | Correcto: 39 archivos, 564 pruebas |
| Compilación | `pnpm.cmd run build` desde `backend/` | Correcto; Prisma Client generado y Nest compilado |
| Lint | `pnpm.cmd run lint` desde `backend/` | Código 0; dos advertencias preexistentes en pruebas de seed y autenticación |
| Formato | `pnpm.cmd exec prettier --check` sobre TypeScript afectados | Correcto |
| Diff | `git diff --check` desde la raíz | Correcto para los cambios propios; Git advierte normalización LF/CRLF en Windows |

- [x] Revisar que el contrato y los modelos documentados coinciden con el código.
- [x] Comparar el diff de feature contra el `origin/dev` integrado y confirmar que no quedan cambios propios en frontends.

## Confirmación de implementación

- Estado final: Implementado y verificado técnicamente; confirmación de coordinación pendiente.
- Fecha de revisión: 2026-12-12.
- Resultado entregado: geocodificación inversa best-effort, timeouts completos, documentación reorganizada, mensaje de PR y merge de `dev` con conflictos resueltos.

| Criterio de aceptación | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1 | `test/incidents/services/incidents.service.spec.ts`: dirección automática persistida, verificada tras el merge | Cumplido |
| 2 | `test/incidents/services/incidents.service.spec.ts`: dirección manual evita consulta, verificada tras el merge | Cumplido |
| 3 | Pruebas de respuesta incompleta, fallo externo y timeout del cuerpo; el alta permanece exitosa | Cumplido |
| 4 | Merge `0ce7abb6`, esquema Prisma sin cambios estructurales y diff frontend vacío frente a `origin/dev` | Cumplido |
| 5 | `incidents.service.spec.ts` comprueba alta sin dirección en cola vencida y cuerpo JSON bloqueado; suite 564/564 | Cumplido |

- Comprobaciones: `pnpm.cmd test` (564/564); `pnpm.cmd run build` (correcto); `pnpm.cmd run lint` (código 0, dos advertencias previas); Prettier (correcto); `git diff --check` (correcto para cambios propios).
- Decisiones y desviaciones: no se añadieron columnas ni migraciones; `Address.street` representa la línea completa con vía y número. Se restauró `amqplib` incluido en el lockfile de `dev` antes de compilar; no se modificaron manifiestos ni lockfile en esta revisión.
- Limitaciones y pendientes: no se contactó con Nominatim en las pruebas. La coordinación del envío de coordenadas al tercero debe confirmarla el equipo. La frecuencia y caché son por proceso; varias réplicas requieren limitación compartida o un proveedor/servicio propio.

### Verificación del ajuste de cola (2026-11-30)

- [x] `./node_modules/.bin/vitest run`: 29 archivos y 361 pruebas correctas.
- [x] `./node_modules/.bin/prisma generate --config prisma7.config.ts` y `./node_modules/.bin/nest build`: correctos.
- [x] `./node_modules/.bin/oxlint --type-aware src/ test/`: código 0; dos advertencias preexistentes en `test/dev-seed/services/dev-seed.service.spec.ts` y `test/auth/services/auth.service.spec.ts`.
- [x] Prettier sobre los dos archivos TypeScript modificados y `git diff --check`: correctos.
- Nota de entorno: `pnpm` no está disponible en esta sesión Linux; se ejecutaron los binarios locales equivalentes de `backend/node_modules/.bin` sin modificar manifiestos ni lockfile.
- Efecto esperado: la espera máxima en cola queda en un segundo, por lo que cola más timeout del proveedor suma como máximo 3,5 segundos antes del resto del trabajo backend. Esto reduce el riesgo referido, pero no elimina timeouts causados por una red o persistencia lentas.
- Resultado real: las comprobaciones anteriores pasaron. La primera ejecución de la suite, antes de regenerar Prisma, falló porque el cliente generado local no exportaba `AddressDistrict`; tras regenerarlo, pasó la suite completa.
