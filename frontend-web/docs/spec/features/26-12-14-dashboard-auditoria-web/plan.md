# 2026-12-14 - Plan de implementación: incorporar el dashboard de auditoría a la web

- Desarrollador responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA: GPT-6; identificador técnico exacto no expuesto por el entorno.

- Objetivo: consultar historial, detalle e indicadores reales con filtros comunes y acceso exclusivo admin/auditor.
- Arquitectura: `App` y autenticación existentes; componentes de auditoría → hooks → servicio → utilidades HTTP existentes. Estado sensible local a la vista.
- Herramientas: React 19, TypeScript estricto, Vite 8, Vitest 5, Tailwind 3 y lucide-react; npm y `package-lock.json`. Sin dependencias nuevas.
- Especificación: [Contrato y criterios](./spec.md).
- Rama: `feature/dashboard-auditoria-web`, creada desde `feature/consultas-auditoria` en `03b355f`.
- Estado: spec/plan aprobados expresamente por Artina el 2026-12-14; implementación en curso.

## Restricciones generales

- Cambios únicamente en frontend-web. Backend, audit-service, móvil, migraciones y verificadores existentes son de solo lectura. No debilitar garantías previas.
- Nuevos identificadores, comentarios, documentación y UI en español por petición; preservar nombres de contratos públicos, APIs y piezas reutilizadas.
- TypeScript estricto sin `any`, supresiones ni cast de datos externos; guards en ejecución y HTTP con timeout/cancelación/no-store. Tailwind y tokens existentes con tema claro/oscuro.
- Auditoría exclusivamente real: sin fallback mock, eventos en storage, logging de respuestas, filtros o cursores, ni credenciales internas en navegador. Dobles limitados a unitarias.
- Fechas UTC reales, rango común obligatorio 1–366 días inclusivos e inicial de 30 días. No abrir alcance de historial ilimitado, exportación, métricas de retraso o #279.
- Pruebas conectadas autorizadas solo con cuentas/bases/proyecto aislados. No usar servicios habituales, borrar volúmenes o registrar secretos. Puertos dinámicos se reconsultan después de reinicios.
- Una PR #273 hacia dev y un commit por #274–#278. Documentación inicial incluida en #274; evidencia final en #278. No hacer push ni abrir PR. Si una subissue requiere dividirse, proponerlo antes.

## Focos de revisión

| Riesgo | Tarea | Caso de verificación |
| --- | --- | --- |
| Auditor rechazado por sesión o entrada dependiente de incidencias | #274 | Login/restauración auditor y entrada inicial sin consultas a incidencias/categorías/mapa |
| Visibilidad del menú confundida con autorización | #274/#278 | Acceso directo de cada rol y mock, 401/403 reales, token vigente tras cambio de rol/inactividad |
| Parámetros vacíos/incompatibles, días locales o rango excesivo | #275 | Serialización única, UUID, bisiestos, 366/367 días y ejecución alrededor de medianoche UTC |
| Cursor usado tras cambiar consulta o respuesta antigua que gana la carrera | #275/#278 | Promesas diferidas de filtros, página, refresco, sesión y detalle |
| Motivo interpretado como HTML o null/lista/omisión confundidos | #276 | Texto con etiquetas, razón truncada, arrays y pares iguales; prueba visual del foco |
| Indicadores construidos desde una página o desalineados | #277 | Respuesta de servidor independiente, cinco acciones con ceros, granularidad y sumas/intervalos |
| Fallo convertido en vacío o datos sensibles conservados | #278 | Red/503/reintento, desmontaje y logout/cambio de usuario, 401/403 con respuestas pendientes |

## Mapa de archivos

Rutas relativas a la raíz del repositorio. Los archivos nuevos propuestos usan nombres en español; se conservan los existentes.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Modificar | `frontend-web/src/App.tsx` | Selección y protección de vista, entrada auditor, navegación y aislamiento por sesión |
| Modificar | `frontend-web/src/types/user.ts` | Rol lector y predicado de acceso a auditoría |
| Modificar | `frontend-web/src/services/token.service.ts`, `auth.service.ts` | Reconocer auditor en validadores y acceso al panel |
| Modificar si procede | `frontend-web/src/hooks/use-auth.ts` | Invalidación de sesión y operaciones pendientes |
| Modificar | `frontend-web/src/components/app-header.tsx`, `incident-list-view.tsx` | Acción de navegación para admin sin ampliar permisos de gestión |
| Crear | `frontend-web/src/types/auditoria.ts` | Acciones, actores, eventos, consultas, respuestas y error |
| Crear | `frontend-web/src/services/auditoria.service.ts`, `validacion-auditoria.ts` | Tres consultas, errores tipados, serialización y guards |
| Crear | `frontend-web/src/constants/auditoria.ts` | Etiquetas y opciones públicas |
| Crear | `frontend-web/src/utils/filtros-auditoria.ts`, `formato-auditoria.ts` | Validación UTC, valores iniciales y representación |
| Crear | `frontend-web/src/hooks/use-dashboard-auditoria.ts`, `use-detalle-auditoria.ts` | Estado por consulta/identidad, cancelación y carreras |
| Crear | `frontend-web/src/components/dashboard-auditoria.tsx`, `filtros-auditoria.tsx`, `historial-auditoria.tsx` | Página, filtros y navegación por cursor |
| Crear | `frontend-web/src/components/detalle-auditoria.tsx`, `indicadores-auditoria.tsx` | Modal accesible, comparación y serie con tabla |
| Crear/modificar | `frontend-web/src/__tests__/services/auditoria.service.test.ts`, `validacion-auditoria.test.ts`, `auth.service.test.ts` | Contratos, errores y roles |
| Crear | `frontend-web/src/__tests__/utils/filtros-auditoria.test.ts`, `formato-auditoria.test.ts` | Fechas, filtros y valores |
| Crear | `frontend-web/src/__tests__/hooks/use-dashboard-auditoria.test.ts`, `use-detalle-auditoria.test.ts` | Cursores, carreras, estados y sesión |
| Crear/modificar | `frontend-web/src/__tests__/components/dashboard-auditoria.test.tsx`, `detalle-auditoria.test.tsx`, `indicadores-auditoria.test.tsx`, `app-navigation.test.tsx` | Composición, permisos, detalle, indicadores y navegación |
| Crear | `frontend-web/scripts/entorno-auditoria.mjs` | Preparar/mantener/cerrar entorno conectado aislado, datos y cuentas de prueba; sin secretos en salidas |
| Modificar | `frontend-web/README.md` | Acceso auditor, URL, filtros UTC, límites, estados y comandos de verificación aislada |
| Actualizar | Este plan, `spec.md`, `frontend-web/docs/2026-12-14-001-dashboard-auditoria-web.md` | Propuesta, avance y evidencia real |

No se añaden mocks de auditoría en producción ni se modifica el lockfile. Las fixtures de pruebas viven en sus tests.

## Preparación

- [x] Leer AGENTS raíz, CLAUDE del frontend, guías aplicables de diseño/código/trazabilidad, README, CONTRIBUTING y plantillas.
- [x] Leer issues #273–#278 y consultar en GitHub estado de #292/#293/#295/#296/#297.
- [x] Revisar diseño, ADR 0011, contratos, fichas públicas, controlador, guard y validación real de consultas/respuestas.
- [x] Revisar autenticación, tipos, almacenamiento, App, cabecera, listado y patrón de diálogos existentes.
- [x] Comprobar package.json y lockfile del frontend; usa npm.
- [x] Verificar árbol limpio, base y commits. Crear rama desde #297 conservando #296.
- [x] Intentar fetch: bloqueado por DNS. Comando para Artina desde raíz: `git fetch origin`. No afirmar que las referencias locales están actualizadas.
- [x] Comprobar versión de servidor Docker con salida formateada: falla; pipe de Docker Desktop inexistente en este momento.
- [x] Ejecutar comprobaciones iniciales del frontend; resultados en tabla siguiente.
- [x] Recibir visto bueno del spec/plan antes de escribir implementación o crear commits.

### Evidencia #274

- Prueba nueva del cliente ejecutada antes del cambio: falla porque el módulo aún no existe.
- Tras crear cliente, validadores, rol y navegación: `npm run typecheck` correcto; pruebas de cliente y navegación: 21 correctas. Autenticación: 30 pruebas correctas incluyendo login/restauración auditor (se corrigió un doble que reutilizaba una Response consumida).
- Navegación sin montar incidencias para auditor y acceso directo denegado por cada rol no admitido.
- Commit #274: `ca5c4b2`.

### Evidencia #275

- Prueba nueva de filtros antes de implementar: fallo esperado por módulo ausente.
- Implementados formulario UTC, rango 30 días/366 máximo, serialización, historial y cursor siguiente/inicio, cancelación y descarte por clave de consulta, invalidación 401/403 y confirmación de logout.
- `npm run typecheck` y `npm run lint` correctos. 12 pruebas nuevas de filtros y hook correctas: incluyen respuesta fuera de orden, reinicio de cursor, bloqueo por autorización y cancelación al desmontar.
- Commit #275: `8e311db`.

### Evidencia #276

- Prueba nueva de formato ejecutada antes del cambio: fallo esperado por módulo ausente.
- Detalle modal con identificadores/actor/fechas/correlación/motivo y antes/después, texto escapado por React, null/ausencia/listas/igualdad y truncado. Reutiliza el control de foco, Tab y Escape existente.
- `npm run typecheck` correcto; 6 pruebas de formato, representación segura y hook de detalle correctas, incluyendo carrera de eventos, cancelación, 404/reintento y propagación 403.
- Lint correcto. Commit #276: `21bb8fe`.

### Evidencia #277

- Prueba nueva de indicadores previa al cambio: fallo esperado por módulo ausente.
- Estadísticas independientes con filtros comunes, selector día/semana/mes, total/cinco acciones, gráfico SVG sin dependencias y tabla de intervalos con ceros.
- `npm run typecheck` correcto; 8 pruebas de indicadores y hook correctas, incluyendo sumas inválidas, ceros, intervalos recortados y cambio de granularidad sin volver a consultar historial.

### Línea base ejecutada en este chat, antes de implementación

Comandos desde frontend-web el 2026-12-14; no son los resultados históricos de #267.

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Tipos | `npm run typecheck` | Correcto, salida 0 |
| Lint | `npm run lint` | Correcto, salida 0 |
| Tests | `npm run test` | 28 archivos y 285 pruebas correctas |
| Build | `npm run build` | Correcto; aviso previo de chunk JS de 512,07 kB, límite de aviso 500 kB |

## Tarea 1: página, navegación y cliente (#274)

**Archivos:** App, tipos user/auditoria, auth/token, cabecera/listado, dashboard, servicio/validadores y sus pruebas indicadas en el mapa.

**Interfaces:** predicado de acceso admin/auditor; funciones de listado, detalle y estadísticas que reciben token, consulta y AbortSignal y devuelven tipos validados; error tipado por código/estado/correlación. Props de navegación sin consultas en componentes.

**Criterios cubiertos:** 1, 2, 7 y 9.

- [ ] Definir y ejecutar antes del cambio pruebas de auditor en login/restauración, permisos por rol y acceso directo; registrar fallo esperado si el caso nuevo no existe.
- [ ] Incorporar auditor sin modificar permisos administrativos; sesión mock rechazada en auditoría.
- [ ] Implementar `?vista=auditoria`, atrás/adelante, entrada inicial auditor y acceso admin desde cabecera. Evitar montar listado/catálogo/mapa para auditor.
- [ ] Añadir tipos, validación de respuestas y tres consultas con no-store, JWT existente, timeout y cancelación; sin secrets/fallback.
- [ ] Probar peticiones, datos mal formados y errores 400/401/403/404/503, red y timeout. 401/403 deben invalidar y limpiar toda auditoría desde esta base.
- [ ] Revisar diff/documentos y commit `feat: añadir acceso y cliente de auditoría web (#274)`.

## Tarea 2: historial, filtros y paginación (#275)

**Archivos:** tipos/constantes/utilidades, filtros, historial, dashboard, hook del dashboard y tests de filtros/hook/componentes.

**Interfaces:** borrador → validación → filtros aplicados normalizados; consulta de listado con límite 20/50/100 y cursor opaco. Estado de página separado de estadísticas.

**Criterios cubiertos:** 3, 4 y 8.

- [ ] Definir/ejecutar casos de UUID, tipo/ID de actor, fechas reales UTC, 30 días iniciales y 366/367 días, vacíos y parámetros únicos.
- [ ] Implementar aplicar/limpiar con rango común; no consultar mientras se escribe. Cambiar tipo de actor limpia ID incompatible.
- [ ] Renderizar resúmenes con etiquetas de acción, actor y fechas UTC, sin enriquecer entidades.
- [ ] Implementar siguiente/inicio, cambio de límite y actualización desde primera página; sin offset, números de página ni historial de páginas retenido.
- [ ] Cancelar/ignorar respuestas antiguas y cerrar detalle al cambiar filtros. Verificar carreras entre páginas, filtros y actualización.
- [ ] Ejecutar pruebas pertinentes, revisar diff/plan y commit `feat: consultar historial de auditoría con filtros y cursor (#275)`.

## Tarea 3: detalle del evento (#276)

**Archivos:** detalle, hook del detalle, formato y pruebas de servicio/hook/modal/valores.

**Interfaces:** evento seleccionado → consulta de detalle cancelable; evento v1 más receivedAt; cierre sin mutar filtros ni cursor.

**Criterios cubiertos:** 5 y 7.

- [ ] Definir/ejecutar casos previos de null, ausencia de campo opcional, listas vacías/no vacías, pares iguales y motivo truncado/texto con etiquetas.
- [ ] Renderizar todos los campos originales, distinguir correlación histórica de correlación del error y representar cambios con antes/después.
- [ ] Reutilizar useDialogDismiss con foco, Tab, Escape y cierre; conservar posición del historial y devolver foco al disparador.
- [ ] Añadir carga/error/reintento/404 y descartar respuestas de evento anterior o modal cerrado.
- [ ] Ejecutar pruebas pertinentes, revisar diff/plan y commit `feat: mostrar el detalle de eventos de auditoría (#276)`.

## Tarea 4: indicadores y evolución (#277)

**Archivos:** indicadores, hook del dashboard, servicio/validadores y pruebas de estadísticas/componentes.

**Interfaces:** filtros aplicados comunes + granularidad → respuesta del servidor; total/byAction/series sin derivación de una página.

**Criterios cubiertos:** 3, 6, 8 y 9.

- [ ] Definir/ejecutar casos previos de cinco acciones, ceros, período vacío, intervalos recortados y sumas incoherentes.
- [ ] Mostrar total, cinco contadores, selector día/semana/mes y serie SVG con tabla accesible; sin librería nueva ni estilos fuera de tokens.
- [ ] Cargar estadísticas independientemente del listado con los mismos filtros. Cambiar granularidad no avanza ni reinicia el listado.
- [ ] Distinguir error/carga/vacío de cada recurso y eliminar indicadores antiguos al cambiar filtros.
- [ ] Ejecutar pruebas pertinentes, revisar diff/plan y commit `feat: incorporar indicadores al dashboard de auditoría (#277)`.

## Tarea 5: estados, seguridad de sesión y verificación (#278)

**Archivos:** hooks/componentes/tests afectados, entorno aislado, README, plan y nota de sesión.

**Interfaces:** identidad/token/rol vigentes delimitan la vida de todas las solicitudes y datos; ejecución aislada con backend y audit-service reales, sin mocks de transporte.

**Criterios cubiertos:** 1–10, con foco en 7–10.

- [ ] Definir/ejecutar regresiones de 401/403 durante varias consultas pendientes, logout/cambio de identidad/rol/token y respuesta tardía posterior al desmontaje.
- [ ] Completar carga inicial/actualización/vacío/error/reintento y aviso de consistencia/cobertura; no conservar datos previos al refrescar ni durante fallos.
- [ ] Revisar que no se almacenan ni registran respuestas, motivos o cursores; comprobar no-store y ausencia de secretos en bundle.
- [ ] Preparar entorno único desde frontend-web con PostGIS/audit-db, migraciones existentes, JWT real, cuentas por rol y eventos v1 de prueba. Backend/audit-service se usan sin editar sus archivos ni verificadores. Reconsultar puertos tras reinicios.
- [ ] Comprobar UI real para admin/auditor y denegación de otros roles, filtros, cursor y detalle/estadísticas; expiración y cambios de rol/inactividad en la base aislada.
- [ ] Parar/recuperar audit-service aislado, reintentar y actualizar; logout/cambio de cuenta sin datos anteriores. No ejecutar el recorrido outbox/broker de #279.
- [ ] Comprobar visualmente escritorio y 375 px, claro/oscuro, tablas, foco/Tab/Escape y retorno al historial; registrar dimensiones y observaciones.
- [ ] Si Docker/TCP están bloqueados, dar comandos exactos a Artina cuando el verificador esté listo y conservar ejecución real como pendiente hasta recibir salida. No presentar unitarias como conexión real.
- [ ] Ejecutar checks finales, revisar diff/enlaces y actualizar README/plan/nota con evidencias y procedencia.
- [ ] Commit `test: completar estados y verificar el dashboard de auditoría (#278)`.

## Comprobaciones finales

Ejecutar desde frontend-web después de implementar; línea base anterior no sustituye esta ejecución.

| Comprobación | Comando o procedimiento | Resultado real |
| --- | --- | --- |
| Tests | `npm run test` | Pendiente |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) | Pendiente |
| Lint | `npm run lint` | Pendiente |
| Build | `npm run build` | Pendiente |
| Diff, desde raíz | `git diff --check` | Pendiente al cierre |
| Navegador | Escritorio/móvil, claro/oscuro y teclado | Pendiente |
| Conexión real | Entorno aislado descrito en tarea 5 | Pendiente; Docker no disponible en comprobación inicial |

- [ ] Asociar cada criterio a evidencia real; distinguir asistente, Artina y antecedentes.
- [ ] Revisar tipos, enlaces, ausencia de marcadores y cambios limitados a frontend-web.
- [ ] Revalidar PRs #296/#297 y referencias remotas; conservar dependencia hasta su integración. No modificar dev local con referencias sin actualizar.
- [ ] Entregar comandos de push y PR hacia dev, título y descripción detallada con cierres #273–#278, orden de integración y limitaciones. No ejecutarlos.

## Confirmación de implementación

- Estado final: pendiente de implementación; propuesta de spec y plan preparada para revisar.
- Fecha de revisión: 2026-12-14.
- Resultado entregado: documentos y rama local; ningún cambio de código funcional ni commit nuevo.

| Criterio de aceptación | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1–2: acceso y cliente | Tarea 1 | Pendiente |
| 3–4: filtros y cursores | Tarea 2 | Pendiente |
| 5: detalle | Tarea 3 | Pendiente |
| 6: indicadores | Tarea 4 | Pendiente |
| 7–10: estados, accesibilidad y comprobación real | Tarea 5 | Pendiente |

- Comprobaciones: línea base de 285 pruebas, tipos, lint y build correcta; ejecución final pendiente.
- Decisiones y desviaciones: carpeta con fecha `YY-MM-DD` por petición, aunque plantillas históricas usen DD-MM-YY; programación nueva en español y auditoría sin fallback por requisitos explícitos. Dependencia desde #297 mientras sigue abierta.
- Limitaciones y pendientes: visto bueno previo requerido por Artina; fetch bloqueado por DNS y Docker sin pipe disponible. Ninguna comprobación de conexión real o visual ejecutada todavía. No se acreditan carga, cloud ni #279.
