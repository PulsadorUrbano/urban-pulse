import { useEffect, useState } from 'react';

import { fetchIncidentById } from '@/services/incident.service';
import type { AuthToken } from '@/types/token';
import { runWithConcurrency } from '@/utils/run-with-concurrency';

// Máximo de detalles pedidos a la vez para las miniaturas de un grupo.
const THUMBNAIL_DETAIL_CONCURRENCY = 4;

// URL de la primera foto de cada incidencia; `null` = sin foto o no se pudo cargar.
export type IncidentThumbnailUrlById = Readonly<Record<string, string | null>>;

export interface UseIncidentGroupThumbnailsResult {
  thumbnailUrlById: IncidentThumbnailUrlById;
  isLoading: boolean;
}

const NO_THUMBNAILS: IncidentThumbnailUrlById = {};

// Miniaturas cargadas junto a la clave (cuenta + token + grupo) a la que pertenecen.
interface LoadedThumbnails {
  dataKey: string | null;
  thumbnailUrlById: IncidentThumbnailUrlById;
}

const EMPTY_LOADED_THUMBNAILS: LoadedThumbnails = {
  dataKey: null,
  thumbnailUrlById: NO_THUMBNAILS,
};

// Carga la primera foto de cada incidencia de un grupo del mapa (incidencias
// superpuestas). Pide el detalle de cada una con concurrencia limitada. Si un
// detalle falla, esa incidencia se queda sin miniatura y el resto se muestra:
// una miniatura no es motivo para un error de todo el grupo. Sin grupo, sin
// ciudadano o sin token no hace peticiones.
export function useIncidentGroupThumbnails(
  incidentIds: readonly string[] | null,
  civicId: string | null,
  token: AuthToken | null,
): UseIncidentGroupThumbnailsResult {
  const [loadedThumbnails, setLoadedThumbnails] =
    useState<LoadedThumbnails>(EMPTY_LOADED_THUMBNAILS);

  // Se dependen los campos primitivos del token, no el objeto.
  const accessToken = token?.accessToken ?? null;
  const tokenSource = token?.source ?? null;
  // Los ids se unen en una cadena para que el efecto no se relance si cambia
  // la identidad del array pero no su contenido.
  const joinedIncidentIds =
    incidentIds === null || incidentIds.length === 0 ? null : incidentIds.join(',');
  const dataKey =
    joinedIncidentIds === null || civicId === null || accessToken === null || tokenSource === null
      ? null
      : `${civicId}:${tokenSource}:${accessToken}:${joinedIncidentIds}`;

  // Las miniaturas de otro grupo o de otra cuenta nunca se muestran.
  const isCurrentData = dataKey !== null && loadedThumbnails.dataKey === dataKey;
  const isLoading = dataKey !== null && !isCurrentData;

  useEffect(() => {
    if (joinedIncidentIds === null) return;
    if (civicId === null || accessToken === null || tokenSource === null) return;

    // Bandera propia de esta ejecución: el cleanup la apaga y una respuesta
    // tardía (otro grupo u otra cuenta) no pisa a la actual.
    let isActive = true;
    const currentDataKey = `${civicId}:${tokenSource}:${accessToken}:${joinedIncidentIds}`;
    const groupIncidentIds = joinedIncidentIds.split(',');

    runWithConcurrency(groupIncidentIds, THUMBNAIL_DETAIL_CONCURRENCY, async (incidentId) => {
      try {
        const { incident } = await fetchIncidentById(incidentId, {
          accessToken,
          source: tokenSource,
        });
        return incident.images?.[0]?.url ?? null;
      } catch {
        return null;
      }
    }).then((thumbnailUrls) => {
      if (!isActive) return;
      const thumbnailUrlById: Record<string, string | null> = {};
      groupIncidentIds.forEach((incidentId, index) => {
        thumbnailUrlById[incidentId] = thumbnailUrls[index] ?? null;
      });
      setLoadedThumbnails({ dataKey: currentDataKey, thumbnailUrlById });
    });

    return () => {
      isActive = false;
    };
  }, [joinedIncidentIds, civicId, accessToken, tokenSource]);

  return {
    thumbnailUrlById: isCurrentData ? loadedThumbnails.thumbnailUrlById : NO_THUMBNAILS,
    isLoading,
  };
}
