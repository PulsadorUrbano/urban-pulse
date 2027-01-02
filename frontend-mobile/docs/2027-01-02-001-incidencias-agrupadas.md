# Sesión — 2027-01-02 · Comprobación de incidencias agrupadas en la app

- Desarrollador responsable: Jose (CodeJose21), responsable principal; Sofía Si Villalba Jiménez (Soviji13) participa.
- Asistente de IA: Claude Code
- Modelo de IA: Claude Opus 5.6 (claude-opus-5-6)

## Contexto

Fase 6 (#344) del [plan de unificación](../../docs/spec/features/27-01-01-unificacion-reportes/plan.md). El ayuntamiento puede agrupar incidencias bajo una principal. La ciudadanía debe seguir usando la suya sin notar el grupo.

## Alcance

Comprobar la app y corregir solo lo que falle. No ha hecho falta cambiar código.

## Cómo se ha comprobado

La app en su versión web, a 375 px, contra el backend real con una base temporal, fotos ficticias y dos ciudadanos: Ana, autora de la principal, y Luis, autor de dos hijas y de otra incidencia suelta.

- [x] «Mis incidencias» muestra a Luis sus tres incidencias con su estado, y a Ana solo la suya.
- [x] El detalle de una hija conserva su identificador y sus fotos, y no muestra las de la principal. Se pueden añadir fotos después de unirla.
- [x] Al resolver la principal, la hija pasa a «Resuelta» al volver a la lista.
- [x] La ruta que abre un aviso, `/incidents/<id de la hija>`, muestra la hija. Con el identificador de la principal ajena se ve «no existe».
- [x] La respuesta no incluye `principalId`, `childrenCount` ni `version`.
- [x] `GET /incidents/map` da a la ciudadanía un punto por grupo, sin autor.

## Mapa

La pestaña Mapa usa hoy las incidencias propias, no `GET /incidents/map`. Por eso dos reportes propios del mismo grupo se ven como dos puntos. Se mantiene así: son dos reportes independientes, igual que en «Mis incidencias», y fundirlos revelaría el grupo. El [mapa de todos los autores](spec/features/16-12-26-mapa-incidencias-todos-autores/spec.md), pendiente, usará el endpoint y mostrará uno por grupo.

## Estado / Verificación

`pnpm test` (1415 pruebas en 108 archivos), `pnpm typecheck` y `pnpm lint` correctos.

## Pendiente / diferido

- Repetir el recorrido en un móvil Android, con el mapa nativo y un aviso push real, en la fase 7 (#345). Aquí el mapa se comprobó con el servicio de la app, no en pantalla.
- En la versión web de desarrollo, NativeWind muestra un error de `darkMode` y la sesión se pierde al recargar. No afecta a este cambio.
