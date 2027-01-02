# Especificación — Unificación de incidencias en una principal

- Fecha: 2027-01-01. Última revisión: 2027-01-02.
- Estado: decisiones acordadas el 2027-01-02, revisables; implementado y verificado en local según [plan.md](plan.md), con las comprobaciones pendientes que indica.
- Responsable principal: Jose (CodeJose21), autor de la propuesta y de este documento.
- Participación: Sofía Si Villalba Jiménez (Soviji13), en la revisión del modelo de principal e hijas y de su alcance.
- Macro-issue: #337. Requisito: #16. Ramas de trabajo según CONTRIBUTING.md.
- Decisión arquitectónica: [ADR 0008](../../../adr/0008-unificacion-incidencias.md).

## 1. Objetivo y alcance

Varios ciudadanos pueden reportar el mismo problema urbano. El personal municipal lo gestiona una sola vez, mediante una incidencia **principal** que agrupa a las demás, sus **hijas**. Las hijas siguen existiendo con su ciudadano, fotos, ubicación e historial.

Incluye detección asistida de coincidencias, confirmación humana, separación, API, web, mapa y métricas. El servicio de incidencias es el único propietario de estos datos y reglas.

Fuera de alcance:

- **Microservicio de notificaciones:** no se modifica. Recibe los mismos eventos que hoy.
- **Microservicio de contexto (AEMET y otras fuentes):** no se modifica. Cada incidencia conserva su contexto.
- **Auditoría de uniones y separaciones (#341):** se considera necesaria, pero se hará en un plan propio. Véase el apartado 8.
- Borrado de incidencias, fusión automática, reconocimiento visual, entrenamiento de modelos, servicios externos de IA y despliegue.

## 2. Flujo

1. El sistema detecta que varias incidencias pueden ser el mismo problema.
2. La sugerencia aparece en el panel de administración, con sus razones.
3. Un usuario `admin` o `administrative` la revisa, elige la principal y acepta la unión con un motivo.
4. Las incidencias se ven como una sola en listados, mapa y métricas. Al abrir la principal se consultan sus hijas.
5. Los cambios de la principal se aplican también a las hijas, y cada ciudadano sigue la suya como siempre.
6. Si la unión era un error, el mismo personal separa la hija con un motivo.

## 3. Modelo (#338)

| Elemento | Responsabilidad |
| --- | --- |
| `Incident.principalId` (nuevo, opcional) | Apunta a la incidencia principal. Nulo en incidencias sueltas y en principales. |
| `CambioAgrupacion`, tabla `grouping_changes` (nueva) | Historial de solo adición: incidencia hija, principal, tipo (`union` o `separacion`), actor, motivo y fecha. |

La principal es una de las incidencias existentes. No se crea una incidencia nueva, porque exigiría inventar un ciudadano y generaría otro aviso de alta al personal.

No hacen falta una entidad `Report`, una tabla de membresías ni una migración de datos: cada incidencia ya conserva la aportación original, y las anteriores a este cambio quedan sueltas.

Invariantes garantizadas por la base de datos, también con operaciones concurrentes:

- Una incidencia tiene como máximo una principal y nunca es su propia principal.
- Solo hay un nivel: una hija no puede tener hijas y una principal con hijas no puede pasar a ser hija.
- Ni las incidencias ni el historial de agrupación se borran, y el historial no se modifica.

## 4. Reglas de negocio (#340)

### 4.1 Unión

- La hija debe estar en `reported` o `validated`, sin asignación, sin principal y sin hijas.
- La principal debe estar en `reported`, `validated`, `assigned` o `in_progress`, y no ser hija de otra. Se excluyen `rejected`, `resolved` y `closed`. También `reopened`, hasta que se vuelva a asignar: una hija solo podría alcanzar ese estado pasando por `resolved`, lo que enviaría un aviso falso.
- Si la hija está más avanzada que la principal, se rechaza la unión: debe elegirse como principal la más avanzada.
- Si la hija tiene más prioridad que la principal, se rechaza la unión. Antes hay que elevar la prioridad de la principal con la operación existente.
- Si ambas tienen un activo urbano conocido y es distinto, se rechaza. Una categoría distinta solo genera una advertencia.
- Al unirse, la hija se pone al día con el estado, la prioridad y la asignación de la principal. Recorre los estados intermedios, porque la base de datos no permite saltarlos, y cada paso queda en su historial y en auditoría con las acciones v1 existentes.

### 4.2 Cambios en cascada

- Un cambio de estado, prioridad o asignación de la principal se aplica a todas sus hijas en la misma transacción. Cada hija guarda su historial y emite su propio evento v1.
- Una hija no admite cambios directos de estado, prioridad o asignación: se responde `409` e indica que se gestionan desde la principal.
- El ciudadano puede seguir añadiendo fotos a su incidencia aunque sea hija.

### 4.3 Separación

- La hija vuelve a ser una incidencia suelta y conserva el estado, la prioridad y la asignación que tenga en ese momento. No se deshacen acciones pasadas.
- Para llevarla a otra principal hay que separarla primero; la unión posterior debe cumplir las reglas de 4.1.
- La principal no se separa de su grupo: se separan sus hijas.

### 4.4 Concurrencia y reintentos

- Unir, separar y los cambios de una principal bloquean primero la principal, y las uniones se hacen de una en una. Así una hija no cambia de grupo a mitad de una operación ni hay esperas cruzadas. Relación, historiales y outbox se guardan en una única transacción, sin llamadas a RabbitMQ, S3 ni HTTP.
- La petición incluye la versión esperada de las incidencias. Si alguna ha cambiado, se responde `409` e indica que hay que recargar.
- Esa versión suma la de auditoría y el número de uniones y separaciones que tiene la incidencia como hija. Así cambia siempre al unir o separar, aunque no haya eventos, y una petición antigua no deshace lo que otra persona hizo después. `versionAuditoria` no se toca, para no dejar huecos en la auditoría.
- Repetir una unión ya hecha con la misma principal devuelve el estado actual sin cambios ni eventos nuevos. Por eso no se necesita una tabla de operaciones ni una clave de idempotencia.

## 5. Detección de similares (#339)

Los candidatos son incidencias sin principal y no terminales que cumplan las reglas de unión. Se buscan por activo urbano compartido o por distancia y ventana temporal, combinando categoría (si existe), diferencia de fechas y similitud de título y descripción. La búsqueda es SQL parametrizada, con filtro geográfico, texto normalizado y orden determinista, sin servicios externos. No se comparan nombres, contactos ni fotos. Una señal ausente se omite y se renormalizan los pesos; no se asume coincidencia.

Los valores iniciales son 100 m y 7 días, configurables y solo para calibrar. Cada sugerencia devuelve una puntuación con sus razones, no una probabilidad. Se medirán precisión@k y cobertura sobre un conjunto anotado con positivos y negativos antes de acordar los umbrales definitivos. Un fallo del detector nunca impide crear una incidencia.

## 6. API y compatibilidad

Los contratos actuales se mantienen. Rutas nuevas, todas para `admin` y `administrative` salvo que se indique otra cosa:

| Endpoint | Finalidad |
| --- | --- |
| GET /incidents/duplicate-candidates | Sugerencias paginadas para el panel, con razones; filtro opcional por incidencia. |
| GET /incidents/:id/children | Hijas de una principal, paginadas; personal autorizado según su ámbito actual. |
| POST /incidents/:id/merge | `{childId, expectedVersion, expectedChildVersion, reason}`; une la hija a la principal. |
| POST /incidents/:id/children/:childId/split | `{expectedChildVersion, reason}`; separa la hija. |

- `GET /incidents` municipal y el mapa devuelven solo incidencias sin principal.
- El listado de un ciudadano devuelve todas las suyas, sean sueltas, principales o hijas. Sus identificadores y enlaces no cambian.
- El detalle municipal añade `principalId`, `childrenCount` y `version`, que es el valor de `expectedVersion` o `expectedChildVersion`. El detalle que recibe la ciudadanía no revela que existe un grupo.

## 7. Seguridad y privacidad

- `admin` y `administrative` unen y separan. Los roles `department`, `team` y `technician` solo consultan, dentro de su ámbito actual. `civic` solo accede a sus incidencias.
- Los permisos se validan en cada petición, no en la interfaz. Para evitar enumeración, un recurso no visible devuelve `404`.
- Un ciudadano nunca ve autores, fotos, descripciones ni el número de incidencias de otros.
- El motivo es obligatorio y acotado. No se registran textos libres ni datos personales en los logs.

## 8. Notificaciones y auditoría

**Notificaciones.** Cada hija emite su propio `incident.status_changed`, así que el servicio avisa a su ciudadano sin ningún cambio. Si una persona tiene dos incidencias en el mismo grupo recibe dos avisos: es lo esperado, porque hizo dos reportes independientes.

La cascada de una asignación emitiría un correo al técnico por cada hija. Se evita en el backend: la consulta interna de destinatarios de `assigned` devuelve una lista vacía si la incidencia es hija. El contrato de esa consulta no cambia. Unir y separar no genera avisos propios.

**Auditoría.** Los cambios en cascada ya quedan auditados con las acciones v1. Quién une o separa, cuándo y por qué queda en `grouping_changes` hasta que se aborde #341.

Aviso para #341: el exchange y la clave `incident.event` también alimentan la cola de notificaciones, que rechaza acciones y versiones desconocidas y las envía a su cola de fallidos. Los eventos nuevos deberán publicarse con otra clave para no afectar a ese servicio.

## 9. Web, móvil y métricas (#343 y #344)

- **Web:** panel de sugerencias con razones, elección de principal, motivo y confirmación. La principal muestra cuántas hijas tiene y permite abrirlas y separarlas. Tras un `409` se ofrece recargar.
- **Datos de contexto:** el detalle de la principal muestra el contexto ya guardado de ella y de sus hijas, sin consultar el servicio externo por cada hija. La web no muestra hoy ese contexto, por lo que es una vista nueva.
- **Móvil:** «Mis incidencias» no cambia, porque cada hija conserva su identificador y su estado. El endpoint del mapa devuelve una incidencia por grupo; el mapa actual de la app usa las incidencias propias y las muestra todas.
- **Métricas:** los casos se cuentan con las incidencias sin principal; las aportaciones, con todas.

## 10. Migración y operación

La migración es solo aditiva: una columna opcional y una tabla, sin modificar filas. Se aplica con la aplicación parada, sin doble escritura. Las mutaciones quedan detrás de una opción desactivada por defecto.

Tras las primeras uniones no es seguro volver a un código que ignore `principalId`, porque mostraría las hijas como casos sueltos y permitiría cambiarlas por separado. En ese caso se desactivan las mutaciones, se conservan los datos y se corrige hacia delante.

## 11. Criterios de aceptación (#345)

| ID | Evidencia esperada |
| --- | --- |
| AC01 | Dos ciudadanos crean incidencias y se unen: una visible en listado y mapa municipal, y ambas conservadas con fotos, autor y fecha. |
| AC02 | Cada ciudadano consulta el estado desde la suya y nunca ve datos de la otra. |
| AC03 | Separar una hija la devuelve al listado con su estado actual y deja constancia en el historial. |
| AC04 | Una unión prohibida por estado, asignación, prioridad, activo o permisos no modifica nada ni emite eventos. |
| AC05 | Uniones concurrentes, cambios de estado simultáneos y reintentos no dejan relaciones contradictorias ni hijas desalineadas. |
| AC06 | Candidatos deterministas, con razones, paginación y ámbito; un fallo del detector no impide el alta. |
| AC07 | La migración conserva todos los datos y deja sueltas las incidencias existentes. |
| AC08 | Con RabbitMQ caído la operación funciona y los eventos v1 de las hijas se publican al recuperarse. |
| AC09 | Resolver la principal genera un aviso por cada incidencia del grupo a su ciudadano, y asignarla genera un solo correo al técnico, sin cambios en notificaciones. |
| AC10 | Web y móvil presentan recuentos, estados y errores correctos. |
| AC11 | Rendimiento medido con 50.000 incidencias, con planes SQL y p95. |

## 12. Decisiones

Acordadas el 2027-01-02 entre Jose y Sofía. Pueden modificarse más adelante.

| ID | Decisión |
| --- | --- |
| D1 | Principal e hijas son incidencias existentes; se conservan sus identificadores. Sustituye a la separación entre reporte y caso. |
| D2 | Solo `admin` y `administrative` unen y separan. |
| D3 | Reglas conservadoras de estado, asignación y prioridad del apartado 4. |
| D4 | Umbrales iniciales de 100 m y 7 días, pendientes de calibrar. |
| D5 | Notificaciones y contexto no se modifican; la auditoría de uniones queda fuera de este plan. |
| D6 | Migración aditiva con la aplicación parada, sin doble escritura. |
| D7 | Medir primero el rendimiento y fijar después el límite de latencia. |
