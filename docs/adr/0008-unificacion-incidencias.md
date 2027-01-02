# ADR 0008: Unificación de incidencias en una principal

- Estado: Aceptado el 2027-01-02, revisable. Implementado y verificado en local; pendiente de activar.
- Fecha de registro: 2026-11-27.
- Relacionados: [Diseño de unificación de incidencias](../disenyo/disenyo.md#unificación-de-incidencias), [especificación](../spec/features/27-01-01-unificacion-reportes/spec.md).

## Contexto

Varios ciudadanos pueden reportar un mismo problema. Actualmente cada reporte se guarda como una incidencia con su ciudadano, ubicación e historial. Si se gestionan por separado, se puede trabajar varias veces sobre el mismo problema.

Se necesita gestionar el problema una sola vez, manteniendo la trazabilidad de cada reporte y sin obligar a cambiar los microservicios de notificaciones y de contexto.

## Decisión

Enlazar las incidencias existentes: una es la principal y las demás son sus hijas mediante una referencia opcional. Solo hay un nivel y cada hija tiene como máximo una principal.

- El personal `admin` o `administrative` confirma las uniones sugeridas y puede separarlas. Ambas acciones quedan en un historial inmutable.
- Los cambios de estado, prioridad y asignación de la principal se aplican a las hijas en la misma transacción, y estas no se gestionan por separado.
- Los listados municipales, el mapa y las métricas muestran solo la principal. Cada ciudadano sigue consultando su propia incidencia.

## Cambio respecto a la propuesta inicial

La versión del 2026-11-27 proponía separar los reportes de la incidencia normalizada y descartaba enlazar incidencias, porque obliga a identificar un registro principal y a controlar que no haya relaciones contradictorias. Se cambia de opción porque:

- Cada incidencia ya contiene todo lo que tendría un reporte, así que no hay que migrar datos ni cambiar identificadores.
- Las hijas siguen emitiendo sus eventos, por lo que los avisos llegan sin modificar notificaciones.
- La persona que confirma la unión elige la principal, y la base de datos impide las relaciones contradictorias.

## Alternativas consideradas

- **Borrar los reportes duplicados:** pierde información y trazabilidad. Además, la base de datos impide borrar incidencias.
- **Separar reportes e incidencia normalizada:** distingue mejor ambos conceptos, pero exige nuevas entidades, migrar todos los datos y adaptar clientes y microservicios.
- **Crear una incidencia nueva como principal:** exigiría inventar un ciudadano y generaría un aviso de alta adicional.

## Consecuencias

Positivas:

- La migración es aditiva y los contratos actuales se mantienen.
- Se conserva la aportación de cada ciudadano y se pueden corregir uniones equivocadas.

Negativas y riesgos:

- El estado se repite en cada hija. Toda escritura operativa debe pasar por la cascada para que no se desalineen.
- Los grupos grandes generan un evento de auditoría por incidencia en cada cambio.
- Toda consulta que cuente casos debe excluir las hijas.
- Las uniones y separaciones no aparecen en el servicio de auditoría hasta completar #341.
