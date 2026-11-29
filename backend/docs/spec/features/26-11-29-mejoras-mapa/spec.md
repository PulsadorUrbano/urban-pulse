# 2026-11-29 — Especificación: mejoras del mapa móvil

- Desarrollador responsable: pendiente de asignación.
- Asistente de IA: Codex. Modelo: GPT-6 (versión exacta no disponible).
- Rama: `feat/include-map-limitations`. Estado: borrador, implementación iniciada.
- Plan: [plan de implementación](plan.md). Referencia: [PR 218](https://github.com/PulsadorUrbano/urban-pulse/pull/218) y [#136](https://github.com/PulsadorUrbano/urban-pulse/issues/136).

## Objetivo y alcance

Reducir las peticiones necesarias para mostrar incidencias propias en el mapa móvil, conservando filtros, agrupación, recarga y separación de sesiones. Se mantiene la política actual: un ciudadano solo consulta sus propias incidencias. La integración web queda fuera.

Ponytail: reutilizar el listado paginado y su autorización antes de introducir otro endpoint; cargar fotos solo al seleccionar una incidencia. No crear un catálogo geográfico de assets sin fuente y coordenadas. El modelo `UrbanAsset` actual solo tiene identificador y nombre.

## Contrato propuesto

Ampliar de forma aditiva `GET /incidents` para incluir `categoryId`, `category`, `urbanAssetId` y `location` (`latitude`, `longitude`, o `null`) en cada resumen. Mantener filtros, paginación, orden y control de acceso existentes. No incluir fotos, datos personales ni direcciones. El móvil sigue todas las páginas, excluye `resolved` y `closed`, y omite incidencias sin coordenadas. Al seleccionar una incidencia propia obtiene su detalle y fotos con el endpoint existente; los fallos se muestran sin sustituirlos silenciosamente por datos ficticios.

La respuesta ampliada es aditiva; documentar el contrato y comprobar los consumidores existentes. No se cambian modelos ni migraciones. El comportamiento del mock debe seguir siendo funcional y señalar su origen.

## Pendientes de decisión

- Visibilidad de incidencias ajenas de prioridad alta/media y exposición de ubicación y fotos: pendiente de autorización del equipo; no ampliar acceso en esta fase.
- Assets: decidir si el filtro se refiere al asset asociado a una incidencia o a puntos independientes. Para estos últimos hacen falta fuente, tipos y coordenadas.
- Confirmar icono definitivo y origen/licencia de imágenes de prueba. No sustituir imágenes por otras sin fuente adecuada.
- Verificación manual con backend real y Android; también comprobar iOS. No afirmar que se ha ejecutado sin evidencia.

## Criterios de aceptación

1. Una carga del mapa realiza una petición por página y ninguna petición de detalle por marcador; el detalle se solicita al seleccionarlo.
2. Se mantienen paginación, filtros, clustering, estados visibles y recarga al recuperar el foco.
3. No se muestran datos de otra sesión ni incidencias ajenas; los errores 401/403/5xx no se ocultan como datos reales.
4. Un resumen sin ubicación se omite; categorías y assets opcionales no impiden cargar el mapa.
5. Se documentan y prueban el contrato, los errores, las páginas y la carga diferida; quedan registrados los límites pendientes.
