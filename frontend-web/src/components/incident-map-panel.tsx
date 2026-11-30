import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';

import { INITIAL_MAP_CENTER, INITIAL_MAP_ZOOM, resolveMapTiles } from '../constants/map';
import { IncidentMapCard, type IncidentMapCardData } from './incident-map-card';

// Modelo visual: no representa el contrato HTTP pendiente de backend.
export interface IncidentMapItem extends IncidentMapCardData {
  latitude: number;
  longitude: number;
}

interface IncidentMapPanelProps {
  incidents: readonly IncidentMapItem[];
  onOpenIncident: (id: string) => void;
}

export function IncidentMapPanel({ incidents, onOpenIncident }: IncidentMapPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef(new Map<string, L.Marker>());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIncident = incidents.find(({ id }) => id === selectedId);

  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    const map = L.map(container, { zoomControl: false }).setView(INITIAL_MAP_CENTER, INITIAL_MAP_ZOOM);
    const tiles = resolveMapTiles();
    mapRef.current = map;
    L.tileLayer(tiles.url, { attribution: tiles.attribution, maxZoom: 19 }).addTo(map);
    L.control.zoom({
      zoomInTitle: 'Acercar mapa',
      zoomOutTitle: 'Alejar mapa',
    }).addTo(map);
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(container);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const layer = L.layerGroup().addTo(map);
    const keyboardCleanups: (() => void)[] = [];

    incidents.forEach((incident) => {
      const { latitude, longitude } = incident;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
        || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;

      const marker = L.marker([latitude, longitude], {
        // El HTML es constante: los textos de incidencias solo los renderiza React.
        icon: L.divIcon({
          className: '',
          html: '<span class="block h-7 w-7 rounded-full border-4 border-white bg-zinc-900 shadow-md dark:border-zinc-900 dark:bg-zinc-100"></span>',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
        alt: `Seleccionar incidencia: ${incident.title}`,
        keyboard: true,
      }).addTo(layer);
      const element = marker.getElement();
      element?.setAttribute('aria-label', `Seleccionar incidencia: ${incident.title}`);
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        setSelectedId(incident.id);
      };
      element?.addEventListener('keydown', handleKeyDown);
      keyboardCleanups.push(() => element?.removeEventListener('keydown', handleKeyDown));
      marker.on('click', () => setSelectedId(incident.id));
      markers.set(incident.id, marker);
    });

    return () => {
      keyboardCleanups.forEach((cleanup) => cleanup());
      layer.clearLayers();
      layer.remove();
      markers.clear();
    };
  }, [incidents]);

  const handleClose = () => {
    if (selectedId) markersRef.current.get(selectedId)?.getElement()?.focus();
    setSelectedId(null);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Selecciona un marcador para consultar su ficha. Puedes mover el mapa con las flechas y usar + o − para el zoom.
      </p>
      <div
        ref={containerRef}
        role="region"
        aria-label="Mapa de incidencias"
        className="relative isolate z-0 h-80 w-full rounded-xl border border-zinc-200 bg-zinc-100 focus-visible:outline focus-visible:outline-2 dark:border-zinc-800 dark:bg-zinc-900 sm:h-[28rem]"
      />
      {selectedIncident && (
        <IncidentMapCard incident={selectedIncident} onClose={handleClose} onOpenIncident={onOpenIncident} />
      )}
    </div>
  );
}
