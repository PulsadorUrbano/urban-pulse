import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Incident } from '../incident.js';
import type {
  ContextoExternoIncidencia,
  CorteTraficoContextoExterno,
  ElementoUrbanoContextoExterno,
  MeteorologiaContextoExterno,
  RespuestaContextoIncidencia,
  ResumenContextoUrbano,
} from '../types/contexto-urbano.js';

export const CONTEXTO_URBANO_FETCH = 'CONTEXTO_URBANO_FETCH';
export type FetchContextoUrbano = typeof fetch;

const TIMEOUT_POR_DEFECTO_MS = 1500;
const TIMEOUT_MINIMO_MS = 100;
const TIMEOUT_MAXIMO_MS = 10000;
const RADIO_POR_DEFECTO_METROS = 250;
const RADIO_MINIMO_METROS = 10;
const RADIO_MAXIMO_METROS = 2000;

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function esBloqueContexto(valor: unknown): boolean {
  if (!esObjeto(valor)) return false;
  return 'data' in valor && typeof valor.stale === 'boolean';
}

function esContextoExternoValido(
  valor: unknown,
): valor is ContextoExternoIncidencia {
  if (!esObjeto(valor)) return false;
  if (
    !esBloqueContexto(valor.neighbourhood) ||
    !esBloqueContexto(valor.population) ||
    !esBloqueContexto(valor.weather) ||
    !esBloqueContexto(valor.trafficRestrictions) ||
    !esBloqueContexto(valor.urbanFeatures)
  ) {
    return false;
  }

  const weather = valor.weather as Record<string, unknown>;
  const traffic = valor.trafficRestrictions as Record<string, unknown>;
  const features = valor.urbanFeatures as Record<string, unknown>;

  if (!esObjeto(weather.data) || !Array.isArray(weather.data.warnings)) {
    return false;
  }
  if (!Array.isArray(traffic.data) || !Array.isArray(features.data)) {
    return false;
  }
  return true;
}

function formatearDecimal(valor: number): string {
  return String(Number(valor.toFixed(1)));
}

function resumirMeteorologia(
  datos: MeteorologiaContextoExterno,
): string | null {
  const { observation, forecast, warnings } = datos;
  if (!observation && !forecast && warnings.length === 0) {
    return null;
  }

  const partes: string[] = [];
  const temperatura = observation?.temperatureC ?? forecast?.temperatureC;
  if (typeof temperatura === 'number' && Number.isFinite(temperatura)) {
    partes.push(`${formatearDecimal(temperatura)} C`);
  }

  const estadoCielo = forecast?.skyStateDescription?.trim();
  if (estadoCielo) {
    partes.push(estadoCielo);
  }

  const precipitacion =
    observation?.precipitationMm ?? forecast?.precipitationMm;
  if (
    typeof precipitacion === 'number' &&
    Number.isFinite(precipitacion) &&
    precipitacion > 0
  ) {
    partes.push(`precipitacion ${formatearDecimal(precipitacion)} mm`);
  } else if (
    typeof forecast?.precipitationProbPct === 'number' &&
    Number.isFinite(forecast.precipitationProbPct) &&
    forecast.precipitationProbPct > 0
  ) {
    partes.push(`prob. lluvia ${Math.round(forecast.precipitationProbPct)}%`);
  }

  if (warnings.length === 1) {
    partes.push('1 aviso meteorologico activo');
  } else if (warnings.length > 1) {
    partes.push(`${warnings.length} avisos meteorologicos activos`);
  }

  return partes.length > 0 ? partes.join(', ') : null;
}

function resumirTrafico(
  cortes: readonly CorteTraficoContextoExterno[],
  stale: boolean,
): string | null {
  if (cortes.length === 0) {
    return stale ? null : 'Sin cortes de trafico activos en el radio';
  }

  const ordenados = [...cortes].sort(
    (a, b) => a.distanceMeters - b.distanceMeters,
  );
  const masCercano = ordenados[0];
  const base =
    cortes.length === 1
      ? '1 corte de trafico cercano'
      : `${cortes.length} cortes de trafico cercanos`;
  const detalle =
    masCercano.affectation?.trim() ||
    masCercano.restrictionType?.trim() ||
    masCercano.title?.trim() ||
    masCercano.street?.trim();
  const distancia = Math.round(masCercano.distanceMeters);

  return detalle
    ? `${base} (mas cercano: ${detalle} a ${distancia} m)`
    : `${base} (mas cercano a ${distancia} m)`;
}

function resumirEntorno(
  elementos: readonly ElementoUrbanoContextoExterno[],
): string | null {
  if (elementos.length === 0) {
    return null;
  }

  const conteos = new Map<string, number>();
  for (const elemento of elementos) {
    const tipo = (elemento.featureType || elemento.category || 'otro')
      .trim()
      .toLowerCase();
    const clave = tipo || 'otro';
    conteos.set(clave, (conteos.get(clave) ?? 0) + 1);
  }

  const desglose = [...conteos.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .map(([tipo, cantidad]) => `${tipo}: ${cantidad}`)
    .join(', ');

  const encabezado =
    elementos.length === 1
      ? '1 activo urbano cercano'
      : `${elementos.length} activos urbanos cercanos`;

  return `${encabezado} (${desglose})`;
}

@Injectable()
export class ContextoUrbanoService {
  private readonly logger = new Logger(ContextoUrbanoService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(CONTEXTO_URBANO_FETCH)
    private readonly fetchFn?: FetchContextoUrbano,
  ) {}

  estaHabilitado(): boolean {
    const rawEnabled = this.config.get<string | boolean>(
      'CONTEXT_SERVICE_ENABLED',
    );
    if (rawEnabled === false) {
      return false;
    }
    if (typeof rawEnabled === 'string') {
      const normalizado = rawEnabled.trim().toLowerCase();
      if (normalizado === 'false' || normalizado === '0') {
        return false;
      }
    }
    return this.obtenerUrlBase().length > 0;
  }

  async consultarContexto(
    lat: number,
    lon: number,
    at: string | Date,
    radius?: number,
  ): Promise<ContextoExternoIncidencia | null> {
    if (!this.estaHabilitado()) {
      return null;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      this.logger.warn(
        'Coordenadas invalidas al consultar el servicio de contexto urbano.',
      );
      return null;
    }

    const baseUrl = this.obtenerUrlBase();
    const radio = radius ?? this.obtenerRadioPorDefecto();
    const fechaIso =
      at instanceof Date
        ? Number.isNaN(at.getTime())
          ? new Date().toISOString()
          : at.toISOString()
        : at;

    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      at: fechaIso,
      radius: String(radio),
    });
    const url = `${baseUrl}/v1/context?${params.toString()}`;
    const timeoutMs = this.obtenerTimeoutMs();
    const fetcher = this.fetchFn ?? globalThis.fetch;

    try {
      const respuesta = await fetcher(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!respuesta.ok) {
        this.logger.warn(
          `El servicio de contexto urbano respondio con estado HTTP ${respuesta.status}.`,
        );
        return null;
      }

      const cuerpo: unknown = await respuesta.json();
      if (!esContextoExternoValido(cuerpo)) {
        this.logger.warn(
          'La respuesta del servicio de contexto urbano no tiene una estructura valida.',
        );
        return null;
      }

      return cuerpo;
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `No se pudo consultar el servicio de contexto urbano: ${motivo}`,
      );
      return null;
    }
  }

  construirResumenUrbanContext(
    contexto: ContextoExternoIncidencia,
  ): ResumenContextoUrbano {
    const barrio = contexto.neighbourhood.data;
    const nombreBarrio = barrio?.name?.trim() || null;
    const nombreDistrito = barrio?.districtName?.trim() || null;
    const mobility = nombreBarrio
      ? nombreDistrito
        ? `${nombreBarrio} (${nombreDistrito})`
        : nombreBarrio
      : null;

    const totalPoblacion = contexto.population.data?.total;
    const demography =
      typeof totalPoblacion === 'number' && Number.isFinite(totalPoblacion)
        ? Math.trunc(totalPoblacion)
        : null;

    return {
      weather: resumirMeteorologia(contexto.weather.data),
      traffic: resumirTrafico(
        contexto.trafficRestrictions.data,
        contexto.trafficRestrictions.stale,
      ),
      mobility,
      environment: resumirEntorno(contexto.urbanFeatures.data),
      demography,
    };
  }

  async registrarEnIncidencia(incidencia: Incident): Promise<Incident> {
    if (!this.estaHabilitado()) {
      return incidencia;
    }
    const ubicacion = incidencia.location as Incident['location'] | undefined;
    if (!ubicacion) {
      return incidencia;
    }

    const externalContext = await this.consultarContexto(
      ubicacion.latitude,
      ubicacion.longitude,
      incidencia.createdAt,
    );
    if (!externalContext) {
      return incidencia;
    }

    const urbanContext = this.construirResumenUrbanContext(externalContext);
    try {
      const modeloUrbanContext = this.prisma.urbanContext as
        | PrismaService['urbanContext']
        | undefined;
      if (modeloUrbanContext) {
        await modeloUrbanContext.upsert({
          where: { locationId: incidencia.id },
          create: {
            locationId: incidencia.id,
            ...urbanContext,
          },
          update: {
            ...urbanContext,
          },
        });
      }
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `No se pudo persistir el contexto urbano de la incidencia ${incidencia.id}: ${motivo}`,
      );
    }

    return {
      ...incidencia,
      urbanContext,
      externalContext,
    };
  }

  async enriquecerDetalle(incidencia: Incident): Promise<Incident> {
    const persistido = await this.leerSnapshotPersistido(incidencia.id);
    const ubicacion = incidencia.location as Incident['location'] | undefined;
    const externalContext = ubicacion
      ? await this.consultarContexto(
          ubicacion.latitude,
          ubicacion.longitude,
          incidencia.createdAt,
        )
      : null;

    const urbanContext =
      persistido ??
      (externalContext
        ? this.construirResumenUrbanContext(externalContext)
        : null);

    return {
      ...incidencia,
      urbanContext,
      externalContext,
    };
  }

  async consultarParaIncidencia(
    incidencia: Incident,
    radius?: number,
  ): Promise<RespuestaContextoIncidencia> {
    const persistido = await this.leerSnapshotPersistido(incidencia.id);
    const ubicacion = incidencia.location as Incident['location'] | undefined;
    const externalContext = ubicacion
      ? await this.consultarContexto(
          ubicacion.latitude,
          ubicacion.longitude,
          incidencia.createdAt,
          radius,
        )
      : null;

    const urbanContext =
      persistido ??
      (externalContext
        ? this.construirResumenUrbanContext(externalContext)
        : null);

    return {
      incidentId: incidencia.id,
      urbanContext,
      externalContext,
      available: externalContext !== null || urbanContext !== null,
    };
  }

  private async leerSnapshotPersistido(
    incidentId: string,
  ): Promise<ResumenContextoUrbano | null> {
    try {
      const modeloUrbanContext = this.prisma.urbanContext as
        | PrismaService['urbanContext']
        | undefined;
      if (!modeloUrbanContext) {
        return null;
      }
      const fila = await modeloUrbanContext.findUnique({
        where: { locationId: incidentId },
      });
      if (!fila) {
        return null;
      }
      return {
        weather: fila.weather,
        traffic: fila.traffic,
        mobility: fila.mobility,
        environment: fila.environment,
        demography: fila.demography,
      };
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `No se pudo leer el contexto urbano persistido de la incidencia ${incidentId}: ${motivo}`,
      );
      return null;
    }
  }

  private obtenerUrlBase(): string {
    const url = this.config.get<string>('CONTEXT_SERVICE_URL');
    if (typeof url !== 'string') {
      return '';
    }
    return url.trim().replace(/\/+$/, '');
  }

  private obtenerTimeoutMs(): number {
    const valor = this.config.get<string | number>(
      'CONTEXT_SERVICE_TIMEOUT_MS',
    );
    const parsed =
      typeof valor === 'number'
        ? valor
        : typeof valor === 'string' && valor.trim().length > 0
          ? Number(valor.trim())
          : Number.NaN;
    if (!Number.isFinite(parsed)) {
      return TIMEOUT_POR_DEFECTO_MS;
    }
    return Math.min(
      TIMEOUT_MAXIMO_MS,
      Math.max(TIMEOUT_MINIMO_MS, Math.trunc(parsed)),
    );
  }

  private obtenerRadioPorDefecto(): number {
    const valor = this.config.get<string | number>(
      'CONTEXT_SERVICE_DEFAULT_RADIUS',
    );
    const parsed =
      typeof valor === 'number'
        ? valor
        : typeof valor === 'string' && valor.trim().length > 0
          ? Number(valor.trim())
          : Number.NaN;
    if (!Number.isFinite(parsed)) {
      return RADIO_POR_DEFECTO_METROS;
    }
    return Math.min(
      RADIO_MAXIMO_METROS,
      Math.max(RADIO_MINIMO_METROS, Math.trunc(parsed)),
    );
  }
}
