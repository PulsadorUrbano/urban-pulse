# Ensayo de operación de auditoría (#283)

Responsable: Artina, con asistencia de Codex (GPT-6, variante no expuesta).

- Fecha: 2026-12-30T17:57:39.889Z.
- Origen: urbanpulse-integrada-9a55887db768.
- Destino nuevo: urbanpulse-integrada-6f984b1ad9fb.
- Dictamen: **INCOMPLETO**.
- Restauración de ambas bases: false.
- Restricciones e inmutabilidad: false.
- Consultas tras restaurar: false.
- Recuperación de pendiente: false.
- Duplicado sin modificar receivedAt: false.
- Desactivación y reactivación conservando datos: false.
- Cierre origen/destino: true/true; volúmenes conservados.

[Datos numéricos y hashes de copias](resultado.json). Los dumps con datos de prueba viven en el temporal propio y se eliminan al cerrar; no se versionan. No restaura físicamente mensajes de RabbitMQ: utiliza un broker nuevo y recupera un pendiente de la base principal. No acredita restauración cloud, S3, roles/ACL SQL de producción ni retención acordada con cliente.
