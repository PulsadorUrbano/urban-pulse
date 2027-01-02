# POST /incidents/:id/merge - Unir una incidencia a una principal

- Fecha de revisión: 2027-01-02.
- Estado: implementado en la rama de #337, pendiente de integrar. Verificado por HTTP con JWT y PostgreSQL reales.
- Acceso: `Authorization: Bearer <JWT>` y rol `admin` o `administrative`, también con DEV_MODE.
- Finalidad: convertir `childId` en hija de la incidencia `:id`.

## Entrada

| Campo | Contrato |
| --- | --- |
| `childId` | UUID de la futura hija, distinto de `:id`. |
| `expectedVersion` | `version` de la principal que vio quien decide. |
| `expectedChildVersion` | `version` de la hija. |
| `reason` | Motivo, de 1 a 1000 caracteres. |

Todos son obligatorios y no se admiten otros. Las versiones se obtienen con `GET /incidents/:id`.

## Efecto

La hija se pone al día con la principal (estado, prioridad y asignación), pasando por los estados intermedios. Cada paso queda en su historial y emite su evento. La unión queda en `grouping_changes`.

Repetir una unión ya hecha responde 200 sin cambiar nada, aunque las versiones sean antiguas. Si la hija se separó después, la petición antigua responde 409.

## Respuesta 200

```json
{
  "principal": {
    "id": "00000000-0000-4000-8000-000000000001",
    "title": "Farola apagada",
    "status": "validated",
    "priority": "medium",
    "categoryId": null,
    "principalId": null,
    "createdAt": "2026-12-30T10:00:00.000Z",
    "version": 3
  },
  "child": {
    "id": "00000000-0000-4000-8000-000000000002",
    "title": "Farola apagada",
    "status": "validated",
    "priority": "medium",
    "categoryId": null,
    "principalId": "00000000-0000-4000-8000-000000000001",
    "createdAt": "2026-12-30T10:00:00.000Z",
    "version": 3
  }
}
```

## Errores

- 400: identificador o cuerpo no válidos, o una incidencia consigo misma.
- 401 y 403: sin autenticar o sin permiso.
- 404: alguna de las dos no existe.
- 409: alguna ha cambiado, o la unión no está permitida: la principal ya es hija, está rechazada, resuelta, cerrada o reabierta; la hija está asignada, ya está agrupada, agrupa a otras, va más avanzada o tiene más prioridad; o sus activos urbanos son distintos.
- 503: `INCIDENT_GROUPING_ENABLED` no es `true` o PostgreSQL no está disponible.

Una categoría distinta no impide la unión.

## Referencias

- [Controlador](../../../../src/incidents/controllers/agrupacion.controller.ts), [pipe](../../../../src/incidents/pipes/agrupacion.pipe.ts) y [servicio](../../../../src/incidents/services/agrupacion.service.ts).
- [Verificación](../../../../scripts/verificar-api-agrupacion.mjs).
- [Especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md).
