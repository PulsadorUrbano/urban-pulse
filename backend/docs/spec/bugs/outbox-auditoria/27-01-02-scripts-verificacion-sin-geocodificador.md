# 27-01-02 - Corrección de bug: scripts de verificación de auditoría sin geocodificador

- Desarrolladora responsable: Sofía Si Villalba Jiménez (Soviji13).
- Asistente de IA: Claude Code.
- Modelo de IA: claude-opus-5-6.

- Funcionalidad: outbox de auditoría y su publicador.
- Estado: corregido en la rama `fix/347-scripts-verificacion`, pendiente de integrar en `dev`.
- Referencias: issue #347, [plan de la outbox](../../features/26-12-08-outbox-auditoria/plan.md) y [plan del publicador](../../../../../docs/spec/features/26-12-09-publicador-outbox-auditoria/plan.md).

## Contexto y diagnóstico

### Qué es la outbox

Cada cambio de una incidencia (crearla, validarla, asignarla...) debe quedar registrado en la auditoría, que vive en otro servicio y recibe los avisos por RabbitMQ. Si el backend guardara el cambio y después enviara el aviso directamente, una caída de RabbitMQ entre ambos pasos perdería el aviso.

La outbox, o bandeja de salida, lo evita en dos pasos:

1. El cambio y su evento se guardan juntos en PostgreSQL, en la misma transacción. El evento va a la tabla `audit_outbox`. O se guardan los dos o ninguno.
2. El publicador lee después los eventos pendientes de esa tabla y los envía a RabbitMQ. Si falla, siguen pendientes y se reintentan.

Dos comandos comprueban esto con servicios reales en Docker, algo que las pruebas unitarias no cubren:

| Comando | Qué comprueba |
| --- | --- |
| `npm run verify:outbox` | El paso 1: transacciones, concurrencia y reversión si falla la escritura del evento. |
| `npm run verify:publicador` | El paso 2: envío, reintentos y recuperación tras caídas de RabbitMQ. |

### Qué fallaba

Los dos comandos terminaban con error. La aplicación no estaba afectada: NestJS entrega a cada servicio sus dependencias según su tipo. Los scripts, en cambio, crean `IncidentsService` a mano y dependen del orden de los parámetros.

| | Primer parámetro | Segundo | Tercero |
| --- | --- | --- | --- |
| Lo que espera el servicio | base de datos | geocodificador | auditoría |
| Lo que pasaban los scripts | base de datos | auditoría | nada |

El geocodificador convierte coordenadas en una dirección. Al faltar, la auditoría ocupaba su sitio y el servicio se quedaba sin auditoría. Al intentar guardar el evento se producía un error, que el servicio presenta como un fallo de almacenamiento aunque PostgreSQL funcionaba.

| Script | Dónde fallaba | Error |
| --- | --- | --- |
| `verificar-outbox.mjs` | En el primer cambio de estado. | `No se pudo cambiar el estado de la incidencia en PostgreSQL.` y `El almacenamiento de incidencias no está disponible.` |
| `verificar-publicador.mjs` | Al crear una incidencia con RabbitMQ parado. Las comprobaciones anteriores pasaban. | `ServiceUnavailableException: El almacenamiento de incidencias no está disponible.` |

### Por qué no se detectó

- Los dos trabajos se hicieron en ramas distintas. Los scripts llegaron a `dev` con las PR #293 y #295, cuando el servicio tenía dos parámetros. La PR #211 integró después el geocodificador y no actualizó los scripts.
- Los scripts son `.mjs`: TypeScript no los revisa y la compilación no avisa del parámetro que falta.
- El workflow de CI del backend ejecuta compilación, lint y pruebas unitarias, pero no estos comandos.

## Alcance y decisiones

- Ambos scripts pasan un geocodificador de prueba que siempre devuelve `null`, es decir, sin dirección. El servicio ya admite ese resultado y guarda solo la ubicación.
- No se usa el geocodificador real: la verificación no debe depender de un proveedor externo. `scripts/auditoria/entorno-integrado.mjs` ya lo sustituye del mismo modo.
- No cambia el código de la aplicación ni se elimina o relaja ninguna comprobación.

## Archivos y tareas

| Archivo | Cambio | Estado |
| --- | --- | --- |
| backend/scripts/verificar-outbox.mjs | Pasar el geocodificador de prueba. | Hecho |
| backend/scripts/verificar-publicador.mjs | Pasar el geocodificador de prueba. | Hecho |

## Verificación

Para comprobarlo, desde `backend/`, con Docker en marcha y las dependencias instaladas, uno después del otro:

```bash
npm run verify:outbox
npm run verify:publicador
```

Deben acabar con `Verificación PostgreSQL de outbox completada` y `Verificación del publicador completada`. Durante la ejecución aparecen mensajes `ERROR` y `WARN` esperados: los scripts provocan fallos a propósito para comprobar la recuperación.

- [x] Reproducir ambos fallos antes del cambio y comprobar la corrección con los propios scripts. No se añade una prueba unitaria: el defecto estaba en los scripts, no en el servicio.
- [x] Ejecutar `pnpm run build`, `pnpm run lint` y `pnpm test`.
- [x] Comprobar enlaces, rutas y `git diff --check`.
- [x] Fichas de endpoints: no aplica, no cambia ningún contrato.

## Confirmación

- Estado final: ambos comandos terminan correctamente, 2027-01-02.
- Comprobaciones:

| Comprobación | Resultado |
| --- | --- |
| Ambos scripts antes del cambio | Fallan con los errores indicados. |
| `npm run verify:outbox` | Correcto. |
| `npm run verify:publicador` | Correcto. |
| `pnpm run build` | Correcto. |
| `pnpm run lint` | Correcto, con avisos en pruebas que este cambio no toca. |
| `pnpm test` | 825 pruebas correctas en 63 archivos. |

- Otros scripts: se revisó, leyendo el código, cómo crean servicios a mano los demás scripts de `backend/scripts/`. No se encontraron más parámetros desfasados. Esos scripts no se ejecutaron.
- Decisiones y desviaciones: no se registra en `bugs/todo.md`, que recoge bugs pendientes, porque se corrige directamente.
- Pendientes: los scripts siguen fuera de CI y sin comprobación de tipos, así que otro cambio de parámetros podría volver a romperlos sin aviso. Queda fuera de #347.
