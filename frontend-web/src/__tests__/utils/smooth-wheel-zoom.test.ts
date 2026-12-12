import type * as L from 'leaflet';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { attachSmoothWheelZoom } from '../../utils/smooth-wheel-zoom';

class FakePoint {
  readonly x: number;
  readonly y: number;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  divideBy(n: number): FakePoint {
    return new FakePoint(this.x / n, this.y / n);
  }

  subtract(other: FakePoint): FakePoint {
    return new FakePoint(this.x - other.x, this.y - other.y);
  }
}

interface FakeLatLng {
  lat: number;
  lng: number;
}

interface MockMapOptions {
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  center?: FakeLatLng;
  size?: [number, number];
  withLimitCenter?: boolean;
  fireZoomStartOnMoveStart?: boolean;
  omitMethod?: '_stop' | '_moveStart' | '_move' | '_moveEnd';
  withNativeHandler?: boolean;
}

let nowMs = 0;
let nextRafId = 1;
let rafQueue = new Map<number, FrameRequestCallback>();
let cancelAnimationFrameSpy: ReturnType<typeof vi.fn>;
let requestAnimationFrameSpy: ReturnType<typeof vi.fn>;

function createFakeContainer() {
  const listeners = new Map<string, Set<EventListener>>();
  const addEventListener = vi.fn((type: string, listener: EventListener) => {
    const bucket = listeners.get(type) ?? new Set<EventListener>();
    bucket.add(listener);
    listeners.set(type, bucket);
  });
  const removeEventListener = vi.fn((type: string, listener: EventListener) => {
    listeners.get(type)?.delete(listener);
  });
  const dispatchWheel = (options: {
    deltaY: number;
    deltaMode?: number;
    ctrlKey?: boolean;
    clientX?: number;
    clientY?: number;
  }) => {
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const event = {
      deltaY: options.deltaY,
      deltaMode: options.deltaMode ?? 0,
      ctrlKey: options.ctrlKey ?? false,
      clientX: options.clientX ?? 400,
      clientY: options.clientY ?? 300,
      preventDefault,
      stopPropagation,
    } as unknown as WheelEvent;
    listeners.get('wheel')?.forEach((listener) => listener(event));
    return { event, preventDefault, stopPropagation };
  };

  return {
    element: { addEventListener, removeEventListener } as unknown as HTMLElement,
    addEventListener,
    removeEventListener,
    dispatchWheel,
    wheelListenerCount: () => listeners.get('wheel')?.size ?? 0,
  };
}

function createFakeMap(options: MockMapOptions = {}) {
  let zoom = options.zoom ?? 13;
  let center: FakeLatLng = options.center ?? { lat: 36.72, lng: -4.42 };
  const minZoom = options.minZoom ?? 10;
  const maxZoom = options.maxZoom ?? 19;
  const [width, height] = options.size ?? [800, 600];
  const eventListeners = new Map<string, Set<() => void>>();

  const scaleOf = (z: number) => 256 * Math.pow(2, z);
  const project = (latlng: FakeLatLng, z: number) =>
    new FakePoint(latlng.lng * scaleOf(z), -latlng.lat * scaleOf(z));
  const unproject = (point: FakePoint, z: number): FakeLatLng => ({
    lng: point.x / scaleOf(z),
    lat: -point.y / scaleOf(z),
  });

  const emit = (type: string) => {
    eventListeners.get(type)?.forEach((listener) => listener());
  };

  const scrollWheelZoom = options.withNativeHandler === false
    ? undefined
    : { enable: vi.fn(), disable: vi.fn() };

  const _limitCenter = options.withLimitCenter
    ? vi.fn((raw: FakeLatLng) => ({
      lat: Math.max(36, Math.min(37.5, raw.lat)),
      lng: Math.max(-5.5, Math.min(-3.5, raw.lng)),
    }))
    : undefined;

  const mapRecord: Record<string, unknown> = {
    options: { maxBounds: [[35.95, -5.95], [37.65, -2.95]] },
    scrollWheelZoom,
    getMinZoom: () => minZoom,
    getMaxZoom: () => maxZoom,
    getZoom: () => zoom,
    getCenter: () => center,
    getSize: () => new FakePoint(width, height),
    mouseEventToContainerPoint: (event: WheelEvent) => new FakePoint(event.clientX, event.clientY),
    containerPointToLatLng: (point: FakePoint) => {
      const half = new FakePoint(width / 2, height / 2);
      const centerPx = project(center, zoom);
      const worldPx = new FakePoint(centerPx.x + (point.x - half.x), centerPx.y + (point.y - half.y));
      return unproject(worldPx, zoom);
    },
    project,
    unproject,
    fire: vi.fn((type: string) => emit(type)),
    on: vi.fn((type: string, listener: () => void) => {
      const bucket = eventListeners.get(type) ?? new Set<() => void>();
      bucket.add(listener);
      eventListeners.set(type, bucket);
    }),
    off: vi.fn((type: string, listener: () => void) => {
      eventListeners.get(type)?.delete(listener);
    }),
    _stop: vi.fn(),
    _moveStart: vi.fn(() => {
      if (options.fireZoomStartOnMoveStart) emit('zoomstart');
    }),
    _move: vi.fn((nextCenter: FakeLatLng, nextZoom: number) => {
      center = nextCenter;
      zoom = nextZoom;
    }),
    _moveEnd: vi.fn(),
  };

  if (_limitCenter) mapRecord._limitCenter = _limitCenter;
  if (options.omitMethod) delete mapRecord[options.omitMethod];

  return {
    map: mapRecord as unknown as L.Map,
    raw: mapRecord,
    scrollWheelZoom,
    _limitCenter,
    emit,
    getState: () => ({ zoom, center }),
    listenerCount: (type: string) => eventListeners.get(type)?.size ?? 0,
  };
}

function advanceFrames(count: number, stepMs = 16) {
  for (let i = 0; i < count; i += 1) {
    nowMs += stepMs;
    const pending = [...rafQueue.entries()];
    rafQueue.clear();
    pending.forEach(([, callback]) => callback(nowMs));
  }
}

beforeEach(() => {
  nowMs = 1000;
  nextRafId = 1;
  rafQueue = new Map<number, FrameRequestCallback>();
  requestAnimationFrameSpy = vi.fn((callback: FrameRequestCallback) => {
    const id = nextRafId++;
    rafQueue.set(id, callback);
    return id;
  });
  cancelAnimationFrameSpy = vi.fn((id: number) => {
    rafQueue.delete(id);
  });

  vi.stubGlobal('performance', { now: () => nowMs });
  vi.stubGlobal('requestAnimationFrame', requestAnimationFrameSpy);
  vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrameSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('respeta los límites mínimo y máximo de zoom e ignora eventos cuando ya está en el extremo', () => {
  const container = createFakeContainer();
  const fake = createFakeMap({ zoom: 18.5, minZoom: 10, maxZoom: 19 });
  const detach = attachSmoothWheelZoom(fake.map, container.element);

  // Acercar más allá de maxZoom (19) se acota exactamente a 19.
  container.dispatchWheel({ deltaY: -360 });
  advanceFrames(60);
  expect(fake.getState().zoom).toBe(19);
  expect(fake.raw._moveEnd).toHaveBeenCalledTimes(1);

  // Otro giro hacia arriba en el máximo no inicia movimiento ni programa RAF.
  const callsBefore = requestAnimationFrameSpy.mock.calls.length;
  container.dispatchWheel({ deltaY: -180 });
  expect(requestAnimationFrameSpy.mock.calls.length).toBe(callsBefore);

  // Alejar en exceso desde 19 hasta minZoom (10) en varios pasos se acota a 10.
  for (let i = 0; i < 8; i += 1) {
    container.dispatchWheel({ deltaY: 360 });
  }
  advanceFrames(80);
  expect(fake.getState().zoom).toBe(10);

  // Otro giro hacia abajo en el mínimo no programa nuevos frames.
  const callsAtMin = requestAnimationFrameSpy.mock.calls.length;
  container.dispatchWheel({ deltaY: 180 });
  expect(requestAnimationFrameSpy.mock.calls.length).toBe(callsAtMin);

  detach();
});

it('normaliza deltaMode, ctrlKey, tope por evento y acumula giros consecutivos sin reiniciar _moveStart', () => {
  const container = createFakeContainer();
  const fake = createFakeMap({ zoom: 13, minZoom: 10, maxZoom: 19 });
  const detach = attachSmoothWheelZoom(fake.map, container.element);

  // deltaY = 0 se ignora por completo.
  container.dispatchWheel({ deltaY: 0 });
  expect(fake.raw._moveStart).not.toHaveBeenCalled();

  // deltaMode = 1 (líneas): -3 * 32 = -96 px -> +96/180 = +0.5333 zoom.
  container.dispatchWheel({ deltaY: -3, deltaMode: 1 });
  expect(fake.raw._moveStart).toHaveBeenCalledTimes(1);

  // Segundo evento inmediato antes de asentar con ctrlKey: -20 * 2.8 = -56 px -> +56/180 = +0.3111 zoom.
  container.dispatchWheel({ deltaY: -20, deltaMode: 0, ctrlKey: true });
  expect(fake.raw._moveStart).toHaveBeenCalledTimes(1);

  advanceFrames(60);
  expect(fake.getState().zoom).toBeCloseTo(13 + 96 / 180 + 56 / 180, 4);
  expect(fake.raw._moveEnd).toHaveBeenCalledTimes(1);

  // deltaMode = 2 (páginas) muy grande queda acotado a MAX_WHEEL_STEP = 1.6 por evento.
  const zoomBeforePage = fake.getState().zoom;
  container.dispatchWheel({ deltaY: -5, deltaMode: 2 });
  advanceFrames(60);
  expect(fake.getState().zoom).toBeCloseTo(zoomBeforePage + 1.6, 4);

  detach();
});

it('conserva el punto geográfico situado bajo el cursor durante todo el zoom y aplica _limitCenter si existe', () => {
  const container = createFakeContainer();
  const fake = createFakeMap({ zoom: 13, size: [800, 600], center: { lat: 36.72, lng: -4.42 } });
  const detach = attachSmoothWheelZoom(fake.map, container.element);

  const cursorPoint = new FakePoint(620, 170);
  const expectedAnchor = fake.map.containerPointToLatLng(cursorPoint as unknown as L.Point);

  container.dispatchWheel({ deltaY: -180, clientX: cursorPoint.x, clientY: cursorPoint.y });

  // Tras varios frames intermedios y al asentar, el punto bajo el cursor sigue proyectando al mismo píxel.
  for (const frames of [1, 5, 60]) {
    advanceFrames(frames);
    const { zoom, center } = fake.getState();
    const centerPx = fake.map.project(center as unknown as L.LatLng, zoom);
    const anchorPx = fake.map.project(expectedAnchor, zoom);
    const screenX = anchorPx.x - centerPx.x + 400;
    const screenY = anchorPx.y - centerPx.y + 300;
    expect(screenX).toBeCloseTo(cursorPoint.x, 4);
    expect(screenY).toBeCloseTo(cursorPoint.y, 4);
  }
  detach();

  // Con _limitCenter presente, el helper delega el ajuste de bordes en ese método.
  const boundedContainer = createFakeContainer();
  const bounded = createFakeMap({ zoom: 13, withLimitCenter: true });
  const detachBounded = attachSmoothWheelZoom(bounded.map, boundedContainer.element);
  boundedContainer.dispatchWheel({ deltaY: -180, clientX: 600, clientY: 200 });
  advanceFrames(3);
  expect(bounded._limitCenter).toHaveBeenCalled();
  detachBounded();
});

it('cancela la animación al iniciarse un arrastre o zoom externo, pero ignora su propio zoomstart', () => {
  const container = createFakeContainer();
  const fake = createFakeMap({ zoom: 13, fireZoomStartOnMoveStart: true });
  const detach = attachSmoothWheelZoom(fake.map, container.element);

  // _moveStart dispara zoomstart síncrono: no debe cancelar el propio deslizamiento.
  container.dispatchWheel({ deltaY: -180 });
  expect(cancelAnimationFrameSpy).not.toHaveBeenCalled();
  expect(rafQueue.size).toBe(1);

  advanceFrames(1);
  expect(rafQueue.size).toBe(1);

  // Un dragstart externo cancela el RAF pendiente y evita que siga moviéndose.
  fake.emit('dragstart');
  expect(cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
  expect(rafQueue.size).toBe(0);
  const moveCountAfterDrag = (fake.raw._move as ReturnType<typeof vi.fn>).mock.calls.length;
  advanceFrames(10);
  expect((fake.raw._move as ReturnType<typeof vi.fn>).mock.calls.length).toBe(moveCountAfterDrag);
  expect(fake.raw._moveEnd).not.toHaveBeenCalled();

  // También se cancela ante un zoomstart externo (p. ej. botones +/-).
  container.dispatchWheel({ deltaY: -180 });
  expect(rafQueue.size).toBe(1);
  fake.emit('zoomstart');
  expect(cancelAnimationFrameSpy).toHaveBeenCalledTimes(2);
  expect(rafQueue.size).toBe(0);

  detach();
});

it('limpia los listeners y cancela cualquier requestAnimationFrame pendiente al desmontar', () => {
  const container = createFakeContainer();
  const fake = createFakeMap({ zoom: 13 });
  const detach = attachSmoothWheelZoom(fake.map, container.element);

  expect(container.wheelListenerCount()).toBe(1);
  expect(fake.listenerCount('dragstart')).toBe(1);
  expect(fake.listenerCount('zoomstart')).toBe(1);
  expect(fake.scrollWheelZoom?.disable).toHaveBeenCalledTimes(1);

  container.dispatchWheel({ deltaY: -180 });
  expect(rafQueue.size).toBe(1);

  detach();

  expect(cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
  expect(rafQueue.size).toBe(0);
  expect(container.wheelListenerCount()).toBe(0);
  expect(fake.listenerCount('dragstart')).toBe(0);
  expect(fake.listenerCount('zoomstart')).toBe(0);

  // Eventos posteriores tras desmontar no hacen nada.
  const moveStartCalls = (fake.raw._moveStart as ReturnType<typeof vi.fn>).mock.calls.length;
  container.dispatchWheel({ deltaY: -180 });
  expect((fake.raw._moveStart as ReturnType<typeof vi.fn>).mock.calls.length).toBe(moveStartCalls);
});

it.each(['_stop', '_moveStart', '_move', '_moveEnd'] as const)(
  'activa el zoom nativo de Leaflet como respaldo si falta el método interno %s',
  (missingMethod) => {
    const container = createFakeContainer();
    const fake = createFakeMap({ omitMethod: missingMethod, withNativeHandler: true });

    const detach = attachSmoothWheelZoom(fake.map, container.element);

    expect(container.addEventListener).not.toHaveBeenCalled();
    expect(fake.scrollWheelZoom?.enable).toHaveBeenCalledTimes(1);

    detach();
    expect(fake.scrollWheelZoom?.disable).toHaveBeenCalledTimes(1);
  },
);

it('tolera la ausencia del manejador scrollWheelZoom cuando faltan métodos internos', () => {
  const container = createFakeContainer();
  const fake = createFakeMap({ omitMethod: '_move', withNativeHandler: false });

  const detach = attachSmoothWheelZoom(fake.map, container.element);
  expect(container.addEventListener).not.toHaveBeenCalled();
  expect(() => detach()).not.toThrow();
});
