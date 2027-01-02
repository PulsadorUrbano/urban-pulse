import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';

import { PRIORITY_LABELS } from '../constants/incident-labels';
import { resolveMapPinClass } from '../constants/incident-styles';
import {
  INITIAL_MAP_CENTER, INITIAL_MAP_ZOOM, MAP_MAX_BOUNDS, MAX_MAP_ZOOM, MIN_MAP_ZOOM,
  hasCustomMapTiles, resolveMapTiles, type MapBaseStyle,
} from '../constants/map';
import type {
  IncidentMapCluster, IncidentMapPoint, IncidentMapViewport, IncidentMapViewState,
} from '../types/incident-map';
import {
  clusterDensePoints, consolidateMapClusters, formatClusterCount, getClusterFocus,
  normalizeMapViewport, resolveClusterTier, type RenderableMapItem,
} from '../utils/incident-map';
import { attachSmoothWheelZoom } from '../utils/smooth-wheel-zoom';

type MapItem = IncidentMapPoint | IncidentMapCluster;

function buildPointPinHtml(point: IncidentMapPoint): string {
  const pinClass = resolveMapPinClass(point.status, point.priority);
  let glyph = '<circle cx="14" cy="13" r="3.6" fill="currentColor" opacity="0.95"/>';
  if (point.status === 'resolved') {
    glyph = '<path d="M10.4 13.4l2.4 2.4 4.8-5.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
  } else if (point.priority === 'high' && point.status !== 'closed' && point.status !== 'rejected') {
    glyph = '<path d="M14 8.6v5.2" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><circle cx="14" cy="17.2" r="1.35" fill="currentColor"/>';
  }
  return (
    `<span class="${pinClass}">` +
      '<svg class="up-pin__svg" viewBox="0 0 28 34" width="28" height="34" aria-hidden="true">' +
        '<path class="up-pin__body" d="M14 1.5C7.65 1.5 2.5 6.65 2.5 13c0 7.75 9.15 16.9 10.92 18.6a.82.82 0 0 0 1.16 0C16.35 29.9 25.5 20.75 25.5 13 25.5 6.65 20.35 1.5 14 1.5Z"/>' +
        `<g class="up-pin__glyph">${glyph}</g>` +
      '</svg>' +
    '</span>'
  );
}

export function useIncidentMapCanvas(
  items: readonly MapItem[],
  onSelect: (id: string) => void,
  onViewportChange?: (viewport: IncidentMapViewport, view: IncidentMapViewState) => void,
  initialView?: IncidentMapViewState,
  selectedId: string | null = null,
  isDarkMode = false,
  highlightedId: string | null = null,
  onHover?: (id: string | null) => void,
  mapStyle: MapBaseStyle = 'clean',
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const overlayRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef(new Map<string, L.Marker>());
  const initialViewRef = useRef(initialView);
  const layerKeyRef = useRef(`${isDarkMode}:${mapStyle}`);
  const initialThemeRef = useRef({ isDarkMode, mapStyle });
  const callbacksRef = useRef({ onSelect, onViewportChange, onHover });
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    callbacksRef.current = { onSelect, onViewportChange, onHover };
  }, [onSelect, onViewportChange, onHover]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const initial = initialViewRef.current;
    const map = L.map(container, {
      zoomControl: false,
      scrollWheelZoom: false,
      fadeAnimation: false,
      bounceAtZoomLimits: false,
      zoomSnap: 0,
      zoomDelta: 1,
      inertiaDeceleration: 3400,
      easeLinearity: 0.2,
      minZoom: MIN_MAP_ZOOM,
      maxZoom: MAX_MAP_ZOOM,
      maxBounds: MAP_MAX_BOUNDS,
      maxBoundsViscosity: 1,
    }).setView(initial ? [...initial.center] : INITIAL_MAP_CENTER, initial?.zoom ?? INITIAL_MAP_ZOOM);
    mapRef.current = map;

    const detachSmoothWheel = attachSmoothWheelZoom(map, container);

    const { isDarkMode: initDark, mapStyle: initStyle } = initialThemeRef.current;
    const config = resolveMapTiles(initDark, initStyle);
    const tiles = L.tileLayer(config.url, {
      attribution: config.attribution,
      minZoom: MIN_MAP_ZOOM,
      maxZoom: MAX_MAP_ZOOM,
      maxNativeZoom: config.maxNativeZoom,
      noWrap: true,
      updateWhenZooming: false,
      keepBuffer: 4,
      zIndex: 1,
    });
    tiles.on('tileerror', () => setTileError(true));
    tiles.on('loading', () => setTileError(false));
    tiles.addTo(map);
    tileRef.current = tiles;

    if (config.overlayUrl) {
      const overlay = L.tileLayer(config.overlayUrl, {
        minZoom: MIN_MAP_ZOOM,
        maxZoom: MAX_MAP_ZOOM,
        maxNativeZoom: config.overlayMaxNativeZoom ?? config.maxNativeZoom,
        noWrap: true,
        updateWhenZooming: false,
        keepBuffer: 4,
        opacity: 0.9,
        zIndex: 2,
      });
      overlay.addTo(map);
      overlayRef.current = overlay;
    }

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
    observer.observe(container);
    return () => {
      detachSmoothWheel();
      observer.disconnect();
      map.off('moveend', emitViewport);
      const currentTiles = tileRef.current;
      map.remove();
      currentTiles?.off();
      mapRef.current = null;
      tileRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  useEffect(() => {
    const nextKey = `${isDarkMode}:${mapStyle}`;
    if (layerKeyRef.current === nextKey) return;
    layerKeyRef.current = nextKey;

    const map = mapRef.current;
    if (!map || hasCustomMapTiles()) return;

    setTileError(false);

    // remove() debe ejecutarse ANTES de off() para que Leaflet dispare su listener interno
    // `once('remove', () => map.off(events, this))` y no queden capas zombis escuchando `zoom`.
    const previousTiles = tileRef.current;
    if (previousTiles) {
      if (typeof previousTiles.remove === 'function') previousTiles.remove();
      previousTiles.off();
    }
    const previousOverlay = overlayRef.current;
    if (previousOverlay) {
      if (typeof previousOverlay.remove === 'function') previousOverlay.remove();
      if (typeof previousOverlay.off === 'function') previousOverlay.off();
    }
    overlayRef.current = null;

    const config = resolveMapTiles(isDarkMode, mapStyle);
    const nextTiles = L.tileLayer(config.url, {
      attribution: config.attribution,
      minZoom: MIN_MAP_ZOOM,
      maxZoom: MAX_MAP_ZOOM,
      maxNativeZoom: config.maxNativeZoom,
      noWrap: true,
      updateWhenZooming: false,
      keepBuffer: 4,
      zIndex: 1,
    });
    nextTiles.on('tileerror', () => setTileError(true));
    nextTiles.on('loading', () => setTileError(false));
    nextTiles.addTo(map);
    tileRef.current = nextTiles;

    if (config.overlayUrl) {
      const nextOverlay = L.tileLayer(config.overlayUrl, {
        minZoom: MIN_MAP_ZOOM,
        maxZoom: MAX_MAP_ZOOM,
        maxNativeZoom: config.overlayMaxNativeZoom ?? config.maxNativeZoom,
        noWrap: true,
        updateWhenZooming: false,
        keepBuffer: 4,
        opacity: 0.9,
        zIndex: 2,
      });
      nextOverlay.addTo(map);
      overlayRef.current = nextOverlay;
    }
  }, [isDarkMode, mapStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const layer = L.layerGroup().addTo(map);
    const domCleanups: (() => void)[] = [];

    let displayItems: readonly RenderableMapItem[] = items;
    if (typeof map.latLngToContainerPoint === 'function') {
      const project = (lat: number, lng: number) => map.latLngToContainerPoint([lat, lng]);
      const mergedClusters = consolidateMapClusters(items, project);
      displayItems = clusterDensePoints(mergedClusters, project, map.getZoom());
    }

    displayItems.forEach((item) => {
      let label: string;
      let tooltip: string;
      let html: string;
      let iconSize: [number, number];
      let iconAnchor: [number, number];

      if (item.type === 'cluster') {
        const tier = resolveClusterTier(item.count);
        const priority = item.priority ? ` · Prioridad máxima: ${PRIORITY_LABELS[item.priority]}` : '';
        label = `Ampliar grupo de ${item.count} ${item.count === 1 ? 'incidencia' : 'incidencias'}`;
        tooltip = `Zona con ${item.count.toLocaleString('es-ES')} ${item.count === 1 ? 'incidencia' : 'incidencias'} · Pulsa para acercar`;
        label += priority;
        tooltip += priority;
        html = `<span class="${tier.className}${item.priority ? ` up-cluster--${item.priority}` : ''}">${formatClusterCount(Number(item.count))}</span>`;
        iconSize = [tier.size, tier.size];
        iconAnchor = [tier.size / 2, tier.size / 2];
      } else if (item.type === 'point-group') {
        const urgentPart = item.urgentCount > 0
          ? ` (${item.urgentCount} ${item.urgentCount === 1 ? 'urgente' : 'urgentes'})`
          : '';
        label = `Ampliar bloque de ${item.count} incidencias`;
        tooltip = `${item.count.toLocaleString('es-ES')} incidencias en esta manzana${urgentPart} · Pulsa para acercar`;
        const size = item.count >= 25 ? 36 : 30;
        html = `<span class="up-point-group up-point-group--${item.dominantTone}">${formatClusterCount(item.count)}</span>`;
        iconSize = [size, size];
        iconAnchor = [size / 2, size / 2];
      } else {
        label = `Seleccionar incidencia: ${item.title}`;
        tooltip = `${item.title} · Pulsa para ver ficha`;
        html = buildPointPinHtml(item);
        iconSize = [28, 34];
        iconAnchor = [14, 33];
      }

      const marker = L.marker([item.latitude, item.longitude], {
        icon: L.divIcon({ className: '', html, iconSize, iconAnchor }),
        alt: label,
        title: tooltip,
        keyboard: true,
      }).addTo(layer);

      const activate = () => {
        if (item.type === 'point') {
          callbacksRef.current.onSelect(item.id);
        } else if (item.type === 'point-group') {
          const [west, south, east, north] = item.bbox;
          const nextZoom = Math.min(MAX_MAP_ZOOM, map.getZoom() + 2);
          if (west === east && south === north) {
            map.setView([item.latitude, item.longitude], nextZoom);
          } else {
            map.fitBounds([[south, west], [north, east]], { padding: [44, 44], maxZoom: nextZoom });
          }
        } else {
          const focus = getClusterFocus(item, map.getZoom());
          if (focus.type === 'point') map.setView(focus.center, focus.zoom);
          else map.fitBounds(focus.bounds, { padding: [32, 32], maxZoom: MAX_MAP_ZOOM });
        }
      };

      const element = marker.getElement();
      element?.setAttribute('aria-label', label);
      element?.setAttribute('title', tooltip);
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        activate();
      };
      element?.addEventListener('keydown', handleKeyDown);
      domCleanups.push(() => element?.removeEventListener('keydown', handleKeyDown));
      marker.on('click', activate);
      if (item.type === 'point') {
        const handleMouseEnter = () => callbacksRef.current.onHover?.(item.id);
        const handleMouseLeave = () => callbacksRef.current.onHover?.(null);
        element?.addEventListener('mouseenter', handleMouseEnter);
        element?.addEventListener('mouseleave', handleMouseLeave);
        domCleanups.push(() => {
          element?.removeEventListener('mouseenter', handleMouseEnter);
          element?.removeEventListener('mouseleave', handleMouseLeave);
        });
        markers.set(item.id, marker);
      }
    });
    return () => {
      domCleanups.forEach((cleanup) => cleanup());
      layer.clearLayers();
      layer.remove();
      markers.clear();
    };
  }, [items]);

  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      const element = marker.getElement();
      element?.setAttribute('data-selected', id === selectedId ? 'true' : 'false');
      element?.setAttribute('data-highlighted', id === highlightedId ? 'true' : 'false');
    });
  }, [items, selectedId, highlightedId]);

  const focusMarker = (id: string) => markersRef.current.get(id)?.getElement()?.focus();
  const retryTiles = () => {
    setTileError(false);
    tileRef.current?.redraw();
    if (
      overlayRef.current &&
      overlayRef.current !== tileRef.current &&
      typeof overlayRef.current.redraw === 'function'
    ) {
      overlayRef.current.redraw();
    }
  };
  const resetView = () => {
    mapRef.current?.setView(INITIAL_MAP_CENTER, INITIAL_MAP_ZOOM);
  };
  return { containerRef, focusMarker, tileError, retryTiles, resetView };
}
