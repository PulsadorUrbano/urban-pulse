# Medición local de auditoría (#282)

Responsable: Artina, con asistencia de Codex (GPT-6, variante no expuesta).

- Fecha: 2026-12-20T19:38:29.054Z.
- Proyecto: urbanpulse-integrada-728e8fb935da.
- Dictamen: **CUMPLIDO**.
- Modo: completo.
- Cierre comprobado: true. Volúmenes conservados.
- Programadas/confirmadas/visibles: 600/600/600.
- Fracción confirmada consultable < 5 s: 1.

| Ruta | Peticiones | Errores | p95 ms (todos los intentos) |
| --- | --- | --- | --- |
| global | 1068 | 0 | 20 |
| filtrado | 1068 | 0 | 20 |
| cursor | 1070 | 0 | 22.549999999999955 |
| detalle | 1069 | 0 | 18 |
| indicadores | 1070 | 0 | 34 |

Configuración, recursos efectivos, revisión Git, recuentos, reconciliación y todas las muestras numéricas en [resultado.json](resultado.json).

Reloj monotónico del mismo host desde respuesta HTTP confirmada, incluido lookup de identidad outbox y sondeo de 100 ms; no es una medición desde el instante exacto del commit SQL. Ambos servicios, productor y sonda comparten proceso Node; k6 usa Docker con una CPU y 512 MiB. Historia inicial sintética insertada antes de medir. No acredita capacidad cloud, AWS ni restauración.
