# GET /incidents/duplicate-candidates - Posibles incidencias duplicadas

- Fecha de revisión: 2027-01-02.
- Estado: implementado en la rama de #337, pendiente de integrar. Consulta verificada con PostgreSQL real; permisos y filtro por incidencia recorridos por HTTP con JWT.
- Acceso: `Authorization: Bearer <JWT>` y rol `admin` o `administrative`.
- Finalidad: proponer al personal parejas de incidencias que podrían ser el mismo problema. Solo lectura: no une nada.

## Parámetros

| Parámetro | Obligatorio | Contrato |
| --- | --- | --- |
| `limit` | No | Entero de 1 a 100; 20 por defecto. |
| `incidentId` | No | UUID. Solo devuelve parejas en las que participa esa incidencia. |
| `cursor` | No | Valor de `nextCursor` de la página anterior, con el mismo `incidentId`. |

Los parámetros desconocidos se rechazan.

## Respuesta

```json
{
  "items": [
    {
      "principal": {
        "id": "00000000-0000-4000-8000-000000000001",
        "title": "Farola apagada",
        "status": "validated",
        "priority": "medium",
        "categoryId": null,
        "latitude": 36.7213,
        "longitude": -4.4214,
        "createdAt": "2026-12-30T10:00:00.000Z"
      },
      "child": {
        "id": "00000000-0000-4000-8000-000000000002",
        "title": "Farola sin luz",
        "status": "reported",
        "priority": "low",
        "categoryId": null,
        "latitude": 36.7214,
        "longitude": -4.4214,
        "createdAt": "2026-12-30T15:00:00.000Z"
      },
      "score": 0.78,
      "reasons": {
        "sameUrbanAsset": null,
        "sameCategory": null,
        "distanceMeters": 11,
        "hoursApart": 5,
        "textSimilarity": 0.67
      }
    }
  ],
  "limit": 20,
  "nextCursor": null
}
```

- `principal` y `child` indican el sentido propuesto. Si cualquiera de las dos podría ser la principal, se propone la más antigua.
- `sameUrbanAsset` y `sameCategory` son `null` cuando falta el dato en alguna de las dos.
- `score` va de 0 a 1 y solo sirve para ordenar: no es una probabilidad. Combina lugar (35 %), texto (35 %), categoría (20 %) y tiempo (10 %). Sin categoría, su peso se reparte entre las demás señales.
- Orden por puntuación descendente y después por identificadores. Si los datos cambian entre páginas puede faltar o repetirse alguna pareja.
- No incluye autores, contactos, descripciones ni fotos.

Solo aparecen parejas que cumplen las reglas de unión de la [especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md). Con el mismo activo urbano no se limita la distancia ni el tiempo; en los demás casos se aplican los límites siguientes.

## Configuración

| Variable | Por defecto | Uso |
| --- | --- | --- |
| `DUPLICATES_MAX_DISTANCE_M` | 100 | Distancia máxima en metros, hasta 1000. |
| `DUPLICATES_MAX_DAYS` | 7 | Días máximos entre ambas, hasta 365. |
| `DUPLICATES_MIN_SCORE` | 0.5 | Puntuación mínima, hasta 1. |

Un valor no válido impide arrancar.

## Errores

- 400: parámetros no válidos.
- 401: JWT ausente o no válido, o usuario inactivo.
- 403: rol sin permiso.
- 503: la consulta no está disponible. No afecta al alta de incidencias, que no utiliza este servicio.

## Referencias

- [Controlador](../../../../src/incidents/controllers/candidatos-duplicados.controller.ts), [pipe](../../../../src/incidents/pipes/candidatos-duplicados.pipe.ts) y [servicio](../../../../src/incidents/services/candidatos-duplicados.service.ts).
- [Conjunto anotado](../../../../test/incidents/candidatos/conjunto-anotado.json) y [verificación](../../../../scripts/verificar-candidatos.mjs).
- [Plan y mediciones](../../../../../docs/spec/features/27-01-01-unificacion-reportes/plan.md).
