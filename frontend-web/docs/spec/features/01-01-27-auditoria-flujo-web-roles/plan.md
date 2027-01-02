# 2027-01-01 - Plan de implementación: gestión web municipal y correcciones de auditoría

- Objetivo: cumplir [especificación](./spec.md), prioridad al técnico.
- Arquitectura: React/TypeScript estricto, hooks y servicios existentes, Tailwind 3.4, Vitest; sin nuevas dependencias.
- Rama documental: `docs/auditoria-flujo-web-roles`; rama de implementación propuesta: `fix/flujo-web-roles-municipales` desde `dev` actualizado, previa coordinación.
- Estado: fases frontend implementadas, verificación unitaria satisfactoria; E2E y dependencias externas pendientes.

## Restricciones generales

Confinar cambios a `frontend-web/`; backend y móvil de solo lectura. Mantener contratos publicados y autenticación real; no dar permisos por inferencia. Mocks solo desarrollo. No cambiar S3, bases, despliegues ni enviar avisos manuales. Usar estilos y trazabilidad del repositorio. No crear commits/push sin petición explícita.

## Preparación y evidencias

- [x] Revisar `frontend-web/CLAUDE.md`, guías de código/diseño, plantillas y contratos backend.
- [x] Base inspeccionada: `dev` en `f70b183`; rama usada para reproducir avisos `feature/302-notificaciones-completas` en `6b3e09f`.
- [x] Técnico autenticado, incidencia asignada; UI muestra «El listado de incidencias está disponible para administración». Backend de prueba: GET listado 403, GET mapa 200, GET detalle 200.
- [x] Técnico real ejecutó assigned -> in_progress -> resolved vía API; estado leído de nuevo `resolved`; ciudadano confirmó recepción push automática. No se confirmó apertura del expediente al tocar aviso. Backend no modificado.
- [x] Revisión estática de autenticación, permisos, componentes, hooks, contratos, mapa/lista, expediente/fotos, asignación, auditoría, configuración, dependencias y pruebas. W01-W19 en especificación.
- [x] `npm ci` con lockfile; sin añadir dependencias. `npm run lint`, `npm run typecheck`, `npm test` y `npm run build` en dev auditado.
- [ ] Antes de implementar, confirmar contratos y detectar cambios desde la base, especialmente en listado/perfiles. Coordinar issue dependiente W02 con backend.

## Tarea 1 (P0): mapa y expediente autorizados

**Archivos:** `src/types/user.ts`, `src/App.tsx`, `src/components/incident-list-view.tsx`, `src/hooks/use-map-incidents.ts`, `use-incident-filters.ts`, `src/components/incident-map-panel.tsx`, pruebas existentes de App/lista/mapa y hook.
- [x] Funciones puras `canViewIncidentMap`, `canViewIncidentList`, `canReadIncidentDetail`, `canAssignIncident`; separar capacidades, no extender rol administrativo.
- [x] Tests primero: technician, department, team ven mapa scoped sin solicitar listado; analyst mapa sin abrir detalle; auditor dashboard, civic denegado; admin mantiene lista/mapa. Sin sesión real no consultar API.
- [x] Desacoplar filtros y mapa del token del listado. Indicar alcance por ventana, zoom/truncado y falta temporal de lista para roles no admin.
- [x] Abrir punto autorizado y separar lectura de acciones; clusters no son listado. Mantener carga, vacío y error.
- [x] Vitest de vista/hook, 403 y cambio de identidad. Criterios 1,2,6,8; W01-W03, W15, W17.

## Tarea 2 (P0): reparación técnica sin acceso administrativo

**Archivos:** `src/types/incident.ts`, `src/services/incident.service.ts`, `src/components/incident-validation-view.tsx`, nuevo `src/components/incident-status-action.tsx`, nuevo `src/hooks/use-incident-status-action.ts`, helper puro de transiciones y tests.
- [x] Contrato real PATCH status: ampliar unión solo a destinos válidos (`in_progress`, `resolved`, `closed`, `reopened` además de `validated/rejected`); no PATCH assignment para technician.
- [ ] Tests RED: assigned -> in_progress -> resolved, causa obligatoria, no botones para otro técnico del equipo, estados no permitidos, admin no resuelve reparación, doble clic, 401/403/404/409/503 y red/mutación incierta. Verificar JSON y Bearer de técnico.
- [x] Formulario con confirmación, motivo, botón bloqueado mientras guarda, errores y actualización mediante respuesta del servidor; hook dedicado, no reutilizar decisión administrativa.
- [x] Conflicto requiere recargar; si se perdió respuesta, comprobar estado antes de reintentar. Refrescar mapa/lista al regresar. No llamar notificaciones/RabbitMQ desde web.
- [x] Tests positivos y negativos; criterios 1-3,8; W01,W04,W17.

## Dependencia de backend (P0): listado paginado autorizado

No es tarea de implementación de frontend. W02: verificar propuesta con owner de incidencias; web no puede solucionarla filtrando resultados globales. Solicitar contrato que aplique alcance de identidad/miembro antes de filtrar, paginar y contar, autorización server-side de department/team/technician y decisión explícita de analyst; conservar admin/cívico y cursor con scope, tests de acceso cruzado, membresía inactiva y sin asignación. No aceptar `civicId` ajeno ni parámetros de ámbito confiados al cliente.
- [ ] Coordinar issue; listado completo bloqueado hasta entrega y documentación.
- [ ] Tras ese contrato, extender capacidad de listado, conservar filtros, cursor scoped, vacíos, recarga y pruebas de no exposición. Mantener mapa temporal si backend anterior, no ocultar bloqueo.

## Tarea 3 (P1): funciones de departamento y cierre administrativo

**Archivos:** `incident-validation-view.tsx`, `incident-assignment-view.tsx`, `use-incident-assignment.ts`, `use-incident-status-action.ts`, `resolution-form.tsx` y pruebas.
- [ ] Tests de department dentro de ámbito y opciones filtradas por API, team/technician sin catálogo, admin conserva asignación, resolved -> closed/reopened y closed -> reopened conforme a matriz. Carga, 403 y 409 diferenciados; selector vacío de departamento/equipo/técnico.
- [x] Dividir panel admin en capacidades: validar, prioridad, asignar y cerrar/reabrir, con formularios diferenciados. Para department no permitir seleccionar otro departamento; no introducir campos ni endpoints.
- [ ] Comprobar cambio de rol/inactivación y conflicto concurrente. Criterios 2,3,6,8; W03,W04,W18.

## Tarea 4 (P1): recuperar validaciones parciales

**Archivos:** `use-incident-validation.ts`, `resolution-form.tsx`, `incident-validation-view.tsx` y tests.
- [ ] Caso RED: status validado/priority fallo, recargar, cambiar prioridad sin repetir estado. Simular timeout con escritura ya confirmada y relectura.
- [x] Acción explícita de prioridad en validada según contrato; conservar aviso de fallo parcial. No inferir «sin prioridad» del valor medio/estado salvo contrato verificable. Si se requiere marcador persistente, registrar dependencia.
- [ ] Tests reintento, 409, cambio de sesión y no duplicación; criterios 3,4,8; W05.

## Tarea 5 (P1/P2): autenticación, aislamiento y errores HTTP

**Archivos:** `src/services/auth.service.ts`, `session-storage.service.ts`, `http.ts`, `incident.service.ts`, `incident-map.service.ts`, `src/hooks/use-auth.ts`, `use-incident-validation.ts`, `use-incident-list.ts`, `use-map-incidents.ts`, `App.tsx`; tests.
- [ ] Tests: `/auth/me` devuelve civic tras admin, token caducado/inválido, cambio entre pestañas, mismatch user/token source, JSON mal formado, logout en petición, detalle mismo id y token distinto, mutación que acaba tarde, 401/403 y 503 sin falso éxito.
- [x] Política de rol a toda restauración/sincronización, no mostrar datos antes de resolver identidad real; conservar aviso offline y fallback solo dev. No inventar refresh tokens.
- [ ] Asociar carga/mutaciones a sesión + ID, resetear formularios al cambiar identidad; cancelar GET obsoletas, descartar respuestas tardías. Revocar vistas/acciones en 403, logout y limpiar datos ante 401, relectura en 409.
- [x] Wrapper tipado con timeout de cabeceras/cuerpo, abort y error de contrato/HTTP; migrar consumidores sin rediseño general; tests de cuerpo lento.
- [ ] Criterios 3,5,7,8; W06-W08,W11.

## Tarea 6 (P2/P3): navegación, datos visibles y accesibilidad

**Archivos:** `App.tsx`, `incident-list-view.tsx`, `incident-filters.tsx`, `incident-map-status.tsx`, `incident-map-panel.tsx`, `incident-gallery.tsx`, `app-header.tsx`, `use-dialog-dismiss.ts`, pruebas de navegación/foco/filtros/mapa.
- [ ] Tests: abrir detalle actualiza URL; volver/atrás/adelante, recargar enlace directo, auditoría/logout no dejan parámetro incoherente; cambio de identidad limpia estado. Filtros/cursor no mezclan resultados, conteos parciales y truncado.
- [x] Navegación push/popstate; mantener filtro/mapa cuando compatible. Conservar galería y URLs temporales, error, refresco, sin fotos.
- [ ] Teclado, retorno de foco desde diálogo/detalle, anuncios accesibles de cambios de estado, contraste, texto ampliado y 375 px. Alternativas no dependientes de color; mapa temporal no sustituye listado accesible (W02).
- [ ] Criterios 5,6,8; W09,W10,W16.

## Tarea 7 (P2): producción, dependencias y rendimiento

**Archivos:** `login-view.tsx`, `technical-console.tsx`, `demo-accounts.tsx`, `src/App.tsx`, `vite.config.ts`, `nginx/default.conf.template` (solo tras coordinar), `index.html`; pruebas de configuración/auth.
- [x] Consola y demos tras flag desarrollo; suprimir JWT completo, no exponer secretos a logs. Verificar `dist` sin credenciales mock ni consola de debug.
- [x] Medir bundle antes/después, cargar mapa/auditoría de forma diferida cuando no se usen; no ajustar límite para silenciar warning. Extraer componentes grandes al tocar responsabilidad.
- [ ] Revisar cabeceras/TLS con responsable; CSP a partir de hosts necesarios y fotos/tiles/fuentes. Validar no publicación de `/api/internal`, navegador sin claves infra. Mantener mismo origen; no aplicar cambios externos sin permiso.
- [x] Priorizar el triage de `npm audit` completo: identificar paquetes directos/transitivos, advisory, ruta y exposición en CI/dev; aplicar actualizaciones compatibles mínimas previa revisión, repetir `npm audit` y `npm audit --omit=dev`, lint, tests y build. Priorizar Vite (GHSA-p4f5-76q4-ffq7) y cross-spawn (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f), después zod (GHSA-mrhx-c7xc-m3w5). No exponer servidor Vite a redes no confiables hasta resolver. No `audit fix --force` ni actualizar indiscriminadamente. Criterios 7,8; W12-W14, W19.

## Tarea 8 (P3): validación de regresión y entrega

- [ ] Revisar hallazgos y vincular cada test al criterio. Pruebas unitarias con tokens simulados y mocks HTTP, nunca credenciales reales versionadas. Sustituir expectativa que considera técnico bloqueado correcto.
- [ ] Ejecutar comandos finales, comprobar cambios solo frontend-web. Pruebas manuales/e2e adicionales requieren aprobación explícita: si se autoriza, ciudadano crea -> admin valida/asigna -> técnico web inicia/resuelve -> Android recibe aviso y abre incidencia. Fixture aislado; no enviar notificación manual.
- [ ] Registrar estado del backend dependiente; no marcar W02/listado como resuelto si no se entregó. Mantener trazabilidad, revisar diff y actualizar este plan.

## Comprobaciones finales

| Comprobación | Comando desde frontend-web | Baseline real (`f70b183`) | Tras implementación |
| --- | --- | --- | --- |
| Instalación reproducible | `npm ci` | 242 paquetes instalados | OK (`npm ci --ignore-scripts` con lockfile actualizado, 241 paquetes) |
| Lint | `npm run lint` | OK | OK (fase 2+) |
| Typecheck | `npm run typecheck` | OK | OK (fase 2+) |
| Unitarios | `npm test` | 339 tests, 37 archivos OK | 359 tests, 39 archivos OK (fase 2+) |
| Build | `npm run build` | OK, warning JS 542.14 kB / gzip 156.33 kB | OK; inicial 312.26 kB / gzip 92.93 kB; mapa 194.89 kB; auditoría 27.44 kB; sin warning |
| Dependencias producción | `npm audit --omit=dev` | 0 vulnerabilidades reportadas (consulta al registro) | 0 vulnerabilidades |
| Dependencias completas | `npm audit` | 14 avisos: 11 moderados, 1 alto, 2 críticos; triage pendiente | 0 vulnerabilidades |
| Diff | `git diff --check` desde raíz | Verificación al entregar documentación | OK (fase 2+) |

## Registro de auditoría inicial

- Estado final: especificación y plan preparados; implementación pendiente. Auditoría estática y comprobaciones de baseline ejecutadas.
- Fecha: 2027-01-01.
- Resultado: W01-W19 priorizados, matriz de roles, tareas y dependencia backend. Entrega de push del caso de prueba confirmada por ciudadano; navegación al tocar aviso no verificada.
- Criterios 1-8: pendientes de implementación/verificación; W02 depende de backend. Prueba API es diagnóstico positivo de backend, no evidencia de que web esté corregida.
- Limitaciones: no se realizó auditoría visual exhaustiva en varios navegadores ni e2e; sesión sin acceso Docker para consultar directamente outbox/tabla de notificaciones. No se modificó código de aplicación, producción ni datos externos.

## Implementación: fase 1 (2027-01-01)

- Rama local `fix/flujo-web-roles-municipales`, base `dev` (`f70b183`). Solo cambios en `frontend-web`. Sin commit, push ni despliegue.
- Tarea 1: roles municipales consultan mapa autorizado sin llamar al listado global; puntos visibles accesibles y detalle según capacidad. Analista sin detalle. W02 sigue bloqueado por el contrato del backend.
- Tarea 2: transiciones del técnico asignado (`assigned -> in_progress -> resolved`), motivo obligatorio, bloqueo de doble envío y confirmación por respuesta del servidor. Ante 401 se solicita cierre de sesión; ante error o respuesta incierta se exige releer antes de reintentar.
- Tarea 3 parcial: acceso de departamento al flujo de asignación y cierre/reapertura conforme a las transiciones conocidas; queda pendiente verificar selectores de departamento, alcance y conflictos.
- Tarea 5 parcial: identidad/token/expediente en las claves de vista, detalle aislado de peticiones obsoletas. Restauración de sesión, errores de otros endpoints y cancelación siguen pendientes.
- Pruebas RED antes del cambio y regresión: 359 tests/39 archivos (20 tests más que la base); lint, typecheck y build OK. No se repitió auditoría de dependencias (lockfile sin cambios).
- Pendiente: recuperar prioridad tras validación parcial, completar permisos y sesión, navegación/accesibilidad, consola/demos, dependencias y bundle. No se ha realizado validación E2E del nuevo flujo con Docker/Android ni verificado apertura al tocar el aviso. El bug principal queda corregido a nivel de frontend y cubierto por pruebas unitarias, pendiente de aceptación real.

## Implementación: fases siguientes (2027-01-01)

| Hallazgo | Estado tras implementación |
| --- | --- |
| W01, W03, W04, W15 | Mapa por capacidades, detalle y transiciones admitidas. Catálogo y selector de departamento limitados a su asignación; backend vuelve a comprobar membresía. |
| W02 | Bloqueado: listado paginado scoped del backend; el mapa autorizado y puntos visibles son la alternativa temporal. |
| W05 | Prioridad recuperable al recargar la validada; no repite PATCH status; no deduce si la prioridad fue aplicada a partir de su valor. Si fallo incierto, exige recarga. |
| W06-W08 | Restauración de identidad/rol/origen/expiración, revalidación entre pestañas y pantalla de reintento sin acceso privado si /auth/me no responde. 401 en lista/mapa/detalle/acciones cierra sesión; 403 lista elimina filas y cursor previos; 403 en mutación exige recarga antes de reintentar. |
| W09-W11 | Historial de URL y popstate, limpieza al logout, conteos parciales con los estados restantes, timeout de cabeceras y cuerpo, cancelación de GET de lista/detalle/mapa; errores de foto con renovación explícita. |
| W12 | Consola/demos protegidos por DEV, JWT completo eliminado del DOM técnico. Verificado en dist sin credenciales del mock ni cadenas de consola. |
| W13 | Pendiente de coordinación de infraestructura: CSP/TLS/cabeceras del servidor real; no se modificó nginx ni configuración externa. |
| W14 | Carga diferida del panel Leaflet y dashboard de auditoría. Inicial 312.26 kB vs 542.14 kB de baseline (-42.4%); gzip 92.93 kB vs 156.33 kB. Sin aviso de chunk grande. |
| W16 | Foco en título de expediente/listado, alternativa a mapa, estados anunciados y controles etiquetados. Pendiente recorrido real por teclado, lector, contraste y resolución 375 px durante E2E. |
| W17-W18 | 370 tests/40 archivos; estados específicos de catálogo vacío. |
| W19 | npm update dirigido al lockfile sin cambiar package.json ni usar force: Vite 8.4.6, cross-spawn 7.1.2, zod 4.6.7, ESLint 10.17.0, typescript-eslint 8.79.0; ambos npm audit dev/prod: 0. |

Validación ejecutada: `npm ci --ignore-scripts`, `npm run lint` (sin avisos), `npm run typecheck`, `npm test` (370/370), `npm run build`, `npm audit`, `npm audit --omit=dev`, `git diff --check`. Sin commit, push ni cambios fuera de frontend-web. Unitarios no sustituyen aceptación real.

### Protocolo E2E final

1. Emplear la rama frontend `fix/flujo-web-roles-municipales` y backend/servicio de notificaciones #302 compatibles, mismo backend para web y Android. Docker aislado; comprobar health, migraciones y configuración de avisos sin imprimir secretos. No usar entorno de producción.
2. Ciudadano en Android concede permiso y registra incidencia nueva; registrar UUID y comprobar que la app apunta al backend correcto. Si almacenamiento de fotos no está configurado, reproducir sin foto como caso independiente y registrar el bloqueo.
3. Admin web localiza, abre, valida, fija prioridad, asigna departamento/equipo/técnico. Comprobar recarga y navegación del expediente.
4. Técnico asignado entra al mapa, abre el punto, inicia reparación y resuelve con motivo. Otro técnico no muestra acciones; confirmar denegación de backend sin alterar registros ajenos.
5. Ciudadano recibe aviso automático sin envío manual; tocar aviso abre el expediente exacto y el estado resuelto. Correlacionar identificador, trazabilidad y envío si logs disponibles.
6. Verificar los roles restantes, cierre/reapertura, prioridad tras recarga, atrás/adelante, teclado/foco, escritorio y ancho de 375 px, ambos temas, y errores de sesión o red en escenario controlado. Registrar casos aprobados, fallidos y bloqueados. W02 y W13 no se consideran cerrados por el E2E del flujo de notificación.


### Seguimiento de aceptación manual (2027-01-01)

El usuario confirma que el resto del flujo funciona y comunica tres defectos: auditoría no disponible, listado técnico vacío sin zoom y clusters sin color de prioridad. No se presupone que cada caso de seguridad, accesibilidad o notificación haya sido verificado individualmente.

- Auditoría: configuración local #302 tenía consultas y consumidor desactivados, sin secretos internos. Se habilitan ambos y HTTP solo en red Docker local, con secretos independientes (no versionados). Pendiente: iniciar perfil audit y comprobar health/ready, eventos y estadísticas. No se garantiza recuperar el historial anterior.
- W02: nueva consulta GET /incidents/worklist, independiente del mapa. Orden por trabajo pendiente, prioridad, fecha y UUID; paginación keyset, filtros y autorización por ámbito en el servidor. No altera GET /incidents ni el permiso de analista.
- Clusters del servidor y fusiones en cliente: prioridad máxima de sus miembros, incluidos los terminados. Alta roja, media ámbar, baja neutra. Pines individuales conservan el estado resuelto.
- Verificación: pruebas web finales 371/371 (40 suites), build y lint correctos sin avisos; se corrigió además el título SVG del gráfico de auditoría. Instalación backend bloqueada por EPERM de pnpm al crear un enlace simbólico; Docker API denegada en sandbox. Pendiente ejecutar build, lint y unitarios de backend y repetir aceptación manual.


### Cierre de aceptación (2027-01-01)

Tras reconstruir el backend y activar el perfil de auditoría local, el solicitante confirma expresamente que funcionan las tres correcciones de la repetición: panel de auditoría, listado técnico sin zoom con orden operativo y color de grupos por prioridad máxima. También había confirmado la recepción del aviso y que el resto del flujo funcionaba. Se cierra la aceptación funcional comunicada por el usuario; no se atribuyen al usuario comprobaciones individuales de accesibilidad, seguridad, deep link o trazabilidad que no se hayan documentado.

- W01/W02: solucionados, aceptados manualmente; listado paginado en servidor y acciones municipales.
- W13: diferido a infraestructura (CSP/TLS/cabeceras del servidor real).
- W16: ajustes de accesibilidad implementados; comprobación especializada con teclado/lector/contraste pendiente.
- Otros hallazgos: cambios implementados y cubiertos por la suite web según la tabla de fases.
- Backend: build, lint y unitarios pendientes de CI; segundo intento local de instalación con pnpm bloqueado por EPERM al crear un enlace simbólico, incluso con store aislado. No se afirma que estas comprobaciones hayan pasado.

Se prepara PR de la rama fix/flujo-web-roles-municipales hacia dev. La configuración E2E, secretos, volúmenes y datos locales quedan fuera del cambio versionado.
