# Plan de implementación — Unificación de incidencias (#337)

- Fecha: 2027-01-01. Última revisión: 2027-01-02.
- Estado: decisiones D1-D7 acordadas; en curso.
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

Dependencias con trabajo abierto el 2027-01-02: la PR #346 cambia el listado y el mapa, y la PR #334 cambia la consulta interna de destinatarios. Conviene integrarlas antes de las fases 3 y 5.

## 2. Fase 0 — Decisiones y baseline (#337)

- [x] Acordar D1-D7.
- [x] Revisar en el código esquema, triggers, estados, asignación, eventos, destinatarios, contexto y mapa.
- [x] Baseline del backend el 2027-01-01 sobre `0e2cb119`: build y lint correctos (2 avisos previos) y 825 pruebas en 63 archivos.
- [x] Baseline el 2027-01-02: web, 371 pruebas; móvil, 1415 pruebas; tipos y lint correctos en ambos.
- [ ] Rendimiento de mapa y listado con 50.000 incidencias, antes de la fase 3.

## 3. Fase 1 — Modelo y migración (#338)

- [x] Escribir primero la verificación de invariantes y comprobar que falla.
- [x] Añadir `Incident.principalId`, `CambioAgrupacion` y la migración aditiva con sus triggers.
- [x] Verificar sobre una base desechable: datos previos conservados, un solo nivel, concurrencia e historial inmutable.
- [x] Actualizar `database/diagram.dbml` y el README del backend.
- Comprobado el 2027-01-02: `verify:agrupacion` falló antes de la migración y pasa después; build, lint y 825 pruebas unitarias correctos. Ensayo con 10 incidencias ficticias; falta repetirlo con 50.000 o con una copia de datos.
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

- [ ] Recorrer AC01-AC11 en un entorno aislado, con datos ficticios, roles reales y sin DEV_MODE.
- [ ] Repetir el recorrido ciudadano en un móvil Android, con el mapa nativo y un aviso push.
- [ ] Recorrer la web con fotos en la unión y en el detalle.
- [ ] Probar el envío real de correo y push a destinatarios de prueba, acordado para el final.
- [ ] Registrar comandos, versión, resultados y defectos, también lo no ejecutado.
- [ ] Actualizar el [diseño](../../../disenyo/disenyo.md) y el ADR con lo implementado, y abrir la PR a `dev`.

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
