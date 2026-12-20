# Medición local de auditoría (#282)

Responsable: Artina, con asistencia de Codex (GPT-6, variante no expuesta).

- Fecha: 2026-12-20T19:34:42.568Z.
- Proyecto: urbanpulse-integrada-60aea27ddd53.
- Dictamen: **INCOMPLETO**.
- Modo: humo; no acredita objetivos.
- Cierre comprobado: true. Volúmenes conservados.
- Programadas/confirmadas/visibles: 0/0/0.
- Fracción confirmada consultable < 5 s: sin datos.

| Ruta | Peticiones | Errores | p95 ms (todos los intentos) |
| --- | --- | --- | --- |
| global | 24 | 0 | 68.64999999999998 |
| filtrado | 24 | 0 | 102.54999999999991 |
| cursor | 24 | 0 | 39.39999999999999 |
| detalle | 24 | 0 | 31.24999999999999 |
| indicadores | 22 | 0 | 80.99999999999999 |

Configuración, recursos efectivos, revisión Git, recuentos, reconciliación y todas las muestras numéricas en [resultado.json](resultado.json).

Reloj monotónico del mismo host desde respuesta HTTP confirmada, incluido lookup de identidad outbox y sondeo de 100 ms; no es una medición desde el instante exacto del commit SQL. Ambos servicios, productor y sonda comparten proceso Node; k6 usa Docker con una CPU y 512 MiB. Historia inicial sintética insertada antes de medir. No acredita capacidad cloud, AWS ni restauración.
