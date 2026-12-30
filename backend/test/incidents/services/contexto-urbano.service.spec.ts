import { BadRequestException, Logger, RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants.js';
import type { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../../../src/auth/jwt-auth.guard.js';
import { AccesoIncidenciasGuard } from '../../../src/incidents/guards/acceso-incidencias.guard.js';
import type { Incident } from '../../../src/incidents/incident.js';
import { IncidentsController } from '../../../src/incidents/incidents.controller.js';
import type { IncidentsService } from '../../../src/incidents/incidents.service.js';
import {
  ContextoUrbanoService,
  type FetchContextoUrbano,
} from '../../../src/incidents/services/contexto-urbano.service.js';
import type { FotosIncidenciaService } from '../../../src/incidents/services/fotos-incidencia.service.js';
import type {
  ContextoExternoIncidencia,
  ResumenContextoUrbano,
} from '../../../src/incidents/types/contexto-urbano.js';
import type { UsuarioIncidencias } from '../../../src/incidents/types/usuario-incidencias.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';

function crearConfigMock(valores: Record<string, unknown>): ConfigService {
  return {
    get: vi.fn((clave: string) => valores[clave]),
  } as unknown as ConfigService;
}

function crearPrismaMock(opciones?: {
  snapshot?: (ResumenContextoUrbano & { id: string; locationId: string }) | null;
  errorUpsert?: Error;
  errorFindUnique?: Error;
}) {
  const upsert = vi.fn().mockImplementation(async () => {
    if (opciones?.errorUpsert) throw opciones.errorUpsert;
    return { id: 'ctx-1' };
  });
  const findUnique = vi.fn().mockImplementation(async () => {
    if (opciones?.errorFindUnique) throw opciones.errorFindUnique;
    return opciones?.snapshot ?? null;
  });
  const prisma = {
    urbanContext: {
      upsert,
      findUnique,
    },
  } as unknown as PrismaService;
  return { prisma, upsert, findUnique };
}

function crearIncidenciaEjemplo(overrides?: Partial<Incident>): Incident {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Contenedor desbordado',
    description: 'En la esquina de la plaza',
    civicId: '22222222-2222-4222-8222-222222222222',
    categoryId: null,
    category: 'limpieza',
    urbanAssetId: null,
    departmentId: null,
    teamId: null,
    technicianId: null,
    location: {
      latitude: 36.7213,
      longitude: -4.4214,
      accuracy: 8,
      createdAt: '2026-05-01T10:00:00.000Z',
      address: null,
    },
    images: [],
    status: 'reported',
    priority: 'low',
    createdAt: '2026-05-01T10:00:00.000Z',
    ...overrides,
  };
}

function crearContextoExternoEjemplo(
  overrides?: Partial<ContextoExternoIncidencia>,
): ContextoExternoIncidencia {
  return {
    query: {
      lat: 36.7213,
      lon: -4.4214,
      at: '2026-05-01T10:00:00.000Z',
      radius: 250,
    },
    neighbourhood: {
      data: {
        code: '290670101',
        name: 'Centro Historico',
        districtCode: '01',
        districtName: 'Centro',
      },
      dataAsOf: '2026-05-01T00:00:00.000Z',
      stale: false,
      attribution: 'Ayuntamiento de Malaga',
    },
    population: {
      data: {
        neighbourhoodCode: '290670101',
        year: 2025,
        total: 14820,
        men: 7100,
        women: 7720,
      },
      dataAsOf: '2025-12-31T00:00:00.000Z',
      stale: false,
      attribution: 'Ayuntamiento de Malaga',
    },
    weather: {
      data: {
        observation: {
          stationId: '6155A',
          stationName: 'Malaga Aeropuerto',
          observedAt: '2026-05-01T09:00:00.000Z',
          temperatureC: 23.4,
          minTemperatureC: 18.0,
          maxTemperatureC: 25.0,
          humidityPct: 55,
          precipitationMm: 1.2,
          windSpeedKmh: 14,
          windGustKmh: 22,
          windDirectionDeg: 180,
          pressureHpa: 1015,
        },
        forecast: {
          municipalityCode: '29067',
          municipalityName: 'Malaga',
          issuedAt: '2026-05-01T06:00:00.000Z',
          validFrom: '2026-05-01T09:00:00.000Z',
          validTo: '2026-05-01T12:00:00.000Z',
          temperatureC: 24.0,
          feelsLikeC: 24.0,
          humidityPct: 54,
          precipitationMm: 0,
          precipitationProbPct: 40,
          windSpeedKmh: 12,
          windDirection: 'SE',
          skyStateCode: '14',
          skyStateDescription: 'Intervalos nubosos',
        },
        warnings: [
          {
            capIdentifier: 'cap-1',
            areaCode: '612902',
            areaName: 'Sol y Guadalhorce',
            event: 'Lluvias',
            severity: 'Moderate',
            urgency: 'Expected',
            certainty: 'Likely',
            level: 'yellow',
            headline: 'Aviso amarillo por lluvias',
            description: null,
            sentAt: '2026-05-01T07:00:00.000Z',
            effectiveAt: '2026-05-01T08:00:00.000Z',
            onsetAt: '2026-05-01T08:00:00.000Z',
            expiresAt: '2026-05-01T18:00:00.000Z',
          },
        ],
      },
      dataAsOf: '2026-05-01T09:00:00.000Z',
      stale: false,
      attribution: 'AEMET',
    },
    trafficRestrictions: {
      data: [
        {
          id: 'tr-2',
          externalId: 'ext-2',
          title: 'Obras calzada',
          restrictionType: 'Obras',
          affectation: 'Carril cortado',
          street: 'Alameda Principal',
          schedule: null,
          startsAt: null,
          endsAt: null,
          distanceMeters: 180,
        },
        {
          id: 'tr-1',
          externalId: 'ext-1',
          title: 'Corte por evento',
          restrictionType: 'Evento',
          affectation: 'Corte total',
          street: 'Calle Larios',
          schedule: null,
          startsAt: null,
          endsAt: null,
          distanceMeters: 64.6,
        },
      ],
      dataAsOf: '2026-05-01T09:30:00.000Z',
      stale: false,
      attribution: 'Ayuntamiento de Malaga',
    },
    urbanFeatures: {
      data: [
        {
          id: 'uf-1',
          sourceKey: 'malaga_waste_containers',
          externalId: 'c-1',
          featureType: 'vidrio',
          category: 'residuos',
          name: null,
          address: null,
          latitude: 36.7214,
          longitude: -4.4215,
          distanceMeters: 25,
        },
        {
          id: 'uf-2',
          sourceKey: 'malaga_fountains',
          externalId: 'f-1',
          featureType: 'fuente',
          category: 'mobiliario',
          name: 'Fuente Plaza',
          address: null,
          latitude: 36.7215,
          longitude: -4.4213,
          distanceMeters: 40,
        },
        {
          id: 'uf-3',
          sourceKey: 'malaga_waste_containers',
          externalId: 'c-2',
          featureType: 'vidrio',
          category: 'residuos',
          name: null,
          address: null,
          latitude: 36.7212,
          longitude: -4.4212,
          distanceMeters: 52,
        },
      ],
      dataAsOf: '2026-05-01T00:00:00.000Z',
      stale: false,
      attribution: 'Ayuntamiento de Malaga',
    },
    ...overrides,
  };
}

describe('ContextoUrbanoService', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  describe('kill-switch y configuracion', () => {
    it('deshabilita el servicio cuando CONTEXT_SERVICE_ENABLED es false y no realiza llamadas HTTP', async () => {
      const fetchMock = vi.fn() as unknown as FetchContextoUrbano;
      const { prisma, upsert } = crearPrismaMock();
      const servicio = new ContextoUrbanoService(
        crearConfigMock({
          CONTEXT_SERVICE_URL: 'http://context-service:3002',
          CONTEXT_SERVICE_ENABLED: 'false',
        }),
        prisma,
        fetchMock,
      );
      const incidencia = crearIncidenciaEjemplo();

      expect(servicio.estaHabilitado()).toBe(false);
      await expect(
        servicio.consultarContexto(36.72, -4.42, incidencia.createdAt),
      ).resolves.toBeNull();
      await expect(
        servicio.registrarEnIncidencia(incidencia),
      ).resolves.toBe(incidencia);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
    });

    it('deshabilita el servicio cuando CONTEXT_SERVICE_ENABLED es 0 o falta CONTEXT_SERVICE_URL', async () => {
      const fetchMock = vi.fn() as unknown as FetchContextoUrbano;
      const { prisma } = crearPrismaMock();

      const porCero = new ContextoUrbanoService(
        crearConfigMock({
          CONTEXT_SERVICE_URL: 'http://context-service:3002',
          CONTEXT_SERVICE_ENABLED: '0',
        }),
        prisma,
        fetchMock,
      );
      const sinUrl = new ContextoUrbanoService(
        crearConfigMock({
          CONTEXT_SERVICE_URL: '   ',
          CONTEXT_SERVICE_ENABLED: 'true',
        }),
        prisma,
        fetchMock,
      );

      expect(porCero.estaHabilitado()).toBe(false);
      expect(sinUrl.estaHabilitado()).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('flujo exitoso al crear incidencia', () => {
    it('consulta /v1/context, construye el resumen, persiste en prisma.urbanContext y enriquece la incidencia', async () => {
      const payload = crearContextoExternoEjemplo();
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue(payload),
      }) as unknown as FetchContextoUrbano;
      const { prisma, upsert } = crearPrismaMock();
      const servicio = new ContextoUrbanoService(
        crearConfigMock({
          CONTEXT_SERVICE_URL: 'http://context-service:3002///',
          CONTEXT_SERVICE_ENABLED: 'true',
          CONTEXT_SERVICE_TIMEOUT_MS: '1200',
          CONTEXT_SERVICE_DEFAULT_RADIUS: '300',
        }),
        prisma,
        fetchMock,
      );
      const incidencia = crearIncidenciaEjemplo();

      const resultado = await servicio.registrarEnIncidencia(incidencia);

      expect(servicio.estaHabilitado()).toBe(true);
      expect(fetchMock).toHaveBeenCalledOnce();
      const [urlLlamada, opciones] = (
        fetchMock as unknown as ReturnType<typeof vi.fn>
      ).mock.calls[0] as [string, RequestInit];
      expect(urlLlamada).toBe(
        'http://context-service:3002/v1/context?lat=36.7213&lon=-4.4214&at=2026-05-01T10%3A00%3A00.000Z&radius=300',
      );
      expect(opciones.method).toBe('GET');
      expect(opciones.headers).toEqual({ Accept: 'application/json' });
      expect(opciones.signal).toBeInstanceOf(AbortSignal);

      const resumenEsperado: ResumenContextoUrbano = {
        weather:
          '23.4 C, Intervalos nubosos, precipitacion 1.2 mm, 1 aviso meteorologico activo',
        traffic: '2 cortes de trafico cercanos (mas cercano: Corte total a 65 m)',
        mobility: 'Centro Historico (Centro)',
        environment: '3 activos urbanos cercanos (vidrio: 2, fuente: 1)',
        demography: 14820,
      };
      expect(upsert).toHaveBeenCalledWith({
        where: { locationId: incidencia.id },
        create: {
          locationId: incidencia.id,
          ...resumenEsperado,
        },
        update: {
          ...resumenEsperado,
        },
      });
      expect(resultado.urbanContext).toEqual(resumenEsperado);
      expect(resultado.externalContext).toEqual(payload);
    });
  });

  describe('construirResumenUrbanContext', () => {
    it('excluye los boletines de nivel verde (sin riesgo) del recuento de avisos activos', () => {
      const { prisma } = crearPrismaMock();
      const servicio = new ContextoUrbanoService(crearConfigMock({}), prisma);
      const base = crearContextoExternoEjemplo();
      const avisoVerde = {
        ...base.weather.data.warnings[0],
        capIdentifier: 'cap-verde-1',
        level: 'verde',
        severity: 'Minor',
      };

      const soloVerde = servicio.construirResumenUrbanContext(
        crearContextoExternoEjemplo({
          weather: {
            ...base.weather,
            data: {
              ...base.weather.data,
              warnings: [avisoVerde],
            },
          },
        }),
      );
      expect(soloVerde.weather).toBe(
        '23.4 C, Intervalos nubosos, precipitacion 1.2 mm',
      );

      const mixto = servicio.construirResumenUrbanContext(
        crearContextoExternoEjemplo({
          weather: {
            ...base.weather,
            data: {
              ...base.weather.data,
              warnings: [avisoVerde, base.weather.data.warnings[0]],
            },
          },
        }),
      );
      expect(mixto.weather).toBe(
        '23.4 C, Intervalos nubosos, precipitacion 1.2 mm, 1 aviso meteorologico activo',
      );
    });

    it('cubre los casos limite de trafico vacio, bloques obsoletos y ausencia de datos', () => {
      const { prisma } = crearPrismaMock();
      const servicio = new ContextoUrbanoService(crearConfigMock({}), prisma);

      const sinCortesFresco = crearContextoExternoEjemplo({
        neighbourhood: {
          data: {
            code: '290670201',
            name: 'El Palo',
            districtCode: null,
            districtName: null,
          },
          dataAsOf: null,
          stale: false,
          attribution: 'Ayuntamiento',
        },
        population: {
          data: null,
          dataAsOf: null,
          stale: true,
          attribution: 'Ayuntamiento',
        },
        weather: {
          data: { observation: null, forecast: null, warnings: [] },
          dataAsOf: null,
          stale: true,
          attribution: 'AEMET',
        },
        trafficRestrictions: {
          data: [],
          dataAsOf: '2026-05-01T09:00:00.000Z',
          stale: false,
          attribution: 'Ayuntamiento',
        },
        urbanFeatures: {
          data: [],
          dataAsOf: null,
          stale: false,
          attribution: 'Ayuntamiento',
        },
      });

      expect(servicio.construirResumenUrbanContext(sinCortesFresco)).toEqual({
        weather: null,
        traffic: 'Sin cortes de trafico activos en el radio',
        mobility: 'El Palo',
        environment: null,
        demography: null,
      });

      const sinCortesStale = crearContextoExternoEjemplo({
        trafficRestrictions: {
          data: [],
          dataAsOf: null,
          stale: true,
          attribution: 'Ayuntamiento',
        },
      });
      expect(
        servicio.construirResumenUrbanContext(sinCortesStale).traffic,
      ).toBeNull();
    });

    it('tolera campos internos con tipos inesperados sin lanzar excepciones al invocar construirResumenUrbanContext', () => {
      const { prisma } = crearPrismaMock();
      const servicio = new ContextoUrbanoService(crearConfigMock({}), prisma);
      const base = crearContextoExternoEjemplo();
      const malformado = {
        ...base,
        neighbourhood: {
          ...base.neighbourhood,
          data: {
            code: '290670101',
            name: 12345,
            districtCode: '01',
            districtName: 99,
          },
        },
        weather: {
          ...base.weather,
          data: {
            observation: null,
            forecast: {
              ...base.weather.data.forecast,
              skyStateDescription: 404,
            },
            warnings: [],
          },
        },
        trafficRestrictions: {
          ...base.trafficRestrictions,
          data: [
            {
              ...base.trafficRestrictions.data[0],
              affectation: 77,
              restrictionType: null,
              title: null,
              street: null,
              distanceMeters: 'lejos',
            },
          ],
        },
        urbanFeatures: {
          ...base.urbanFeatures,
          data: [
            {
              ...base.urbanFeatures.data[0],
              featureType: 55,
              category: 88,
            },
          ],
        },
      } as unknown as ContextoExternoIncidencia;

      expect(servicio.construirResumenUrbanContext(malformado)).toEqual({
        weather: '24 C, prob. lluvia 40%',
        traffic: '1 corte de trafico cercano',
        mobility: null,
        environment: '1 activo urbano cercano (otro: 1)',
        demography: 14820,
      });
    });
  });

  describe('degradacion silenciosa', () => {
    it.each([
      [
        'timeout',
        vi.fn().mockRejectedValue(new DOMException('Timeout', 'TimeoutError')),
      ],
      [
        'error de red',
        vi.fn().mockRejectedValue(new TypeError('fetch failed')),
      ],
      [
        'HTTP 503',
        vi.fn().mockResolvedValue({ ok: false, status: 503 }),
      ],
      [
        'HTTP 400 fuera de Malaga',
        vi.fn().mockResolvedValue({ ok: false, status: 400 }),
      ],
      [
        'JSON invalido',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: vi.fn().mockRejectedValue(new SyntaxError('Unexpected token')),
        }),
      ],
      [
        'estructura incompleta',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue({ ok: true }),
        }),
      ],
      [
        'neighbourhood.data.name numerico',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue({
            ...crearContextoExternoEjemplo(),
            neighbourhood: {
              ...crearContextoExternoEjemplo().neighbourhood,
              data: {
                code: '290670101',
                name: 12345,
                districtCode: '01',
                districtName: 'Centro',
              },
            },
          }),
        }),
      ],
      [
        'forecast.skyStateDescription numerico',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue({
            ...crearContextoExternoEjemplo(),
            weather: {
              ...crearContextoExternoEjemplo().weather,
              data: {
                ...crearContextoExternoEjemplo().weather.data,
                forecast: {
                  ...crearContextoExternoEjemplo().weather.data.forecast,
                  skyStateDescription: 14,
                },
              },
            },
          }),
        }),
      ],
      [
        'trafficRestrictions con distanceMeters no numerico',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue({
            ...crearContextoExternoEjemplo(),
            trafficRestrictions: {
              ...crearContextoExternoEjemplo().trafficRestrictions,
              data: [
                {
                  ...crearContextoExternoEjemplo().trafficRestrictions.data[0],
                  distanceMeters: '65m',
                },
              ],
            },
          }),
        }),
      ],
      [
        'urbanFeatures con featureType numerico',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue({
            ...crearContextoExternoEjemplo(),
            urbanFeatures: {
              ...crearContextoExternoEjemplo().urbanFeatures,
              data: [
                {
                  ...crearContextoExternoEjemplo().urbanFeatures.data[0],
                  featureType: 99,
                },
              ],
            },
          }),
        }),
      ],
      [
        'population.data.total no numerico',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue({
            ...crearContextoExternoEjemplo(),
            population: {
              ...crearContextoExternoEjemplo().population,
              data: {
                neighbourhoodCode: '290670101',
                year: 2025,
                total: '14820',
                men: null,
                women: null,
              },
            },
          }),
        }),
      ],
    ])(
      'no lanza excepciones ante %s y devuelve la incidencia intacta',
      async (_caso, fetchFallo) => {
        const { prisma, upsert } = crearPrismaMock();
        const servicio = new ContextoUrbanoService(
          crearConfigMock({
            CONTEXT_SERVICE_URL: 'http://context-service:3002',
          }),
          prisma,
          fetchFallo as unknown as FetchContextoUrbano,
        );
        const incidencia = crearIncidenciaEjemplo();

        const resultado = await servicio.registrarEnIncidencia(incidencia);

        expect(resultado).toBe(incidencia);
        expect(upsert).not.toHaveBeenCalled();
        expect(warnSpy).toHaveBeenCalled();
      },
    );

    it('protege registrarEnIncidencia, enriquecerDetalle y consultarParaIncidencia si construirResumenUrbanContext lanza un error inesperado', async () => {
      const payload = crearContextoExternoEjemplo();
      const fetchOk = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue(payload),
      }) as unknown as FetchContextoUrbano;
      const { prisma, upsert } = crearPrismaMock({ snapshot: null });
      const servicio = new ContextoUrbanoService(
        crearConfigMock({
          CONTEXT_SERVICE_URL: 'http://context-service:3002',
        }),
        prisma,
        fetchOk,
      );
      vi.spyOn(servicio, 'construirResumenUrbanContext').mockImplementation(
        () => {
          throw new TypeError('Fallo inesperado al construir resumen');
        },
      );
      const incidencia = crearIncidenciaEjemplo();

      const creada = await servicio.registrarEnIncidencia(incidencia);
      expect(creada).toBe(incidencia);
      expect(upsert).not.toHaveBeenCalled();

      const detalle = await servicio.enriquecerDetalle(incidencia);
      expect(detalle).toEqual({
        ...incidencia,
        urbanContext: null,
        externalContext: payload,
      });

      const consulta = await servicio.consultarParaIncidencia(incidencia, 300);
      expect(consulta).toEqual({
        incidentId: incidencia.id,
        urbanContext: null,
        externalContext: payload,
        available: true,
      });
      expect(warnSpy).toHaveBeenCalled();
    });

    it('no falla la creacion de la incidencia si falla prisma.urbanContext.upsert', async () => {
      const payload = crearContextoExternoEjemplo();
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue(payload),
      }) as unknown as FetchContextoUrbano;
      const { prisma } = crearPrismaMock({
        errorUpsert: new Error('DB timeout'),
      });
      const servicio = new ContextoUrbanoService(
        crearConfigMock({
          CONTEXT_SERVICE_URL: 'http://context-service:3002',
        }),
        prisma,
        fetchMock,
      );
      const incidencia = crearIncidenciaEjemplo();

      const resultado = await servicio.registrarEnIncidencia(incidencia);

      expect(resultado.id).toBe(incidencia.id);
      expect(resultado.urbanContext).not.toBeNull();
      expect(resultado.externalContext).toEqual(payload);
      expect(warnSpy).toHaveBeenCalled();
    });

    it('enriquecerDetalle conserva el snapshot urbanContext persistido aunque context-service este caido', async () => {
      const snapshotGuardado = {
        id: 'ctx-1',
        locationId: '11111111-1111-4111-8111-111111111111',
        weather: '21 C, Despejado',
        traffic: 'Sin cortes de trafico activos en el radio',
        mobility: 'Soho (Centro)',
        environment: '2 activos urbanos cercanos (papel: 2)',
        demography: 8900,
      };
      const fetchCaido = vi
        .fn()
        .mockRejectedValue(
          new Error('ECONNREFUSED'),
        ) as unknown as FetchContextoUrbano;
      const { prisma, findUnique } = crearPrismaMock({
        snapshot: snapshotGuardado,
      });
      const servicio = new ContextoUrbanoService(
        crearConfigMock({
          CONTEXT_SERVICE_URL: 'http://context-service:3002',
        }),
        prisma,
        fetchCaido,
      );
      const incidencia = crearIncidenciaEjemplo();

      const detalle = await servicio.enriquecerDetalle(incidencia);

      expect(findUnique).toHaveBeenCalledWith({
        where: { locationId: incidencia.id },
      });
      expect(detalle.externalContext).toBeNull();
      expect(detalle.urbanContext).toEqual({
        weather: snapshotGuardado.weather,
        traffic: snapshotGuardado.traffic,
        mobility: snapshotGuardado.mobility,
        environment: snapshotGuardado.environment,
        demography: snapshotGuardado.demography,
      });
    });

    it('enriquecerDetalle usa el resumen fresco si no hay snapshot en BD y tolera errores de lectura en BD', async () => {
      const payload = crearContextoExternoEjemplo();
      const fetchOk = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue(payload),
      }) as unknown as FetchContextoUrbano;
      const { prisma } = crearPrismaMock({
        errorFindUnique: new Error('Tabla no disponible'),
      });
      const servicio = new ContextoUrbanoService(
        crearConfigMock({
          CONTEXT_SERVICE_URL: 'http://context-service:3002',
        }),
        prisma,
        fetchOk,
      );
      const incidencia = crearIncidenciaEjemplo();

      const detalle = await servicio.enriquecerDetalle(incidencia);

      expect(detalle.externalContext).toEqual(payload);
      expect(detalle.urbanContext?.mobility).toBe('Centro Historico (Centro)');
      expect(warnSpy).toHaveBeenCalled();
    });

    it('consultarParaIncidencia devuelve available false cuando el servicio esta deshabilitado y no hay snapshot', async () => {
      const { prisma } = crearPrismaMock({ snapshot: null });
      const servicio = new ContextoUrbanoService(
        crearConfigMock({ CONTEXT_SERVICE_ENABLED: 'false' }),
        prisma,
      );
      const incidencia = crearIncidenciaEjemplo();

      await expect(
        servicio.consultarParaIncidencia(incidencia, 500),
      ).resolves.toEqual({
        incidentId: incidencia.id,
        urbanContext: null,
        externalContext: null,
        available: false,
      });
    });
  });
});

describe('IncidentsController con ContextoUrbanoService', () => {
  const civic: UsuarioIncidencias = {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    role: 'civic',
    ciudadanoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  };
  const operador: UsuarioIncidencias = {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    role: 'admin',
    ciudadanoId: null,
  };
  const incidencia = crearIncidenciaEjemplo();
  const payloadContexto = crearContextoExternoEjemplo();
  const resumenContexto: ResumenContextoUrbano = {
    weather: '23.4 C, Intervalos nubosos',
    traffic: 'Sin cortes de trafico activos en el radio',
    mobility: 'Centro Historico (Centro)',
    environment: '3 activos urbanos cercanos (vidrio: 2, fuente: 1)',
    demography: 14820,
  };

  it('expone GET :id/context con los mismos guards y roles que findOne y antes de :id', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      IncidentsController.prototype,
      'consultarContexto',
    )?.value;
    expect(descriptor).toBeDefined();
    expect(Reflect.getMetadata(PATH_METADATA, descriptor)).toBe(':id/context');
    expect(Reflect.getMetadata(METHOD_METADATA, descriptor)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, descriptor)).toEqual([
      JwtAuthGuard,
      AccesoIncidenciasGuard,
    ]);
    expect(Reflect.getMetadata('rolesIncidencias', descriptor)).toEqual([
      'civic',
      'admin',
      'administrative',
      'department',
      'team',
      'technician',
    ]);

    const nombres = Object.getOwnPropertyNames(IncidentsController.prototype);
    expect(nombres.indexOf('consultarContexto')).toBeLessThan(
      nombres.indexOf('findOne'),
    );
  });

  it('enriquece create, findOne y responde en consultarContexto con y sin radius', async () => {
    const enrichedCreate: Incident = {
      ...incidencia,
      urbanContext: resumenContexto,
      externalContext: payloadContexto,
    };
    const enrichedDetail: Incident = {
      ...incidencia,
      urbanContext: resumenContexto,
      externalContext: payloadContexto,
    };
    const incidentsService = {
      create: vi.fn().mockResolvedValue(incidencia),
      findOne: vi.fn().mockResolvedValue(incidencia),
    };
    const fotosService = {
      agregarA: vi.fn().mockImplementation(async (item: Incident) => item),
    };
    const contextoUrbano = {
      registrarEnIncidencia: vi.fn().mockResolvedValue(enrichedCreate),
      enriquecerDetalle: vi.fn().mockResolvedValue(enrichedDetail),
      consultarParaIncidencia: vi.fn().mockResolvedValue({
        incidentId: incidencia.id,
        urbanContext: resumenContexto,
        externalContext: payloadContexto,
        available: true,
      }),
    };

    const controlador = new IncidentsController(
      incidentsService as unknown as IncidentsService,
      fotosService as unknown as FotosIncidenciaService,
      contextoUrbano as unknown as ContextoUrbanoService,
    );
    const setHeader = vi.fn();
    const response = { setHeader } as unknown as Response;

    const creada = await controlador.create(
      {
        title: incidencia.title,
        latitude: incidencia.location.latitude,
        longitude: incidencia.location.longitude,
      },
      response,
      civic,
    );
    expect(setHeader).toHaveBeenCalledWith(
      'Location',
      `/incidents/${incidencia.id}`,
    );
    expect(contextoUrbano.registrarEnIncidencia).toHaveBeenCalledWith(
      incidencia,
    );
    expect(creada).toEqual(enrichedCreate);

    const detalle = await controlador.findOne(incidencia.id, operador);
    expect(fotosService.agregarA).toHaveBeenCalledWith(incidencia);
    expect(contextoUrbano.enriquecerDetalle).toHaveBeenCalledWith(incidencia);
    expect(detalle).toEqual(enrichedDetail);

    const contextoDefault = await controlador.consultarContexto(
      incidencia.id,
      operador,
      undefined,
    );
    expect(incidentsService.findOne).toHaveBeenCalledWith(
      incidencia.id,
      operador,
    );
    expect(contextoUrbano.consultarParaIncidencia).toHaveBeenCalledWith(
      incidencia,
      undefined,
    );
    expect(contextoDefault.available).toBe(true);

    await controlador.consultarContexto(incidencia.id, operador, '500');
    expect(contextoUrbano.consultarParaIncidencia).toHaveBeenCalledWith(
      incidencia,
      500,
    );
  });

  it.each(['9', '2001', 'abc', '12.5', '', '-100'])(
    'rechaza radius invalido (%s) con BadRequestException en GET :id/context',
    async (radioInvalido) => {
      const incidentsService = {
        findOne: vi.fn().mockResolvedValue(incidencia),
      };
      const controlador = new IncidentsController(
        incidentsService as unknown as IncidentsService,
        {} as FotosIncidenciaService,
      );

      await expect(
        controlador.consultarContexto(incidencia.id, operador, radioInvalido),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(incidentsService.findOne).not.toHaveBeenCalled();
    },
  );

  it('devuelve available false en GET :id/context cuando ContextoUrbanoService no esta inyectado', async () => {
    const incidentsService = {
      findOne: vi.fn().mockResolvedValue(incidencia),
    };
    const controlador = new IncidentsController(
      incidentsService as unknown as IncidentsService,
      {} as FotosIncidenciaService,
    );

    await expect(
      controlador.consultarContexto(incidencia.id, operador, '250'),
    ).resolves.toEqual({
      incidentId: incidencia.id,
      urbanContext: null,
      externalContext: null,
      available: false,
    });
    expect(incidentsService.findOne).toHaveBeenCalledWith(
      incidencia.id,
      operador,
    );
  });
});
