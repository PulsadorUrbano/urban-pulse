# Plan de implementación — Unificación de incidencias (#337)

- Fecha: 2027-01-01. Última revisión: 2027-01-02.
- Estado: fases 1-7 hechas y verificadas en local; quedan las comprobaciones del apartado 9 marcadas como pendientes.
- Responsable principal: Jose (CodeJose21). Participación: Sofía Si Villalba Jiménez (Soviji13).
- Especificación: [spec.md](spec.md). Requisito #16 y [ADR 0008](../../../adr/0008-unificacion-incidencias.md).
- Rama integradora creada desde dev: `feature/337-unificacion-reportes`.

## 1. Organización

| Fase | Issue | Entregable | Predecesoras |
| --- | --- | --- | --- |
| 0 | #337 | Decisiones y baseline | Ninguna |
| 1 | #338 | Modelo y migración | 0 |
| 2 | #339 | Buscador de candidatos | 1 |
| 3 | #340 | API de unión y separación, y cascada | 1 |
| 4 | #342 | Comprobar los avisos sin tocar notificaciones | 3 |
| 5 | #343 | Web municipal | 2, 3 |
| 6 | #344 | Comprobación del móvil | 3 |
| 7 | #345 | Verificación integral | 1-6 |
| Fuera | #341 | Auditoría de uniones, en un plan propio | 3 |

Las subramas `-backend`, `-frontend-web` y `-frontend-mobile` parten de la integradora, según CONTRIBUTING.md. Commits atómicos en español y PR final hacia `dev`. El requisito #16 se cierra por separado, cuando se verifique también la similitud.

**No se modifican** `notification-service/` ni `context-service/`. Si una fase lo necesitara, se para y se consulta.

Dependencias con trabajo abierto el 2027-01-02: la PR #346 cambia el listado y el mapa, y la PR #334 cambia la consulta interna de destinatarios. Ambas están ya en `dev` y en estas ramas.

## 2. Fase 0 — Decisiones y baseline (#337)

- [x] Acordar D1-D7.
- [x] Revisar en el código esquema, triggers, estados, asignación, eventos, destinatarios, contexto y mapa.
- [x] Baseline del backend el 2027-01-01 sobre `0e2cb119`: build y lint correctos (2 avisos previos) y 825 pruebas en 63 archivos.
- [x] Baseline el 2027-01-02: web, 371 pruebas; móvil, 1415 pruebas; tipos y lint correctos en ambos.
- [x] Rendimiento de mapa y listado con 50.000 incidencias: medido en la fase 7 comparando con y sin el filtro de hijas.

## 3. Fase 1 — Modelo y migración (#338)

- [x] Escribir primero la verificación de invariantes y comprobar que falla.
- [x] Añadir `Incident.principalId`, `CambioAgrupacion` y la migración aditiva con sus triggers.
- [x] Verificar sobre una base desechable: datos previos conservados, un solo nivel, concurrencia e historial inmutable.
- [x] Actualizar `database/diagram.dbml` y el README del backend.
- Comprobado el 2027-01-02: `verify:agrupacion` falló antes de la migración y pasa después; build, lint y 825 pruebas unitarias correctos. Ensayo con 10 incidencias ficticias; repetido con 50.000 en la fase 7.
- Salida: AC07 y las invariantes de la spec. No cambia ningún endpoint.

## 4. Fase 2 — Detección de similares (#339)

- [x] Crear un conjunto anotado de 36 parejas (18 duplicadas y 18 distintas): cercanas pero distintas, categoría desconocida, texto corto y sinónimos. Las reglas de estado, activo y agrupación se prueban aparte.
- [x] Implementar la preselección SQL, la puntuación con razones, los umbrales configurables y el endpoint paginado.
- [x] Medir precisión, cobertura, p95 y plan SQL.
- [x] Mantener el detector separado del alta, que no lo utiliza.
- [ ] Calibrar los umbrales con el equipo y con incidencias reales.
- Salida: AC06 y AC11.

Medido el 2027-01-02 con `verify:candidatos`, en local y con PostgreSQL 16:

| Puntuación mínima | Precisión | Cobertura |
| --- | --- | --- |
| 0.45 | 0.67 | 1.00 |
| 0.50 (por defecto) | 0.75 | 1.00 |
| 0.55 | 0.85 | 0.94 |
| 0.60 | 0.93 | 0.78 |
| 0.65 | 1.00 | 0.67 |

- Precisión@5 y @10: 1.00; precisión@18: 0.89.
- Se elige 0.50 porque una persona revisa cada sugerencia: es preferible descartar alguna a no ver un duplicado.
- Con 50.000 incidencias, unas 15.000 sin asignar: p95 de 1,1 s en la primera página y de 0,7 s al filtrar por incidencia. El coste está en comparar las zonas con muchas incidencias juntas. El límite aceptable queda por acordar (D7).

Límites: el conjunto es ficticio y lo ha escrito la misma parte que eligió los pesos, así que estos valores son optimistas. El fallo más claro son problemas distintos de la misma categoría y muy cercanos, como un banco roto junto a una fuente sin agua.

## 5. Fase 3 — API de agrupación (#340)

- [x] DTO, validación, permisos, OpenAPI y fichas del catálogo de endpoints.
- [x] Unión con sus reglas y puesta al día de la hija; separación; historial. Todo detrás de `INCIDENT_GROUPING_ENABLED`, desactivada por defecto.
- [x] Cascada de estado, prioridad y asignación, bloqueando primero la principal, y rechazo de cambios directos en las hijas.
- [x] Excluir las hijas del listado municipal y del mapa; mantenerlas en el listado de su ciudadano. El backend no tiene métricas propias: las de la web se revisan en la fase 5.
- [x] Destinatarios de `assigned`: lista vacía si la incidencia es hija.
- [x] Probar uniones simultáneas, unión frente a cambio de estado, reintentos, prioridad superior, activos distintos y estados no permitidos.
- Salida: AC01-AC05 en el backend; la parte visual corresponde a las fases 5 y 6.

Comprobado el 2027-01-02 con `verify:agrupacion`, que recorre la API por HTTP con JWT reales, sin DEV_MODE y con PostgreSQL 16: permisos por rol, las 12 combinaciones no permitidas, cascada con un evento v1 por incidencia, reversión completa si falla una hija y 15 rondas de operaciones simultáneas.

Al integrar `dev` se excluyeron también de `GET /incidents/worklist`, añadido en la PR #346.

## 6. Fase 4 — Avisos (#342)

- [x] Resolver un grupo con dos ciudadanos, y con dos incidencias de la misma persona: un aviso por incidencia.
- [x] Asignar o reasignar un grupo: un solo correo al técnico.
- [x] Unir una hija a una principal ya asignada: ningún correo adicional al técnico.
- [x] Confirmar que `notification-service/` no tiene cambios.
- Salida: AC08 y AC09.

Comprobado el 2027-01-02 con `verify:avisos-agrupacion`, que ejecuta el backend y el servicio de avisos reales con RabbitMQ, sus dos bases y Mailpit temporales; Expo se sustituye por un servidor local. Con un grupo de cuatro incidencias de dos personas:

- Unir y separar no avisan a nadie, tampoco al unir a una principal ya asignada.
- Resolver con RabbitMQ caído funciona. Al recuperarse llegan cuatro correos y cuatro push, cada uno con el enlace a la incidencia de quien lo recibe.
- La incidencia separada vuelve a avisar por su cuenta.
- Sin la regla de las hijas en el backend, la prueba falla: el técnico recibiría un correo por cada una.

`verify:flujo`, del propio servicio, también pasa. Límite: si se separa una hija antes de que se tramite su asignación, el técnico puede recibir también el correo de esa incidencia, que sigue siendo suya.

## 7. Fase 5 — Web municipal (#343)

- [x] Panel de sugerencias con razones, elección de principal, motivo y confirmación sin doble envío.
- [x] Hijas dentro del detalle de la principal, con opción de separar y recarga tras un conflicto.
- [x] Vista del contexto guardado (AEMET y otras fuentes) de la principal y de sus hijas.
- [x] Recuentos de listado, mapa y métricas por grupo.
- [x] Pruebas de permisos, errores, ausencia de candidatos y accesibilidad básica.
- Salida: AC01 y AC10.

Comprobado el 2027-01-02 en el navegador, con el backend real, una base temporal, datos ficticios y las cuentas de administración y de un técnico:

- Con un cambio ajeno mientras el diálogo estaba abierto, unir da un conflicto; se recargan los datos y se une sin volver a escribir el motivo.
- Al unir, el listado y el mapa pasan de cuatro incidencias a tres.
- Validar la principal cambia también la hija. Separarla la devuelve a su gestión propia.
- El técnico ve el grupo, pero no puede separar ni abrir las sugerencias.

La lista de hijas incluye ahora su contexto guardado, sin consultar el servicio externo. El detalle y los límites están en el [plan web](../../../../frontend-web/docs/spec/features/02-01-27-unificacion-reportes-web/plan.md). Falta recorrerlo con fotos: queda para la fase 7.

## 8. Fase 6 — Móvil (#344)

- [x] Comprobar que «Mis incidencias», el detalle, las fotos y los enlaces de los avisos funcionan con una hija sin cambios.
- [x] Comprobar que el mapa muestra una incidencia por grupo y no revela datos ajenos.
- [x] Corregir solo lo que falle.
- Salida: AC02 y AC10.

Comprobado el 2027-01-02 con la app en su versión web, el backend real, una base temporal y dos ciudadanos. No ha hecho falta cambiar la app: cada persona ve solo lo suyo, la hija conserva identificador, estado y fotos, y nada revela el grupo. El detalle está en la [nota de sesión](../../../../frontend-mobile/docs/2027-01-02-001-incidencias-agrupadas.md).

El endpoint del mapa da un punto por grupo también a la ciudadanía. La app todavía no lo usa: su mapa muestra las incidencias propias, así que dos reportes propios del mismo grupo son dos puntos.

## 9. Fase 7 — Verificación integral (#345)

- [x] Recorrer AC01-AC11 en un entorno aislado, con datos ficticios, roles reales y sin DEV_MODE.
- [x] Recorrer la web con fotos en la unión y en el detalle.
- [x] Registrar comandos, versión, resultados y defectos, también lo no ejecutado.
- [x] Actualizar el [diseño](../../../disenyo/disenyo.md), el ADR y la guía de despliegue.
- [ ] Repetir el recorrido ciudadano en un móvil Android, con el mapa nativo y un aviso push.
- [ ] Probar el envío real de correo y push a destinatarios de prueba.
- [ ] Abrir la PR a `dev`.

Ejecutado el 2027-01-02 en local, sobre `7528bc90` y con `dev` integrado.

| Criterio | Evidencia |
| --- | --- |
| AC01 | `verify:agrupacion` y recorrido web: 4 reportes, 3 incidencias en listado y mapa; cada una conserva su foto, autor y fecha. |
| AC02 | `verify:agrupacion` y app móvil con dos ciudadanos ([nota](../../../../frontend-mobile/docs/2027-01-02-001-incidencias-agrupadas.md)). |
| AC03, AC04, AC05 | `verify:agrupacion`: separación, uniones prohibidas, permisos por rol, reversión completa y operaciones simultáneas. |
| AC06 | `verify:candidatos`: orden determinista, paginación y reglas. El alta no utiliza el detector. |
| AC07 | Migración sobre 50.000 incidencias: misma huella de datos antes y después, y todas sueltas. Tarda 0,5 s. |
| AC08, AC09 | `verify:avisos-agrupacion`, con el `notification-service` real, RabbitMQ caído y recuperado, y correo y push simulados. |
| AC10 | Recorridos web y móvil, y sus pruebas. |
| AC11 | `verify:candidatos` y la tabla siguiente. |

Pruebas: backend 889, notificaciones 162, web 399 y móvil 1415. Compilación y lint del backend y la web correctos, y tipos y lint del móvil y lint de notificaciones. También pasan `verify:outbox`, `verify:publicador` y `verify:flujo`, que cubren lo anterior a este cambio.

Listado y mapa con 50.000 incidencias, 5.000 de ellas hijas. Son 40 repeticiones alternando la misma consulta con y sin el filtro de hijas, con un script temporal, en milisegundos:

| Consulta | p50 sin | p50 con | p95 sin | p95 con |
| --- | --- | --- | --- | --- |
| Listado, primera página | 8,2 | 8,7 | 9,5 | 9,9 |
| Listado filtrado por estado | 6,7 | 6,7 | 10,1 | 11,5 |
| Mapa de la ciudad, zoom 12 | 37,6 | 36,5 | 42,1 | 40,0 |
| Mapa de barrio, zoom 15 | 6,2 | 6,7 | 7,6 | 7,9 |
| Mapa de calle, zoom 17 | 5,4 | 6,0 | 6,5 | 6,9 |
| Listado de trabajo | 4,9 | 5,3 | 5,3 | 5,6 |

- El filtro no tiene un coste apreciable. El mapa mantiene su índice espacial (`IncidentLocation_mapa_gist_idx`). El listado recorre la tabla y ordena, igual que antes, porque nueve de cada diez incidencias no son hijas.
- Las sugerencias son la consulta más lenta: p95 de 0,7 s en la primera página y 0,4 s al filtrar por incidencia, con la misma precisión que en la fase 2.
- En este recorrido no se encontraron defectos; la revisión posterior encontró los dos del apartado siguiente.

Límites: datos ficticios, un solo equipo y sin carga simultánea. No acredita el rendimiento en producción.

### Correcciones tras la revisión de la PR

Revisión de Artina (artina09), corregida el 2027-01-02. Las pruebas nuevas fallaban antes del cambio.

| Problema | Corrección | Evidencia |
| --- | --- | --- |
| Unir y separar sin cambiar estado ni prioridad no alteraba la versión: repetir una unión antigua rehacía un grupo ya separado. | La versión suma las uniones y separaciones de la incidencia. Sin migración ni cambios en los campos de la API. | `agrupacion.service.spec.ts` y `verify:agrupacion` con PostgreSQL: unión y separación antiguas responden 409, y repetir una unión vigente no añade historial ni eventos. |
| Un 403 al pedir otra página dejaba visibles las filas y el cursor. | `use-cursor-pages` los retira ante 401 o 403, y reintentar empieza desde la primera página. Un fallo de red los conserva. | `use-cursor-pages.test.ts` |

Repetido después: 892 pruebas del backend y 401 de la web, compilación, tipos y lint, `verify:agrupacion`, `verify:avisos-agrupacion` y `verify:candidatos`. El 403 no se ha probado en el navegador.

## 10. Activación y recuperación

1. Copia de seguridad y parada de la aplicación.
2. Aplicar la migración y comprobar recuentos.
3. Arrancar con las mutaciones desactivadas y revisar listado, mapa y avisos.
4. Activar las mutaciones cuando el equipo lo apruebe.
5. Si falla, desactivarlas y corregir hacia delante. Con grupos creados, no volver a un código que ignore `principalId`.

## 11. Pendiente fuera de este plan

- #341: acciones de auditoría para unir y separar, con una clave de publicación distinta de `incident.event`.

## 12. Definición de terminado

- Todos los criterios de aceptación tienen evidencia y revisión.
- Cada issue del plan tiene su PR o commit verificable.
- `notification-service/` y `context-service/` no tienen cambios.
