import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';

import { INITIAL_MAP_CENTER, INITIAL_MAP_ZOOM, MAX_MAP_ZOOM, resolveMapTiles } from '../constants/map';
import type {
  IncidentMapCluster, IncidentMapPoint, IncidentMapViewport, IncidentMapViewState,
} from '../types/incident-map';
import { getClusterFocus, normalizeMapViewport } from '../utils/incident-map';

type MapItem = IncidentMapPoint | IncidentMapCluster;

export function useIncidentMapCanvas(
  items: readonly MapItem[],
  onSelect: (id: string) => void,
  onViewportChange?: (viewport: IncidentMapViewport, view: IncidentMapViewState) => void,
  initialView?: IncidentMapViewState,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef(new Map<string, L.Marker>());
  const initialViewRef = useRef(initialView);
  const callbacksRef = useRef({ onSelect, onViewportChange });
  const [tileError, setTileError] = useState(false);

  useEffect(() => { callbacksRef.current = { onSelect, onViewportChange }; }, [onSelect, onViewportChange]);

  useEffect(() => {
    if (!containerRef.current) return;
    const initial = initialViewRef.current;
    const map = L.map(containerRef.current, {
      zoomControl: false, maxZoom: MAX_MAP_ZOOM,
      maxBounds: [[-85.05112878, -180], [85.05112878, 180]], maxBoundsViscosity: 1,
    }).setView(initial ? [...initial.center] : INITIAL_MAP_CENTER, initial?.zoom ?? INITIAL_MAP_ZOOM);
    mapRef.current = map;
    const config = resolveMapTiles();
    const tiles = L.tileLayer(config.url, {
      attribution: config.attribution, maxZoom: MAX_MAP_ZOOM, noWrap: true,
    });
    tiles.on('tileerror', () => setTileError(true));
    tiles.on('loading', () => setTileError(false));
    tiles.addTo(map);
    tileRef.current = tiles;
    L.control.zoom({ zoomInTitle: 'Acercar mapa', zoomOutTitle: 'Alejar mapa' }).addTo(map);

    const emitViewport = () => {
      const bounds = map.getBounds();
      const viewport = normalizeMapViewport([
        bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth(),
      ], map.getZoom());
      const center = map.getCenter();
      if (viewport) callbacksRef.current.onViewportChange?.(viewport, {
        center: [center.lat, center.lng], zoom: viewport.zoom,
      });
    };
    map.on('moveend', emitViewport);
    map.whenReady(emitViewport);
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
      emitViewport();
    });
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      map.off('moveend', emitViewport);
      tiles.off();
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const layer = L.layerGroup().addTo(map);
    const keyboardCleanups: (() => void)[] = [];
    items.forEach((item) => {
      const isCluster = item.type === 'cluster';
      const label = isCluster
        ? `Ampliar grupo de ${item.count} ${item.count === 1 ? 'incidencia' : 'incidencias'}`
        : `Seleccionar incidencia: ${item.title}`;
      const html = isCluster
        ? `<span class="flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-zinc-900 text-xs font-bold text-white shadow-md dark:border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900">${Number(item.count)}</span>`
        : '<span class="block h-7 w-7 rounded-full border-4 border-white bg-zinc-900 shadow-md dark:border-zinc-900 dark:bg-zinc-100"></span>';
      const size = isCluster ? 40 : 28;
      const marker = L.marker([item.latitude, item.longitude], {
        icon: L.divIcon({ className: '', html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }),
        alt: label, keyboard: true,
      }).addTo(layer);
      const activate = () => {
        if (item.type === 'point') callbacksRef.current.onSelect(item.id);
        else {
          const focus = getClusterFocus(item, map.getZoom());
          if (focus.type === 'point') map.setView(focus.center, focus.zoom);
          else map.fitBounds(focus.bounds, { padding: [32, 32], maxZoom: MAX_MAP_ZOOM });
        }
      };
      const element = marker.getElement();
      element?.setAttribute('aria-label', label);
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        activate();
      };
      element?.addEventListener('keydown', handleKeyDown);
      keyboardCleanups.push(() => element?.removeEventListener('keydown', handleKeyDown));
      marker.on('click', activate);
      if (item.type === 'point') markers.set(item.id, marker);
    });
    return () => {
      keyboardCleanups.forEach((cleanup) => cleanup());
      layer.clearLayers();
      layer.remove();
      markers.clear();
    };
  }, [items]);

  const focusMarker = (id: string) => markersRef.current.get(id)?.getElement()?.focus();
  const retryTiles = () => {
    setTileError(false);
    tileRef.current?.redraw();
  };
  return { containerRef, focusMarker, tileError, retryTiles };
}
