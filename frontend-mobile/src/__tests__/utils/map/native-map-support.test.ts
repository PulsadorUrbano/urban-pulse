/// <reference types="jest" />
import { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

import { isNativeMapSupported } from '@/utils/map/native-map-support';

const mockConstants: { executionEnvironment: string; expoConfig: unknown } = {
  executionEnvironment: 'bare',
  expoConfig: null,
};

jest.mock('expo-constants', () => ({
  __esModule: true,
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
  default: {
    get executionEnvironment() {
      return mockConstants.executionEnvironment;
    },
    get expoConfig() {
      return mockConstants.expoConfig;
    },
  },
}));

const originalPlatform = Platform.OS;

function givenEnvironment(
  platform: typeof Platform.OS,
  environment: ExecutionEnvironment,
  expoConfig: unknown,
) {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: platform });
  mockConstants.executionEnvironment = environment;
  mockConstants.expoConfig = expoConfig;
}

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
});

describe('isNativeMapSupported', () => {
  it.each([
    ['sin configuración', null],
    ['sin extra', {}],
    ['sin el indicador', { extra: {} }],
    ['con el indicador desactivado', { extra: { hasAndroidMapsKey: false } }],
    ['con un indicador que no es booleano', { extra: { hasAndroidMapsKey: 'false' } }],
  ])('es falso en una compilación propia de Android %s', (_case, expoConfig) => {
    givenEnvironment('android', ExecutionEnvironment.Bare, expoConfig);
    expect(isNativeMapSupported()).toBe(false);

    givenEnvironment('android', ExecutionEnvironment.Standalone, expoConfig);
    expect(isNativeMapSupported()).toBe(false);
  });

  it('es verdadero en una compilación propia de Android con la clave', () => {
    givenEnvironment('android', ExecutionEnvironment.Bare, { extra: { hasAndroidMapsKey: true } });
    expect(isNativeMapSupported()).toBe(true);
  });

  it.each([
    ['Android con Expo Go', 'android', ExecutionEnvironment.StoreClient],
    ['iOS con Expo Go', 'ios', ExecutionEnvironment.StoreClient],
    ['iOS con una compilación propia', 'ios', ExecutionEnvironment.Bare],
    ['web', 'web', ExecutionEnvironment.Bare],
  ] as const)('es verdadero en %s aunque falte la clave', (_case, platform, environment) => {
    givenEnvironment(platform, environment, { extra: { hasAndroidMapsKey: false } });
    expect(isNativeMapSupported()).toBe(true);
  });
});
