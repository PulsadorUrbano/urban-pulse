/// <reference types="jest" />
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  userEvent,
  within,
} from '@testing-library/react-native';
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';

import MapScreen from '@/app/(tabs)/map';
import { ZEN_WHEEL_GESTURE_TEST_ID } from '@/components/zen-filter-trigger';
import { GROUP_SHEET_EXIT_DURATION_MS } from '@/components/incident-map-group-sheet';
import { BottomTabInset } from '@/constants/theme';
import { useCategories, type UseCategoriesResult } from '@/hooks/use-categories';
import { useIncidentMapDetail } from '@/hooks/use-incident-map-detail';
import { useMapIncidents, type UseMapIncidentsResult } from '@/hooks/use-map-incidents';
import { useMapZenMode } from '@/hooks/use-map-zen-mode';
import { useSession, type SessionContextValue } from '@/hooks/use-session';
import type { MapIncident, MapIncidentDetailState } from '@/types/incident-map';
import type { AuthToken } from '@/types/token';
import type { SessionUser } from '@/types/user';
import { isNativeMapSupported } from '@/utils/map/native-map-support';

// ---------------------------------------------------------------------------
// Test de INTEGRACIÓN de la pantalla "Mapa" (tab map).
// Se monta la pantalla real y se sustituyen los límites externos: la sesión
// (`useSession`), la carga de incidencias (`useMapIncidents`), el catálogo de
// categorías (`useCategories`), la navegación (`Redirect`/`router`), el mapa
// nativo (`IncidentMap`) y el botón de localización (`LocateMeButton`). Los
// filtros (`useIncidentMapFilters`, `IncidentMapFilterBar`) y el sheet
// (`IncidentMapSheet`) son reales.
// ---------------------------------------------------------------------------

// `Redirect` se sustituye por un stub que pinta el `href` recibido, para
// distinguir "se redirigió a /login" por contenido visible.
jest.mock('expo-router', () => {
  // Se usa `jest.requireActual` dentro de la factoría (mismo patrón que el resto de tests de tabs).
  const mockReact = jest.requireActual<typeof React>('react');
  const { Text: MockText } = jest.requireActual<{ Text: typeof Text }>('react-native');

  return {
    router: {
      replace: jest.fn(),
      push: jest.fn(),
      back: jest.fn(),
    },
    useFocusEffect: jest.fn(),
    Redirect: ({ href }: { href: string }) =>
      mockReact.createElement(MockText, null, `redirect:${href}`),
  };
});

// Sustituye el mapa nativo: expone las incidencias recibidas (un botón por
// incidencia que invoca `onSelectIncident`) y las coordenadas de foco recibidas.
jest.mock('@/components/incident-map', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const {
    View: MockView,
    Text: MockText,
    Pressable: MockPressable,
  } = jest.requireActual<typeof import('react-native')>('react-native');

  return {
    IncidentMap: (props: {
      incidents: { id: string; title: string }[];
      onSelectIncident: (incident: unknown) => void;
      onSelectIncidentGroup?: (incidents: unknown[]) => void;
      focusCoordinates?: { latitude: number; longitude: number } | null;
    }) => {
      const focus = props.focusCoordinates;
      return mockReact.createElement(
        MockView,
        { testID: 'incident-map' },
        mockReact.createElement(
          MockText,
          { testID: 'map-focus' },
          focus ? `focus:${focus.latitude},${focus.longitude}` : 'focus:none',
        ),
        // Simula pulsar un cluster que el zoom no separa: agrupa todas las incidencias.
        mockReact.createElement(MockPressable, {
          accessibilityRole: 'button',
          accessibilityLabel: 'Seleccionar grupo',
          onPress: () => props.onSelectIncidentGroup?.(props.incidents),
        }),
        props.incidents.map((incident) =>
          mockReact.createElement(
            MockPressable,
            {
              key: incident.id,
              accessibilityRole: 'button',
              accessibilityLabel: `Seleccionar ${incident.id}`,
              onPress: () => props.onSelectIncident(incident),
            },
            mockReact.createElement(MockText, null, incident.title),
          ),
        ),
      );
    },
  };
});

// Sustituye el botón de localización por un botón que dispara `onLocate` con unas coordenadas fijas.
jest.mock('@/components/locate-me-button', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { Pressable: MockPressable, Text: MockText } = jest.requireActual<
    typeof import('react-native')
  >('react-native');

  return {
    LOCATE_ME_BUTTON_SIZE: 48,
    LocateMeButton: (props: {
      onLocate: (coords: { latitude: number; longitude: number; accuracy: number | null }) => void;
    }) =>
      mockReact.createElement(
        MockPressable,
        {
          accessibilityRole: 'button',
          accessibilityLabel: 'Mock localizarme',
          onPress: () => props.onLocate({ latitude: 36.72, longitude: -4.42, accuracy: 5 }),
        },
        mockReact.createElement(MockText, null, 'Localizarme'),
      ),
  };
});

// El visor de fotos no se renderiza en estos tests (las incidencias no tienen imágenes).
jest.mock('@/components/incident-photo-viewer', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  return {
    IncidentPhotoViewer: () =>
      mockReact.createElement(MockView, { testID: 'incident-photo-viewer' }),
  };
});

// Registra el retraso de entrada de las fichas para comprobar que no se solapan.
const mockSlideDelay = jest.fn();

// `react-native-reanimated` arrastra `react-native-worklets`, sin módulo nativo en Jest.
// Mismo mock que `incident-map-sheet.test.tsx`: `Animated.View` reenvía props.
jest.mock('react-native-reanimated', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  const AnimatedView = (props: Record<string, unknown> & { children?: React.ReactNode }) =>
    mockReact.createElement(MockView, props, props.children);
  const slideInDownBuilder = {
    duration: () => slideInDownBuilder,
    delay: (delayMs: number) => {
      mockSlideDelay(delayMs);
      return slideInDownBuilder;
    },
  };

  return {
    __esModule: true,
    default: {
      View: AnimatedView,
      // gesture-handler envuelve sus detectores con este helper al importarse.
      createAnimatedComponent: <T,>(Component: T) => Component,
    },
    // gesture-handler pregunta si los callbacks son valores compartidos: aquí nunca.
    isSharedValue: () => false,
    SlideInDown: slideInDownBuilder,
    // Misma API encadenable para la animación de salida.
    SlideOutDown: slideInDownBuilder,
    // Transición de cambio de tamaño, con la misma API encadenable.
    LinearTransition: slideInDownBuilder,
    // Fundidos de la rueda y de la pista del modo zen.
    FadeIn: slideInDownBuilder,
    FadeOut: slideInDownBuilder,
  };
});

jest.mock('react-native-safe-area-context', () => {
  const safeAreaContext = jest.requireActual(
    'react-native-safe-area-context',
  ) as Record<string, unknown>;

  return {
    ...safeAreaContext,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 320, height: 640 }),
  };
});

jest.mock('@/hooks/use-session', () => ({
  useSession: jest.fn(),
}));

jest.mock('@/hooks/use-map-incidents', () => ({
  useMapIncidents: jest.fn(),
}));

jest.mock('@/hooks/use-categories', () => ({
  useCategories: jest.fn(),
}));

// Sin red: el detalle (fotos) de la incidencia seleccionada se simula inactivo.
jest.mock('@/hooks/use-incident-map-detail', () => ({
  useIncidentMapDetail: jest.fn(),
}));

// Sin almacén nativo: el modo zen se controla desde cada test.
jest.mock('@/hooks/use-map-zen-mode', () => ({
  useMapZenMode: jest.fn(),
}));

// Sin red: las miniaturas del grupo se simulan ya cargadas y sin fotos.
jest.mock('@/hooks/use-incident-group-thumbnails', () => ({
  useIncidentGroupThumbnails: jest.fn(() => ({ thumbnailUrlById: {}, isLoading: false })),
}));

jest.mock('@/utils/map/native-map-support', () => ({
  isNativeMapSupported: jest.fn(() => true),
}));

const mockedIsNativeMapSupported = jest.mocked(isNativeMapSupported);
const mockedUseSession = jest.mocked(useSession);
const mockedUseMapIncidents = jest.mocked(useMapIncidents);
const mockedUseCategories = jest.mocked(useCategories);
const mockedUseIncidentMapDetail = jest.mocked(useIncidentMapDetail);
const mockedUseMapZenMode = jest.mocked(useMapZenMode);
const mockSetZenModeEnabled = jest.fn();

function givenZenMode(isZenModeEnabled: boolean) {
  mockedUseMapZenMode.mockReturnValue({
    isZenModeEnabled,
    toggleZenMode: jest.fn(),
    setZenModeEnabled: mockSetZenModeEnabled,
  });
}

function buildIdleIncidentMapDetail(): MapIncidentDetailState {
  return {
    isLoading: false,
    errorMessage: null,
    images: [],
    backendFallbackNotice: null,
    retry: jest.fn(),
  };
}

const BACKEND_FALLBACK_NOTICE =
  'No se ha podido conectar al backend, mostrando los datos del mock.';
const EMPTY_STATE_TEXT = 'No tienes incidencias activas en el mapa';
const RETRY_BUTTON_LABEL = 'Reintentar';
const MAP_LOADING_TEST_ID = 'map-loading';
const MAP_EMPTY_STATE_TEST_ID = 'map-empty-state';
const SHEET_TEST_ID = 'incident-map-sheet';
const GROUP_SHEET_TEST_ID = 'incident-map-group-sheet';

const mockSessionUser: SessionUser = {
  id: '1',
  username: 'ciudadano-test',
  email: 'ciudadano@example.com',
  role: 'civic',
  civicId: '6f1c2a3e-8b4d-4e5f-9a0b-1c2d3e4f5a6b',
  source: 'mock',
};

const BACKEND_SESSION_TOKEN: AuthToken = { accessToken: 'jwt-session-test', source: 'backend' };

// Fecha reciente (dentro del filtro de 7 días) y antigua (fuera del filtro de 7 días).
const RECENT_CREATED_AT = new Date().toISOString();
const OLD_CREATED_AT = '2020-01-01T10:00:00.000Z';

const recentIncident: MapIncident = {
  id: 'incident-recent',
  title: 'Farola fundida reciente',
  status: 'reported',
  category: 'Alumbrado',
  categoryId: 'category-lighting',
  latitude: 36.72,
  longitude: -4.42,
  createdAt: RECENT_CREATED_AT,
};

const oldIncident: MapIncident = {
  id: 'incident-old',
  title: 'Bache antiguo',
  status: 'in_progress',
  category: 'Viales',
  categoryId: 'category-roads',
  latitude: 36.721,
  longitude: -4.421,
  createdAt: OLD_CREATED_AT,
};

function buildSessionValue(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    user: mockSessionUser,
    token: BACKEND_SESSION_TOKEN,
    isRestoringSession: false,
    signIn: jest.fn().mockResolvedValue(undefined),
    signOut: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function buildMapIncidentsResult(
  overrides: Partial<UseMapIncidentsResult> = {},
): UseMapIncidentsResult {
  return {
    incidents: [],
    isLoading: false,
    errorMessage: null,
    backendFallbackNotice: null,
    reload: jest.fn(),
    ...overrides,
  };
}

function buildCategoriesResult(): UseCategoriesResult {
  return {
    categories: [],
    isLoading: false,
    errorMessage: null,
    backendFallbackNotice: null,
    reload: jest.fn(),
  };
}

function givenMapIncidents(overrides: Partial<UseMapIncidentsResult> = {}) {
  mockedUseMapIncidents.mockReturnValue(buildMapIncidentsResult(overrides));
}

async function renderMapScreen() {
  return await render(<GestureHandlerRootView>
      <MapScreen />
    </GestureHandlerRootView>);
}

// Pulsa un elemento con `userEvent` (asíncrono) para que las actualizaciones de estado
// de React queden aplicadas antes de las aserciones.
async function pressByName(name: string) {
  await userEvent.press(screen.getByRole('button', { name }));
}

describe('MapScreen (tab Mapa)', () => {
  beforeEach(() => {
    mockedIsNativeMapSupported.mockReturnValue(true);
    mockedUseSession.mockReturnValue(buildSessionValue());
    mockedUseCategories.mockReturnValue(buildCategoriesResult());
    mockedUseIncidentMapDetail.mockReturnValue(buildIdleIncidentMapDetail());
    givenMapIncidents();
    givenZenMode(false);
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it('sin mapa nativo muestra un aviso y no monta el mapa ni sus controles', async () => {
    mockedIsNativeMapSupported.mockReturnValue(false);
    givenMapIncidents({ incidents: [recentIncident] });
    await renderMapScreen();

    expect(
      screen.getByText('El mapa todavía no está disponible en esta versión de la app'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('incident-map')).toBeNull();
    expect(screen.queryByTestId('map-floating-controls')).toBeNull();
  });

  it('sin sesión y ya resuelta redirige a /login', async () => {
    mockedUseSession.mockReturnValue(buildSessionValue({ user: null, token: null }));

    await renderMapScreen();

    expect(screen.getByText('redirect:/login')).toBeOnTheScreen();
    expect(screen.queryByTestId('incident-map')).not.toBeOnTheScreen();
  });

  it('mientras se restaura la sesión (user null) no redirige a /login', async () => {
    mockedUseSession.mockReturnValue(
      buildSessionValue({ user: null, token: null, isRestoringSession: true }),
    );

    await renderMapScreen();

    expect(screen.queryByText('redirect:/login')).not.toBeOnTheScreen();
    expect(screen.getByTestId('incident-map')).toBeOnTheScreen();
  });

  it('pide las incidencias con el civicId de la sesión y pasa el token', async () => {
    await renderMapScreen();

    expect(mockedUseMapIncidents).toHaveBeenLastCalledWith(
      mockSessionUser.civicId,
      BACKEND_SESSION_TOKEN,
    );
  });

  it('con backendFallbackNotice muestra el aviso de fallback', async () => {
    givenMapIncidents({ backendFallbackNotice: BACKEND_FALLBACK_NOTICE });

    await renderMapScreen();

    expect(screen.getByText(BACKEND_FALLBACK_NOTICE)).toBeOnTheScreen();
  });

  it('sin backendFallbackNotice no muestra ningún aviso de fallback', async () => {
    await renderMapScreen();

    expect(screen.queryByText(BACKEND_FALLBACK_NOTICE)).not.toBeOnTheScreen();
  });

  it('con errorMessage muestra el error y "Reintentar" llama a reload una vez', async () => {
    const reload = jest.fn();
    givenMapIncidents({ errorMessage: 'No se pudieron cargar las incidencias.', reload });

    await renderMapScreen();

    expect(screen.getByText('No se pudieron cargar las incidencias.')).toBeOnTheScreen();
    await pressByName(RETRY_BUTTON_LABEL);

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('con errorMessage no muestra el estado vacío aunque no haya incidencias', async () => {
    givenMapIncidents({ errorMessage: 'Error de red' });

    await renderMapScreen();

    expect(screen.queryByTestId(MAP_EMPTY_STATE_TEST_ID)).not.toBeOnTheScreen();
  });

  it('mientras isLoading muestra el spinner map-loading y no el estado vacío', async () => {
    givenMapIncidents({ isLoading: true });

    await renderMapScreen();

    expect(screen.getByTestId(MAP_LOADING_TEST_ID)).toBeOnTheScreen();
    expect(screen.queryByTestId(MAP_EMPTY_STATE_TEST_ID)).not.toBeOnTheScreen();
  });

  it('sin carga, sin error y sin incidencias muestra el estado vacío', async () => {
    await renderMapScreen();

    expect(screen.getByTestId(MAP_EMPTY_STATE_TEST_ID)).toBeOnTheScreen();
    expect(screen.getByText(EMPTY_STATE_TEXT)).toBeOnTheScreen();
    expect(screen.queryByTestId(MAP_LOADING_TEST_ID)).not.toBeOnTheScreen();
  });

  it('con incidencias no muestra el estado vacío', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();

    expect(screen.queryByTestId(MAP_EMPTY_STATE_TEST_ID)).not.toBeOnTheScreen();
    expect(screen.getByText(recentIncident.title)).toBeOnTheScreen();
  });

  it('seleccionar una incidencia abre el sheet con su título', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();
    expect(screen.queryByTestId(SHEET_TEST_ID)).not.toBeOnTheScreen();

    await pressByName(`Seleccionar ${recentIncident.id}`);

    expect(screen.getByTestId(SHEET_TEST_ID)).toBeOnTheScreen();
    expect(within(screen.getByTestId(SHEET_TEST_ID)).getByText(recentIncident.title)).toBeOnTheScreen();
  });

  it('sin selección llama a useIncidentMapDetail con id null', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();

    expect(mockedUseIncidentMapDetail).toHaveBeenLastCalledWith(
      null,
      mockSessionUser.civicId,
      BACKEND_SESSION_TOKEN,
    );
  });

  it('al seleccionar una incidencia llama a useIncidentMapDetail con su id', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();
    await pressByName(`Seleccionar ${recentIncident.id}`);

    expect(mockedUseIncidentMapDetail).toHaveBeenLastCalledWith(
      recentIncident.id,
      mockSessionUser.civicId,
      BACKEND_SESSION_TOKEN,
    );
  });

  it('la ficha flota encima de la tab bar (BottomTabInset + zona segura + margen)', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();
    await pressByName(`Seleccionar ${recentIncident.id}`);

    const sheetStyle = StyleSheet.flatten(screen.getByTestId(SHEET_TEST_ID).props.style);
    // La zona segura está simulada a 0; el margen flotante es de 16.
    expect(sheetStyle.bottom).toBe(BottomTabInset + 16);
  });

  it('al aplicar un filtro que excluye la incidencia seleccionada el sheet se cierra', async () => {
    givenMapIncidents({ incidents: [recentIncident, oldIncident] });

    await renderMapScreen();
    await pressByName(`Seleccionar ${oldIncident.id}`);
    expect(screen.getByTestId(SHEET_TEST_ID)).toBeOnTheScreen();

    // "7 días" deja fuera la incidencia de 2020.
    await pressByName('7 días');

    expect(screen.queryByTestId(SHEET_TEST_ID)).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: `Seleccionar ${oldIncident.id}` })).toBeNull();
  });

  it('al aplicar un filtro que mantiene la incidencia seleccionada el sheet sigue abierto', async () => {
    givenMapIncidents({ incidents: [recentIncident, oldIncident] });

    await renderMapScreen();
    await pressByName(`Seleccionar ${recentIncident.id}`);

    await pressByName('7 días');

    expect(screen.getByTestId(SHEET_TEST_ID)).toBeOnTheScreen();
    expect(within(screen.getByTestId(SHEET_TEST_ID)).getByText(recentIncident.title)).toBeOnTheScreen();
  });

  it('pulsar "Cerrar" en el sheet lo oculta', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();
    await pressByName(`Seleccionar ${recentIncident.id}`);
    await pressByName('Cerrar');

    expect(screen.queryByTestId(SHEET_TEST_ID)).not.toBeOnTheScreen();
  });

  it('tocar fuera de la ficha la cierra', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();
    await pressByName(`Seleccionar ${recentIncident.id}`);
    await pressByName('Cerrar ficha');

    expect(screen.queryByTestId(SHEET_TEST_ID)).not.toBeOnTheScreen();
    expect(screen.queryByTestId('map-sheet-backdrop')).not.toBeOnTheScreen();
  });

  it('sin ficha abierta no hay capa para cerrar al tocar fuera', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();

    expect(screen.queryByTestId('map-sheet-backdrop')).not.toBeOnTheScreen();
  });

  it('el mapa arranca sin coordenadas de foco', async () => {
    await renderMapScreen();

    expect(screen.getByText('focus:none')).toBeOnTheScreen();
  });

  it('LocateMeButton con onLocate pasa las coordenadas como focusCoordinates a IncidentMap', async () => {
    await renderMapScreen();

    await pressByName('Mock localizarme');

    expect(screen.getByText('focus:36.72,-4.42')).toBeOnTheScreen();
    expect(screen.queryByText('focus:none')).not.toBeOnTheScreen();
  });

  it('con el sheet abierto el botón de localización se oculta', async () => {
    givenMapIncidents({ incidents: [recentIncident] });

    await renderMapScreen();
    expect(screen.getByRole('button', { name: 'Mock localizarme' })).toBeOnTheScreen();

    await pressByName(`Seleccionar ${recentIncident.id}`);

    expect(screen.queryByRole('button', { name: 'Mock localizarme' })).toBeNull();
  });

  describe('incidencias superpuestas', () => {
    it('al pulsar un grupo abre la lista con sus incidencias y oculta el botón de localización', async () => {
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });

      await renderMapScreen();
      await pressByName('Seleccionar grupo');

      const groupSheet = screen.getByTestId(GROUP_SHEET_TEST_ID);
      expect(within(groupSheet).getByText('2 incidencias en este punto')).toBeOnTheScreen();
      expect(within(groupSheet).getByText(recentIncident.title)).toBeOnTheScreen();
      expect(within(groupSheet).getByText(oldIncident.title)).toBeOnTheScreen();
      expect(screen.queryByTestId(SHEET_TEST_ID)).not.toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Mock localizarme' })).toBeNull();
    });

    it('al elegir una incidencia de la lista se cierra la lista y se abre su hoja de detalle', async () => {
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });

      await renderMapScreen();
      await pressByName('Seleccionar grupo');
      await pressByName(`Abrir ${oldIncident.title}`);

      expect(screen.queryByTestId(GROUP_SHEET_TEST_ID)).not.toBeOnTheScreen();
      expect(within(screen.getByTestId(SHEET_TEST_ID)).getByText(oldIncident.title)).toBeOnTheScreen();
      expect(mockedUseIncidentMapDetail).toHaveBeenLastCalledWith(
        oldIncident.id,
        mockSessionUser.civicId,
        BACKEND_SESSION_TOKEN,
      );
    });

    it('la ficha abierta desde la lista espera a que la lista termine de bajar', async () => {
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });

      await renderMapScreen();
      await pressByName('Seleccionar grupo');
      await pressByName(`Abrir ${oldIncident.title}`);

      expect(mockSlideDelay).toHaveBeenLastCalledWith(GROUP_SHEET_EXIT_DURATION_MS);
    });

    it('la ficha abierta desde un marcador entra sin esperar', async () => {
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });

      await renderMapScreen();
      await pressByName(`Seleccionar ${recentIncident.id}`);

      expect(mockSlideDelay).toHaveBeenLastCalledWith(0);
    });

    it('tocar fuera de la lista la cierra', async () => {
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });

      await renderMapScreen();
      await pressByName('Seleccionar grupo');
      await pressByName('Cerrar ficha');

      expect(screen.queryByTestId(GROUP_SHEET_TEST_ID)).not.toBeOnTheScreen();
    });

    it('si un filtro deja fuera alguna incidencia del grupo, la lista se cierra', async () => {
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });

      await renderMapScreen();
      await pressByName('Seleccionar grupo');
      expect(screen.getByTestId(GROUP_SHEET_TEST_ID)).toBeOnTheScreen();

      // "7 días" deja fuera la incidencia de 2020.
      await pressByName('7 días');

      expect(screen.queryByTestId(GROUP_SHEET_TEST_ID)).not.toBeOnTheScreen();
    });
  });

  describe('modo zen', () => {
    const ZEN_TRIGGER_LABEL = 'Filtros del mapa';
    const zenCategories = [
      { id: 'category-lighting', name: 'Alumbrado' },
      { id: 'category-roads', name: 'Viales' },
    ];

    // Lanza una acción de accesibilidad del circulito (alternativa a la rueda).
    function fireZenAction(actionName: string) {
      fireEvent(screen.getByTestId('zen-filter-trigger'), 'accessibilityAction', {
        nativeEvent: { actionName },
      });
    }

    it('en modo normal hay filtros y botón zen, y pulsarlo activa el modo zen', async () => {
      await renderMapScreen();

      expect(screen.getByTestId('incident-map-filter-bar')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: ZEN_TRIGGER_LABEL })).toBeNull();

      await userEvent.press(screen.getByRole('switch', { name: 'Modo zen' }));

      expect(mockSetZenModeEnabled).toHaveBeenCalledWith(true);
    });

    it('en modo zen oculta los filtros y el aviso de fallback, y muestra el circulito', async () => {
      givenZenMode(true);
      givenMapIncidents({ backendFallbackNotice: BACKEND_FALLBACK_NOTICE });

      await renderMapScreen();

      expect(screen.queryByTestId('incident-map-filter-bar')).toBeNull();
      expect(screen.queryByText(BACKEND_FALLBACK_NOTICE)).toBeNull();
      expect(screen.getByRole('button', { name: ZEN_TRIGGER_LABEL })).toBeOnTheScreen();
      // El botón de mi ubicación se mantiene
      expect(screen.getByRole('button', { name: 'Mock localizarme' })).toBeOnTheScreen();
    });

    it('en modo zen el circulito va justo encima del botón de mi ubicación', async () => {
      givenZenMode(true);
      await renderMapScreen();

      const floatingControls = screen.getByTestId('map-floating-controls');
      expect(floatingControls).toHaveProp('className', expect.stringContaining('right-4'));
      const trigger = within(floatingControls).getByRole('button', { name: ZEN_TRIGGER_LABEL });
      const locateButton = within(floatingControls).getByRole('button', { name: 'Mock localizarme' });
      // El circulito se pinta antes (encima) que el botón de ubicación
      const controlLabels = within(floatingControls)
        .getAllByRole('button')
        .map((button) => button.props.accessibilityLabel);
      expect(controlLabels.indexOf(trigger.props.accessibilityLabel)).toBeLessThan(
        controlLabels.indexOf(locateButton.props.accessibilityLabel),
      );
    });

    it('en modo zen el error con «Reintentar» sigue visible', async () => {
      givenZenMode(true);
      givenMapIncidents({ errorMessage: 'No se pudieron cargar las incidencias' });

      await renderMapScreen();

      expect(screen.getByText('No se pudieron cargar las incidencias')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: RETRY_BUTTON_LABEL })).toBeOnTheScreen();
    });

    it('mantener pulsado el circulito abre la rueda alrededor de él y al soltar hacia la izquierda sale del modo zen', async () => {
      givenZenMode(true);
      await renderMapScreen();
      const wheelGesture = createGestureController(ZEN_WHEEL_GESTURE_TEST_ID);
      expect(screen.queryByTestId('zen-filter-wheel', { includeHiddenElements: true })).toBeNull();

      await act(async () => {
        wheelGesture.begin();
        wheelGesture.activate();
        wheelGesture.update({ translationX: -80, translationY: 0 });
      });

      expect(
        screen.getByTestId('zen-filter-wheel', { includeHiddenElements: true }),
      ).toBeOnTheScreen();
      // Anclada en el centro del circulito: columna derecha (16 + 24) y encima del
      // botón de ubicación (tab bar + 16 + 48 + 12 + 24)
      expect(
        StyleSheet.flatten(
          screen.getByTestId('zen-filter-wheel-anchor', { includeHiddenElements: true }).props.style,
        ),
      ).toEqual(expect.objectContaining({ right: 40, bottom: BottomTabInset + 100 }));

      await act(async () => {
        wheelGesture.end({ translationX: -80, translationY: 0 });
      });

      expect(screen.queryByTestId('zen-filter-wheel', { includeHiddenElements: true })).toBeNull();
      expect(mockSetZenModeEnabled).toHaveBeenCalledWith(false);
    });

    it('«Salir del modo zen» desactiva el modo zen', async () => {
      givenZenMode(true);
      await renderMapScreen();

      fireZenAction('exit');

      expect(mockSetZenModeEnabled).toHaveBeenCalledWith(false);
    });

    it('con una ficha abierta el circulito se oculta', async () => {
      givenZenMode(true);
      givenMapIncidents({ incidents: [recentIncident] });
      await renderMapScreen();

      await pressByName(`Seleccionar ${recentIncident.id}`);

      expect(screen.queryByRole('button', { name: ZEN_TRIGGER_LABEL })).toBeNull();
    });

    it('al entrar en modo zen con varias categorías se conserva solo la primera', async () => {
      mockedUseCategories.mockReturnValue({ ...buildCategoriesResult(), categories: zenCategories });
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });
      const { rerender } = await renderMapScreen();
      await pressByName('Alumbrado');
      await pressByName('Viales');

      givenZenMode(true);
      await rerender(<GestureHandlerRootView>
      <MapScreen />
    </GestureHandlerRootView>);
      givenZenMode(false);
      await rerender(<GestureHandlerRootView>
      <MapScreen />
    </GestureHandlerRootView>);

      expect(screen.getByRole('button', { name: 'Alumbrado' })).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ selected: true }),
      );
      expect(screen.getByRole('button', { name: 'Viales' })).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ selected: false }),
      );
    });

    it('«Categoría» de la rueda abre la barra lateral y en ella solo se elige una categoría', async () => {
      mockedUseCategories.mockReturnValue({ ...buildCategoriesResult(), categories: zenCategories });
      givenZenMode(true);
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });
      await renderMapScreen();
      expect(screen.queryByTestId('map-zen-filter-bar')).toBeNull();

      await act(async () => {
        fireZenAction('category');
      });

      const zenBar = screen.getByTestId('map-zen-filter-bar');
      // Encima del circulito: tab bar + 16 + 48 (ubicación) + 12 + 48 (circulito) + 12
      expect(zenBar).toHaveProp('className', expect.stringContaining('right-3'));
      expect(StyleSheet.flatten(zenBar.props.style)).toEqual(
        expect.objectContaining({ bottom: BottomTabInset + 136 }),
      );

      await pressByName('Viales');
      expect(screen.queryByRole('button', { name: `Seleccionar ${recentIncident.id}` })).toBeNull();
      expect(screen.getByRole('button', { name: `Seleccionar ${oldIncident.id}` })).toBeOnTheScreen();

      // Elegir otra la sustituye
      await pressByName('Alumbrado');
      expect(screen.getByRole('button', { name: `Seleccionar ${recentIncident.id}` })).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: `Seleccionar ${oldIncident.id}` })).toBeNull();

      await pressByName('Todas las categorías');
      expect(screen.getByRole('button', { name: `Seleccionar ${oldIncident.id}` })).toBeOnTheScreen();
    });

    it('«Antigüedad» de la rueda abre la barra de antigüedad, que filtra por fecha', async () => {
      givenZenMode(true);
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });
      await renderMapScreen();

      await act(async () => {
        fireZenAction('age');
      });
      await pressByName('Últimos 7 días');

      expect(screen.getByRole('button', { name: `Seleccionar ${recentIncident.id}` })).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: `Seleccionar ${oldIncident.id}` })).toBeNull();
      expect(screen.getByRole('button', { name: 'Últimos 7 días' })).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ selected: true }),
      );
    });

    it('«Limpiar filtros» de la rueda quita la barra lateral', async () => {
      givenZenMode(true);
      await renderMapScreen();
      await act(async () => {
        fireZenAction('age');
      });
      expect(screen.getByTestId('map-zen-filter-bar')).toBeOnTheScreen();

      await act(async () => {
        fireZenAction('clear');
      });

      expect(screen.queryByTestId('map-zen-filter-bar')).toBeNull();
    });

    it('con una ficha abierta la barra lateral se oculta', async () => {
      givenZenMode(true);
      givenMapIncidents({ incidents: [recentIncident] });
      await renderMapScreen();
      await act(async () => {
        fireZenAction('age');
      });

      await pressByName(`Seleccionar ${recentIncident.id}`);

      expect(screen.queryByTestId('map-zen-filter-bar')).toBeNull();
    });

    it('«Limpiar filtros» quita la antigüedad y las categorías', async () => {
      mockedUseCategories.mockReturnValue({ ...buildCategoriesResult(), categories: zenCategories });
      givenMapIncidents({ incidents: [recentIncident, oldIncident] });
      const { rerender } = await renderMapScreen();
      await pressByName('7 días');
      await pressByName('Alumbrado');

      givenZenMode(true);
      await rerender(<GestureHandlerRootView>
      <MapScreen />
    </GestureHandlerRootView>);
      await act(async () => {
        fireZenAction('clear');
      });
      givenZenMode(false);
      await rerender(<GestureHandlerRootView>
      <MapScreen />
    </GestureHandlerRootView>);

      expect(screen.getByRole('button', { name: '7 días' })).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ selected: false }),
      );
      expect(screen.getByRole('button', { name: 'Alumbrado' })).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ selected: false }),
      );
    });
  });
});

