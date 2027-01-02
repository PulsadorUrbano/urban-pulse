# POST /incidents/:id/children/:childId/split - Separar una hija

- Fecha de revisión: 2027-01-02.
- Estado: implementado en la rama de #337, pendiente de integrar. Verificado por HTTP con JWT y PostgreSQL reales.
- Acceso: `Authorization: Bearer <JWT>` y rol `admin` o `administrative`, también con DEV_MODE.
- Finalidad: deshacer la unión de `:childId` con la principal `:id`.

## Entrada

Son obligatorios `expectedChildVersion` (la `version` de la hija) y `reason` (de 1 a 1000 caracteres). No se admiten otros campos.

## Efecto

La hija conserva el estado, la prioridad y la asignación que tenga, y vuelve a gestionarse por separado. La separación queda en `grouping_changes` y no genera avisos. Una petición anterior a otra unión o separación de la hija responde 409.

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
    "principalId": null,
    "createdAt": "2026-12-30T10:00:00.000Z",
    "version": 3
  }
}
```

## Errores

- 400: identificadores o cuerpo no válidos.
- 401 y 403: sin autenticar o sin permiso.
- 404: alguna de las dos no existe.
- 409: la hija ya no pertenece a esa principal o ha cambiado.
- 503: `INCIDENT_GROUPING_ENABLED` no es `true` o PostgreSQL no está disponible.

## Referencias

- [Controlador](../../../../src/incidents/controllers/agrupacion.controller.ts), [pipe](../../../../src/incidents/pipes/agrupacion.pipe.ts) y [servicio](../../../../src/incidents/services/agrupacion.service.ts).
- [Verificación](../../../../scripts/verificar-api-agrupacion.mjs).
- [Especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md).
