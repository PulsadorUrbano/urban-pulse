import { useCallback, useEffect, useState } from "react";

import { BACKEND_FALLBACK_NOTICE } from "@/constants/messages";
import {
  QUERY_MISSING_TOKEN_MESSAGE,
  fetchIncidentById,
} from "@/services/incident.service";
import type { CreatedIncidentImage } from "@/types/incident";
import type { MapIncidentDetailState } from "@/types/incident-map";
import type { AuthToken } from "@/types/token";

const NO_IMAGES: CreatedIncidentImage[] = [];

// Datos cargados junto a la clave (cuenta + token + selección) a la que pertenecen.
interface LoadedDetailData {
  dataKey: string | null;
  images: CreatedIncidentImage[];
  backendFallbackNotice: string | null;
}

const EMPTY_LOADED_DATA: LoadedDetailData = {
  dataKey: null,
  images: NO_IMAGES,
  backendFallbackNotice: null,
};

// Carga el detalle (fotos) de la incidencia seleccionada en el mapa. Sin
// selección o sin ciudadano no hay petición. Con selección y ciudadano pero sin
// token tampoco se llama al servicio y se expone el mensaje de sesión.
export function useIncidentMapDetail(
  selectedIncidentId: string | null,
  civicId: string | null,
  token: AuthToken | null,
): MapIncidentDetailState {
  const [loadedData, setLoadedData] =
    useState<LoadedDetailData>(EMPTY_LOADED_DATA);
  const [errorState, setErrorState] = useState<{
    requestKey: string;
    message: string;
  } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  // Clave de la última petición que terminó (con éxito o error).
  const [settledRequestKey, setSettledRequestKey] = useState<string | null>(
    null,
  );

  // Se dependen los campos primitivos del token, no el objeto.
  const accessToken = token?.accessToken ?? null;
  const tokenSource = token?.source ?? null;
  const hasSelection = selectedIncidentId !== null && civicId !== null;
  const hasMissingToken = hasSelection && token === null;

  // Clave de los datos: cuenta + token + selección. Los datos de otra selección
  // o de otra cuenta nunca se muestran.
  const dataKey = hasSelection
    ? `${civicId}:${tokenSource}:${accessToken}:${selectedIncidentId}`
    : null;
  const currentData =
    loadedData.dataKey === dataKey ? loadedData : EMPTY_LOADED_DATA;

  // Identifica la petición actual (incluye la recarga). `isLoading` se deriva de
  // ella sin hacer setState síncrono en el efecto.
  const requestKey =
    !hasSelection || token === null ? null : `${dataKey}:${reloadToken}`;
  const isLoading = requestKey !== null && settledRequestKey !== requestKey;
  const currentErrorMessage =
    errorState !== null && errorState.requestKey === requestKey
      ? errorState.message
      : null;

  useEffect(() => {
    if (selectedIncidentId === null || civicId === null) return;
    // Sin token no se llama al servicio; el error se deriva en el retorno.
    if (accessToken === null || tokenSource === null) return;

    // Bandera propia de esta ejecución: el cleanup la apaga y una respuesta
    // tardía no pisa a la nueva.
    let isActive = true;
    const currentDataKey = `${civicId}:${tokenSource}:${accessToken}:${selectedIncidentId}`;
    const currentRequestKey = `${currentDataKey}:${reloadToken}`;

    fetchIncidentById(selectedIncidentId, { accessToken, source: tokenSource })
      .then((result) => {
        if (!isActive) return;
        setLoadedData({
          dataKey: currentDataKey,
          images: result.incident.images ?? NO_IMAGES,
          backendFallbackNotice:
            result.source === "mock" ? BACKEND_FALLBACK_NOTICE : null,
        });
        setErrorState(null);
      })
      .catch((error: unknown) => {
        if (!isActive) return;
        // Se descartan datos que no sean de esta misma clave.
        setLoadedData((previousData) =>
          previousData.dataKey === currentDataKey
            ? previousData
            : EMPTY_LOADED_DATA,
        );
        setErrorState({
          requestKey: currentRequestKey,
          message:
            error instanceof Error
              ? error.message
              : "No se pudieron cargar las fotos de la incidencia. Inténtalo de nuevo.",
        });
      })
      .finally(() => {
        if (isActive) {
          setSettledRequestKey(currentRequestKey);
        }
      });

    return () => {
      isActive = false;
    };
  }, [selectedIncidentId, civicId, accessToken, tokenSource, reloadToken]);

  // Se invoca desde eventos de la UI: incrementa el contador y relanza la petición.
  const retry = useCallback(() => {
    setReloadToken((value) => value + 1);
  }, []);

  return {
    isLoading,
    errorMessage: hasMissingToken
      ? QUERY_MISSING_TOKEN_MESSAGE
      : currentErrorMessage,
    images: hasSelection && !hasMissingToken ? currentData.images : NO_IMAGES,
    backendFallbackNotice: hasMissingToken
      ? null
      : currentData.backendFallbackNotice,
    retry,
  };
}
