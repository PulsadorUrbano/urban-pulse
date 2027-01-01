# Listado operativo y prioridad de agrupaciones — 2027-01-01

Responsable: José (solicitante). Asistente: ChatGPT; modelo GPT-6.2.

El técnico necesita descubrir su trabajo sin acercar el mapa. GET /incidents/worklist conserva el ámbito de departamento, equipo o técnico, sin cambiar permisos ni el listado ciudadano/global existente. Ordena en servidor antes de paginar: no terminadas, prioridad alta/media/baja, fecha descendente, UUID ascendente. Incluye prioridad en resumen. Usa los filtros y cursor existentes con rango operativo adicional. Sin nueva persistencia ni migración.

GET /incidents/map añade priority a cada cluster, máxima prioridad de sus miembros visibles autorizados. No depende del tamaño del grupo ni del estado. Ver contratos en el catálogo de endpoints.

Aceptación: listado técnico sin bbox, permisos no ampliados, paginación ordenada, mismas asignaciones que el mapa; cada grupo transmite prioridad máxima incluso con un solo caso de prioridad alta.
