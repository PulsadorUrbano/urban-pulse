# 2027-01-01 - Especificación: auditoría y gestión municipal por roles

- Desarrollador responsable: Jose (jBlanco21, pendiente de confirmación formal).
- Asistente de IA: Codex.
- Modelo de IA que creó la especificación: GPT-6.2; identificador exacto de despliegue no disponible.
- Rama: `fix/flujo-web-roles-municipales`, basada en `dev` (`f70b183`).
- Estado: alcance frontend implementado y verificado con pruebas unitarias; E2E, W02 (backend) y W13 (infraestructura) pendientes.
- Plan: [Plan de implementación](./plan.md#confirmación-de-implementación).
- Referencias: prueba de avisos de `feature/302-notificaciones-completas` (`6b3e09f`), ADR 0002, especificaciones anteriores de flujo web, asignaciones, mapa y dashboard de auditoría.

## Objetivo y alcance

Un técnico asignado debe descubrir su incidencia, abrirla, ponerla en curso y resolverla en el panel municipal con JWT real. La resolución conserva el evento y el aviso automático del backend. La interfaz nunca envía avisos por su cuenta. Cada perfil municipal debe disponer de una pantalla útil según sus permisos reales.

Auditoría de autenticación/sesiones, navegación, listado/filtros, mapa, expediente/fotos, validación, prioridad, asignación, estados, auditoría, accesibilidad, configuración y entrega. Revisión estática, pruebas unitarias y diagnóstico real en #302; no certificación exhaustiva de seguridad o accesibilidad. No modificar backend, móvil, migraciones, S3 ni datos de producción; dependencias de backend se remiten a su equipo.

## Hallazgos priorizados

| ID | Prioridad | Área | Evidencia y consecuencia | Requisito |
| --- | --- | --- | --- | --- |
| W01 | P0 | Técnico | `incident-list-view.tsx:42`, `use-map-incidents.ts:44` limitan a administración; `incident-validation-view.tsx:122,289` limita acciones; `ChangeIncidentStatusInput` solo acepta `validated/rejected`. Confirmado con sesión real. | Mapa autorizado, detalle y acciones `in_progress/resolved` solo para asignado. |
| W02 | P0 | Contrato listado | `backend/src/incidents/incidents.controller.ts`, método `listar`: no admin exige `civicId` propio. Técnico real recibe 403 en `/incidents`, 200 en `/incidents/map` y en detalle. Cambiar solo el predicado web no arregla el listado. | Mapa como solución temporal, listado paginado con ámbitos departamentales/equipo/técnico a coordinar con backend. |
| W03 | P1 | Otros perfiles | `auth.service.ts:38-49` admite department, team, technician, analyst, auditor; lista y mapa rechazan los cuatro primeros perfiles no administrativos. | Departamento gestiona su ámbito, equipo consulta, analista dispone de mapa de solo lectura y auditor de auditoría. |
| W04 | P1 | Ciclo de vida | `ResolutionForm` permite únicamente reported y reintento de validación; backend `cambiarEstado` permite además resolved -> closed/reopened y closed -> reopened según rol. | Implementar cierre/reapertura para los roles permitidos. Separar validación administrativa de reparación. |
| W05 | P1 | Prioridad parcial | `use-incident-validation.ts:113-135` guarda estado y después prioridad; recuperación depende de decision/submitError local; `resolution-form.tsx` deja de ofrecerla tras volver/recargar. | Prioridad de una validada recuperable tras recarga sin revalidar. Acordar contrato si se necesita marcador de prioridad pendiente. |
| W06 | P1 | Sesión restaurada | `auth.service.ts:205-250` refresca usuario desde `/auth/me` pero no reaplica `canUseWebPanel`, y `use-auth.ts` sincroniza almacenamiento directamente. Un cambio a rol civic puede conservar la sesión UI. | Validar rol, origen, vigencia e identidad al restaurar/sincronizar. |
| W07 | P1 | Aislamiento | `App.tsx:133` key solo por incidencia; `use-incident-validation.ts:32,65` clave sin token. Al cambiar sesión con mismo ID, detalle anterior permanece hasta nueva carga; escrituras tardías pueden sustituir estado. | Asociar detalle, formularios y respuestas a identidad/rol/token; invalidar antes de render y descartar respuestas obsoletas. |
| W08 | P1 | Expiración/errores | Auditoría trata 401/403 explícitamente (`use-dashboard-auditoria.ts`); incidencias/mapa convierten errores en mensajes o excepciones genéricas. | Comportamiento uniforme de 401, 403, 404, 409, 503, fallo de red y respuesta inválida; no mostrar datos previos tras perder acceso. |
| W09 | P2 | Navegación | `App.tsx:14-45,113` lee `?incidencia`, abrir desde lista solo cambia estado; volver no elimina parámetro, recarga/atrás incoherentes. | URL canónica, historial y enlace directo coherentes. |
| W10 | P2 | Conteos/filtros | `incident-list-view.tsx:58-99,150` calcula conteos con páginas cargadas; `closed/reopened/rejected` no se incluyen en grupos. El mapa tiene ventana/límite propios. | Etiquetar conteos parciales y ventana, aclarar estados excluidos; no presentar como totales globales. |
| W11 | P2 | HTTP | `http.ts:30-50` cancela timeout al llegar las cabeceras; lectura JSON/texto posterior no queda cubierta. Lista/expediente usan banderas activas pero no cancelan red. | Timeout que cubra cuerpo, cancelación cuando cambie sesión/filtros, reintentos seguros; comprobar estado antes de repetir mutación incierta. |
| W12 | P2 | Diagnóstico | `login-view.tsx` expone consola técnica incluso en build productivo; `technical-console.tsx` imprime JWT entero si hay token. No se ha demostrado exposición a terceros; riesgo de captura accidental. | Consola/demos solo en desarrollo, nunca JWT completo; verificar bundle de producción. |
| W13 | P2 | Configuración | `nginx/default.conf.template` bloquea `/api/internal` y usa mismo origen; no define cabeceras de seguridad; `index.html` carga fuentes de Google y script inline, mapa usa hosts externos. Despliegue real no verificado. | Coordinar TLS/CSP y privacidad, sin romper fuentes/tiles/fotos ni cambiar infraestructura unilateralmente. |
| W14 | P2 | Rendimiento | Build JS 542.14 kB minificado (gzip 156.33 kB), supera aviso Vite de 500 kB. `incident-validation-view` 395 líneas, lista 282, consola 294. | Carga diferida de mapa/auditoría/diagnóstico, separar responsabilidades al modificar, sin silenciar warning. |
| W15 | P2 | Alcance | Mapa analista global, técnico solo asignadas; detalle técnico permite equipo, analista no consta en el guard de detalle (`findOne`). | Analista solo mapa; no ofrecer detalle sin contrato. Técnico de equipo no puede modificar asignación ajena. |
| W16 | P3 | Accesibilidad | Existen `useDialogDismiss`, tests de foco, controles etiquetados y reducción de movimiento; no hay evidencia de recorrido completo por teclado/lector en los nuevos roles, contraste/tamaños reales. | Foco, mensajes anunciados, navegación sin mapa, 375 px y escritorio/ambos temas. El listado accesible depende de W02. |
| W17 | P3 | Pruebas | `incident-list-view.test.tsx:68` fija que technician/department/team/analyst no consultan. Tests pasan aun con el flujo bloqueado. | Matriz de capacidades, contratos y acciones permitidas/denegadas; pruebas negativas y regresión. |
| W18 | P3 | Catálogo | Entorno limpio tenía 0 departamentos/equipos/técnicos; componente avisa si faltan departamentos, no distingue equipos/técnicos vacíos en selección. | Estados vacíos específicos y guía al operador; fixture mínimo fuera de producción. |
| W19 | P1 | Dependencias desarrollo | `npm audit` completo reportó 14 avisos (11 moderados, 1 alto, 2 críticos); `npm audit --omit=dev` reportó 0. Paquetes críticos `vite` (directo; GHSA-p4f5-76q4-ffq7) y `cross-spawn` (transitivo); alto `zod` (transitivo). No se ha demostrado explotabilidad de la app desplegada. | Triage de avisos y caminos de dependencia, actualización mínima compatible del lockfile, repetir CI y ambos audits; evitar `audit fix --force`. |

P0 bloquea operación; P1 alto impacto funcional/aislamiento; P2 mejora relevante; P3 calidad/verificación. Los casos estáticos son hipótesis verificables, no defectos reproducidos en navegador salvo W01/W02. Conservar guardas de contrato, proxy, foco, cancelación del mapa/auditoría y reintento de prioridad en sesión.

## Matriz de capacidades

| Perfil | Descubrimiento inmediato | Detalle | Acciones |
| --- | --- | --- | --- |
| admin / administrative | Listado y mapa globales | Sí | reported -> validated/rejected; asignar validated/assigned/reopened; prioridad según contrato; resolved -> closed/reopened; closed -> reopened. No iniciar/resolver reparación ajena. |
| department | Mapa departamento | Ámbito autorizado | Asignación y cierre/reapertura de resolved si autorizado; no validación inicial ni closed -> reopened. |
| team | Mapa equipo | Ámbito autorizado | Consulta; no botones de asignación ni reparación sin autorización. |
| technician | Mapa solo asignadas | Ámbito autorizado; acción únicamente si `technicianId === user.id` y estado válido | assigned -> in_progress -> resolved con causa no vacía, sin prioridad/asignación. Backend comprueba membresía activa. |
| analyst | Mapa global | No habilitar sin contrato | Solo mapa, sin acciones. |
| auditor | Dashboard auditoría | Detalle de evento autorizado | Solo lectura de auditoría. |
| civic | Sin acceso web | No | No |

No se sustituye autorización de servidor por rol/estado UI. `GET /incidents` queda solo para admin/administrative hasta que backend entregue listado paginado por ámbito. Mapa temporal: puntos con zoom suficiente, límite/truncado, ventana explícita; no equivale a listado. Registros sin coordenadas no se descubren por mapa. W02 permanece bloqueado hasta listado scoped. No solicitar `civicId` ajeno, usar admin para técnicos ni filtrar globalmente en cliente.

## Contrato de datos

| Método y ruta | Entrada | Salida/errores |
| --- | --- | --- |
| POST `/auth/login`, GET `/auth/me` | credenciales, JWT Bearer | token y usuario vigente; 401/403 |
| GET `/incidents` | filtros, cursor opcional, Bearer | array + `X-Next-Cursor`; 403 para técnico en versión auditada |
| GET `/incidents/map` | bbox, zoom, filtros documentados, Bearer | puntos/clusters, límite, truncated; alcance backend |
| GET `/incidents/:id` | id, Bearer | expediente, `technicianId`, `teamId`, `departmentId`, estado; 404 fuera de ámbito |
| PATCH `/incidents/:id/status` | `{status,cause}`, Bearer | expediente actualizado; 400,401,403,404,409,503; actor JWT |
| GET `/incidents/assignment-options` y PATCH `/incidents/:id/assignment` | JWT y cambios de destino | opciones autorizadas / expediente actualizado; no consultar para technician/team/analyst |
| PATCH `/incidents/:id/priority` | `{priority,cause}`, Bearer | expediente actualizado; recuperación de fallo parcial |

Referencias: `backend/docs/spec/endpoint/{get-incidents,get-incidents-map,get-incidents-id,patch-incidents-id-status,get-incidents-assignment-options,patch-incidents-id-assignment,patch-incidents-id-priority}/README.md`. Contrastar divergencias con controlador/servicio y owner. Mock solo en desarrollo con aviso explícito; no presentar escrituras simuladas como reales.

## Diseño mínimo

Reutilizar `IncidentListView`, `IncidentMapPanel`, `IncidentValidationView` y servicios. Separar capacidades de lectura, asignación, validación y transición en funciones puras; no ampliar `isAdministrativeRole`. Extraer formulario de acción de estado con causa, confirmación y respuesta real; conservar lectura para el equipo. Identidad, estado, permisos y errores en hooks/servicios. Refrescar mapa/listado. Conservar diseño zinc/Tailwind, tema, iconos lucide y diálogos accesibles; sin nuevas dependencias.

## Criterios de aceptación

1. Técnico real encuentra asignada por mapa autorizado (y listado tras W02), abre y ejecuta ambas transiciones sin consola ni admin. Estado coincide con servidor, no puede modificar otra incidencia.
2. Admin/department tienen solo acciones válidas; team, analyst y auditor no ofrecen acciones ajenas; civic no entra. Mapa con ámbito real, sin GET listado prohibido.
3. 401 cierra sesión y borra expedientes; 403/404 no exponen datos ni permiten acciones; 409 obliga recargar; red/503 no anuncian éxito. Causa vacía no se envía, sin duplicados.
4. Fallo de prioridad tras validar permite reintento incluso tras recarga sin repetir validación. Si servidor no distingue prioridad pendiente, documentarlo sin adivinar.
5. Cambio de cuenta/rol cancela peticiones obsoletas; no aparece expediente anterior ni mutaciones en nueva sesión. Rutas, historial y filtros funcionan al refrescar y volver.
6. Listado no confunde cargadas con totales; mapa muestra alcance y truncado. Catálogo vacío distingue departamento/equipo/técnico. Lectura accesible por teclado en 375 px/escritorio y ambos temas; W02 pendiente para navegar sin mapa.
7. Errores HTTP operables y timeout de cuerpo; no demos/JWT completo en producción; dependencias y proxy verificados sin cambios no acordados.
8. Tests cubren matriz de roles y estados, acciones no autorizadas, fallo parcial, carreras, paginación y navegación. Lint, typecheck, test y build pasan; medir bundle sin elevar límite. Prueba final de avisos requiere Android y técnico operando desde la web, no mutación manual API.

## Verificación

Unitarios Vitest y build según plan. No ejecutar e2e/integración adicionales sin petición explícita. Prueba real previa de notificaciones demuestra funcionamiento backend, no solución web implementada. Resultados y limitaciones en el plan.


### Ampliación tras E2E (2027-01-01)

Se sustituye la limitación temporal W02 para department, team y technician con GET /incidents/worklist (autorización por ámbito, filtros y cursor). El listado debe funcionar incluso sin viewport o con el mapa fallido, mostrar primero incidencias no terminadas y después prioridad descendente, con desempate por fecha y UUID. La prioridad máxima del grupo determina su color en todos los niveles de zoom, también al fusionar grupos, independientemente del estado de los miembros. Se mantiene la visualización individual de estados. El analista no obtiene acceso al listado operativo ni al detalle.
