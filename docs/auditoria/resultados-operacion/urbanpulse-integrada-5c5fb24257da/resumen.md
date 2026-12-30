# Ensayo de operación de auditoría (#283)

Responsable: Artina, con asistencia de Codex (GPT-6, variante no expuesta).

- Fecha: 2026-12-30T18:07:07.916Z.
- Origen: urbanpulse-integrada-5c5fb24257da.
- Destino nuevo: urbanpulse-integrada-c9d4939f6542.
- Dictamen: **COMPLETADO**.
- Restauración de ambas bases: true.
- Restricciones e inmutabilidad: true.
- Consultas tras restaurar: true.
- Recuperación de pendiente: true.
- Duplicado sin modificar receivedAt: true.
- Desactivación y reactivación conservando datos: true.
- Cierre origen/destino: true/true; volúmenes conservados.

[Datos numéricos y hashes de copias](resultado.json). Los dumps con datos de prueba viven en el temporal propio y se eliminan al cerrar; no se versionan. No restaura físicamente mensajes de RabbitMQ: utiliza un broker nuevo y recupera un pendiente de la base principal. No acredita restauración cloud, S3, roles/ACL SQL de producción ni retención acordada con cliente.
