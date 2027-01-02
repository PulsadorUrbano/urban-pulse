# 2027-01-02 — Especificación: unir y separar incidencias duplicadas en la web

- Desarrollador responsable: Jose (CodeJose21), responsable principal; Sofía Si Villalba Jiménez (Soviji13) participa.
- Asistente de IA: Claude Code
- Modelo de IA que creó la especificación: Claude Opus 5.6 (claude-opus-5-6)

- Rama: `feature/337-unificacion-reportes-frontend-web`.
- Última actualización: 2027-01-02.
- Estado: implementado y verificado.
- Plan: [Plan de implementación](./plan.md#confirmación-de-implementación).
- Referencias: #343, dentro de #337, y la [especificación general](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md), que fija las reglas.

## Objetivo y decisiones vigentes

El personal administrativo revisa posibles duplicadas, las une bajo una incidencia principal y puede separarlas. Todo el personal con acceso a la principal ve sus hijas.

- Alcance: vista de sugerencias, unión, hijas y separación en el detalle, y contexto guardado.
- La persona elige siempre la principal. El sistema solo propone una.
- Una hija no se gestiona directamente: su detalle remite a la principal.
- El contexto es el guardado al registrar la incidencia. La lista de hijas lo trae sin consultar servicios externos.
- Suposiciones por validar: ninguna.
- Fuera de alcance: búsqueda manual de una pareja no sugerida, descartar sugerencias, auditoría (#341), móvil (#344) y servicios de avisos y de contexto.

## Contexto verificado

- El detalle y las acciones están en `incident-validation-view.tsx`; la navegación, en `App.tsx`, usa parámetros de la URL.
- El listado, el listado de trabajo y el mapa del backend ya excluyen las hijas. La web cuenta lo que recibe, así que cada grupo cuenta una vez.
- No se añaden dependencias.

## Contrato de datos (backend real + mock)

### Backend real (consumo)

| Método y ruta | Entrada | Respuesta correcta | Referencia |
| --- | --- | --- | --- |
| GET `/incidents/duplicate-candidates` | `cursor` | 200, página de parejas con razones | [Contrato](../../../../../backend/docs/spec/endpoint/get-incidents-duplicate-candidates/README.md) |
| GET `/incidents/:id/children` | `cursor` | 200, página de hijas con `urbanContext` | [Contrato](../../../../../backend/docs/spec/endpoint/get-incidents-id-children/README.md) |
| POST `/incidents/:id/merge` | Hija, versiones y motivo | 200, principal e hija | [Contrato](../../../../../backend/docs/spec/endpoint/post-incidents-id-merge/README.md) |
| POST `/incidents/:id/children/:childId/split` | Versión y motivo | 200, principal e hija | [Contrato](../../../../../backend/docs/spec/endpoint/post-incidents-id-children-childId-split/README.md) |

- Permisos: sugerencias, unir y separar, solo `admin` y `administrative` con sesión real. Las hijas las lee quien accede a la principal.
- Errores: 401 cierra la sesión; 403, 404 y 409 muestran el mensaje del backend. Un 503 con mensaje, como el de agrupación desactivada, se muestra tal cual; sin mensaje, se informa de que no hay conexión.

### Mock (`src/mocks/`)

No hay mock: unir y separar cambia datos compartidos y simularlo daría una confirmación falsa.

## Contrato de UI y navegación

- «Duplicadas», en la cabecera del listado, abre `?vista=duplicadas`.
- El diálogo compara ambas incidencias, pide la principal y un motivo de hasta 1000 caracteres, y bloquea el segundo envío.
- Tras un conflicto se conserva el motivo y se ofrece recargar los datos.
- El detalle de la principal muestra «Incidencias agrupadas» y «Contexto al registrarla»; el de una hija, un aviso con enlace a la principal.

## Tipos y datos mock

| Tipo | Campos | Decisión |
| --- | --- | --- |
| `DuplicateCandidate`, `ChildIncident`, `MergeResult`, `CursorPage` (`types/incident-group.ts`) | Los del contrato | Solo los que usa la web |
| `IncidentDetail` | `principalId`, `childrenCount`, `version` y `urbanContext` | Opcionales: las respuestas de PATCH no los incluyen |

- Almacenamiento: solo en el backend.

## Diseño mínimo

`incident-group.service.ts` valida las respuestas. `use-cursor-pages` sirve para sugerencias e hijas, y `use-group-mutation`, con `group-dialog`, para unir y separar.

## Criterios de aceptación

1. Administración ve las parejas con sus razones y une una con principal, motivo y un solo envío.
2. Un conflicto no pierde el motivo y permite recargar y reintentar.
3. La principal muestra sus hijas y permite separarlas; la hija no ofrece gestión.
4. Se ve el contexto guardado de la principal y de sus hijas, sin consultas externas por cada hija.
5. Un grupo cuenta una vez en el listado y el mapa.
6. Los demás roles no acceden a las sugerencias ni a separar, tampoco por enlace directo.
7. Sin candidatas o con un error, la vista lo distingue y permite reintentar.
8. Ante un 401 o 403 desaparecen los datos cargados y el cursor; ante un fallo de red se conservan.

## Estrategia de verificación

Pruebas unitarias del servicio, los hooks, los permisos y los estados, y un recorrido en navegador contra el backend real con una base desechable. Los resultados están en [el plan](./plan.md#confirmación-de-implementación).
