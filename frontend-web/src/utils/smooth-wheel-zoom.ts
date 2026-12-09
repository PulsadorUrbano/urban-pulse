import type * as L from 'leaflet';

interface SmoothZoomMap extends L.Map {
  _stop: () => void;
  _moveStart: (zoomChanged: boolean, noMoveStart?: boolean) => void;
  _move: (
    center: L.LatLng,
    zoom: number,
    data?: { pinch?: boolean; round?: boolean },
  ) => void;
  _moveEnd: (zoomChanged: boolean) => void;
  _limitCenter?: (center: L.LatLng, zoom: number, bounds?: L.LatLngBoundsExpression) => L.LatLng;
}

const ZOOM_DAMPING = 18;
const ZOOM_SETTLE_EPSILON = 0.004;
const WHEEL_PIXELS_PER_ZOOM = 180;
const MAX_WHEEL_STEP = 1.6;
const MID_GLIDE_TILE_SYNC_MS = 110;

function hasFunctionProp(target: object, key: string): boolean {
  return key in target && typeof Reflect.get(target, key) === 'function';
}

function isSmoothZoomMap(map: L.Map): map is SmoothZoomMap {
  return (
    hasFunctionProp(map, '_stop') &&
    hasFunctionProp(map, '_moveStart') &&
    hasFunctionProp(map, '_move') &&
    hasFunctionProp(map, '_moveEnd') &&
    typeof map.getMinZoom === 'function' &&
    typeof map.getMaxZoom === 'function' &&
    typeof map.mouseEventToContainerPoint === 'function' &&
    typeof map.containerPointToLatLng === 'function' &&
    typeof map.project === 'function' &&
    typeof map.unproject === 'function' &&
    typeof map.getSize === 'function'
  );
}

function normalizeWheelZoomStep(event: WheelEvent): number {
  let delta = event.deltaY;
  if (event.deltaMode === 1) delta *= 32;
  else if (event.deltaMode === 2) delta *= 400;
  if (event.ctrlKey) delta *= 2.8;
  return Math.max(-MAX_WHEEL_STEP, Math.min(MAX_WHEEL_STEP, -delta / WHEEL_PIXELS_PER_ZOOM));
}

// Reemplaza el zoom discreto de Leaflet (que descarta eventos durante 250 ms) por una
// interpolación continua a 60 fps anclada al cursor, sincronizando teselas y marcadores.
export function attachSmoothWheelZoom(map: L.Map, container: HTMLElement): () => void {
  // Si faltan los métodos internos de Leaflet, reactiva el zoom de rueda nativo como respaldo.
  if (!isSmoothZoomMap(map)) {
    const hasNativeFallback = typeof map.scrollWheelZoom?.enable === 'function';
    if (hasNativeFallback) map.scrollWheelZoom.enable();
    return () => {
      if (hasNativeFallback && typeof map.scrollWheelZoom?.disable === 'function') {
        map.scrollWheelZoom.disable();
      }
    };
  }

  if (typeof map.scrollWheelZoom?.disable === 'function') {
    map.scrollWheelZoom.disable();
  }

  let rafId: number | null = null;
  let moving = false;
  let selfMove = false;
  let targetZoom = 0;
  let lastFrameTime = 0;
  let lastTileSyncZoom = 0;
  let lastTileSyncTime = 0;
  let mousePoint: L.Point | null = null;
  let anchorLatLng: L.LatLng | null = null;

  const cancelGlide = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    moving = false;
    mousePoint = null;
    anchorLatLng = null;
  };

  const handleExternalStart = () => {
    if (!selfMove && moving) cancelGlide();
  };

  const computeAnchoredCenter = (zoom: number): L.LatLng => {
    if (!mousePoint || !anchorLatLng) return map.getCenter();
    const half = map.getSize().divideBy(2);
    const offset = mousePoint.subtract(half);
    const rawCenter = map.unproject(map.project(anchorLatLng, zoom).subtract(offset), zoom);
    return typeof map._limitCenter === 'function'
      ? map._limitCenter(rawCenter, zoom, map.options.maxBounds)
      : rawCenter;
  };

  const stepFrame = (now: number) => {
    rafId = null;
    if (!moving || !mousePoint || !anchorLatLng) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const currentZoom = map.getZoom();
    const remaining = targetZoom - currentZoom;
    const settling = Math.abs(remaining) < ZOOM_SETTLE_EPSILON;
    const factor = 1 - Math.exp(-ZOOM_DAMPING * dt);
    const nextZoom = settling ? targetZoom : currentZoom + remaining * factor;
    const nextCenter = computeAnchoredCenter(nextZoom);

    if (settling) {
      map._move(nextCenter, nextZoom);
      if (nextZoom === currentZoom) map.fire('zoom');
      moving = false;
      mousePoint = null;
      anchorLatLng = null;
      map._moveEnd(true);
      return;
    }

    const crossedTileLevel =
      Math.abs(Math.round(nextZoom) - Math.round(lastTileSyncZoom)) >= 1 &&
      now - lastTileSyncTime >= MID_GLIDE_TILE_SYNC_MS;

    if (crossedTileLevel) {
      lastTileSyncZoom = nextZoom;
      lastTileSyncTime = now;
      map._move(nextCenter, nextZoom);
    } else {
      map._move(nextCenter, nextZoom, { pinch: true, round: false });
    }

    rafId = requestAnimationFrame(stepFrame);
  };

  const handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    event.stopPropagation();

    const step = normalizeWheelZoomStep(event);
    if (step === 0) return;

    const minZoom = map.getMinZoom();
    const maxZoom = map.getMaxZoom();
    const currentZoom = map.getZoom();
    const baseTarget = rafId !== null ? targetZoom : currentZoom;
    const nextTarget = Math.max(minZoom, Math.min(maxZoom, baseTarget + step));

    if (rafId === null && Math.abs(nextTarget - currentZoom) < 0.001) return;

    mousePoint = map.mouseEventToContainerPoint(event);
    anchorLatLng = map.containerPointToLatLng(mousePoint);
    targetZoom = nextTarget;

    if (!moving) {
      selfMove = true;
      map._stop();
      map._moveStart(true, false);
      selfMove = false;
      moving = true;
      lastTileSyncZoom = currentZoom;
      lastTileSyncTime = performance.now();
    }

    if (rafId === null) {
      lastFrameTime = performance.now();
      rafId = requestAnimationFrame(stepFrame);
    }
  };

  container.addEventListener('wheel', handleWheel, { passive: false });
  map.on('dragstart', handleExternalStart);
  map.on('zoomstart', handleExternalStart);

  return () => {
    cancelGlide();
    container.removeEventListener('wheel', handleWheel);
    map.off('dragstart', handleExternalStart);
    map.off('zoomstart', handleExternalStart);
  };
}
