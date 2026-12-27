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

function esStringOpcional(valor: unknown): boolean {
  return valor === null || valor === undefined || typeof valor === 'string';
}

function esNumeroFinitoOpcional(valor: unknown): boolean {
  return (
    valor === null ||
    valor === undefined ||
    (typeof valor === 'number' && Number.isFinite(valor))
  );
}

function leerTextoLimpio(valor: unknown): string | null {
  if (typeof valor !== 'string') {
    return null;
  }
  const limpio = valor.trim();
  return limpio.length > 0 ? limpio : null;
}

function leerNumeroFinito(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : null;
}

function esBloqueContexto(valor: unknown): valor is Record<string, unknown> {
  if (!esObjeto(valor)) return false;
  return 'data' in valor && typeof valor.stale === 'boolean';
}

function esBarrioValido(valor: unknown): boolean {
  if (valor === null) return true;
  if (!esObjeto(valor)) return false;
  return (
    typeof valor.name === 'string' &&
    esStringOpcional(valor.districtName) &&
    esStringOpcional(valor.code) &&
    esStringOpcional(valor.districtCode)
  );
}

function esPoblacionValida(valor: unknown): boolean {
  if (valor === null) return true;
  if (!esObjeto(valor)) return false;
  return typeof valor.total === 'number' && Number.isFinite(valor.total);
}

function esObservacionValida(valor: unknown): boolean {
  if (valor === null) return true;
  if (!esObjeto(valor)) return false;
  return (
    esNumeroFinitoOpcional(valor.temperatureC) &&
    esNumeroFinitoOpcional(valor.precipitationMm)
  );
}

function esPrediccionValida(valor: unknown): boolean {
  if (valor === null) return true;
  if (!esObjeto(valor)) return false;
  return (
    esNumeroFinitoOpcional(valor.temperatureC) &&
    esNumeroFinitoOpcional(valor.precipitationMm) &&
    esNumeroFinitoOpcional(valor.precipitationProbPct) &&
    esStringOpcional(valor.skyStateDescription)
  );
}

function esCorteTraficoValido(valor: unknown): boolean {
  if (!esObjeto(valor)) return false;
  return (
    typeof valor.distanceMeters === 'number' &&
    Number.isFinite(valor.distanceMeters) &&
    esStringOpcional(valor.affectation) &&
    esStringOpcional(valor.restrictionType) &&
    esStringOpcional(valor.title) &&
    esStringOpcional(valor.street)
  );
}

function esElementoUrbanoValido(valor: unknown): boolean {
  if (!esObjeto(valor)) return false;
  return (
    typeof valor.featureType === 'string' && typeof valor.category === 'string'
  );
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

  const neighbourhood = valor.neighbourhood;
  const population = valor.population;
  const weather = valor.weather;
  const traffic = valor.trafficRestrictions;
  const features = valor.urbanFeatures;

  if (!esBarrioValido(neighbourhood.data)) {
    return false;
  }
  if (!esPoblacionValida(population.data)) {
    return false;
  }
  if (
    !esObjeto(weather.data) ||
    !esObservacionValida(weather.data.observation) ||
    !esPrediccionValida(weather.data.forecast) ||
    !Array.isArray(weather.data.warnings) ||
    !weather.data.warnings.every((aviso) => esObjeto(aviso))
  ) {
    return false;
  }
  if (
    !Array.isArray(traffic.data) ||
    !traffic.data.every((corte) => esCorteTraficoValido(corte))
  ) {
    return false;
  }
  if (
    !Array.isArray(features.data) ||
    !features.data.every((elemento) => esElementoUrbanoValido(elemento))
  ) {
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
  const temperatura =
    leerNumeroFinito(observation?.temperatureC) ??
    leerNumeroFinito(forecast?.temperatureC);
  if (temperatura !== null) {
    partes.push(`${formatearDecimal(temperatura)} C`);
  }

  const estadoCielo = leerTextoLimpio(forecast?.skyStateDescription);
  if (estadoCielo) {
    partes.push(estadoCielo);
  }

  const precipitacion =
    leerNumeroFinito(observation?.precipitationMm) ??
    leerNumeroFinito(forecast?.precipitationMm);
  const probLluvia = leerNumeroFinito(forecast?.precipitationProbPct);
  if (precipitacion !== null && precipitacion > 0) {
    partes.push(`precipitacion ${formatearDecimal(precipitacion)} mm`);
  } else if (probLluvia !== null && probLluvia > 0) {
    partes.push(`prob. lluvia ${Math.round(probLluvia)}%`);
  }

  const avisosConRiesgo = warnings.filter((aviso) => {
    const nivel = leerTextoLimpio(aviso?.level)?.toLowerCase();
    return nivel !== 'verde' && nivel !== 'green';
  });

  if (avisosConRiesgo.length === 1) {
    partes.push('1 aviso meteorologico activo');
  } else if (avisosConRiesgo.length > 1) {
    partes.push(`${avisosConRiesgo.length} avisos meteorologicos activos`);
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

  const ordenados = [...cortes].sort((a, b) => {
    const distA = leerNumeroFinito(a.distanceMeters) ?? Number.POSITIVE_INFINITY;
    const distB = leerNumeroFinito(b.distanceMeters) ?? Number.POSITIVE_INFINITY;
    return distA - distB;
  });
  const masCercano = ordenados[0];
  const base =
    cortes.length === 1
      ? '1 corte de trafico cercano'
      : `${cortes.length} cortes de trafico cercanos`;
  const detalle =
    leerTextoLimpio(masCercano.affectation) ||
    leerTextoLimpio(masCercano.restrictionType) ||
    leerTextoLimpio(masCercano.title) ||
    leerTextoLimpio(masCercano.street);
  const distanciaFinita = leerNumeroFinito(masCercano.distanceMeters);
  if (distanciaFinita === null) {
    return detalle ? `${base} (mas cercano: ${detalle})` : base;
  }
  const distancia = Math.round(distanciaFinita);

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
    const tipo = (
      leerTextoLimpio(elemento.featureType) ??
      leerTextoLimpio(elemento.category) ??
      'otro'
    ).toLowerCase();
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
    const nombreBarrio = leerTextoLimpio(barrio?.name);
    const nombreDistrito = leerTextoLimpio(barrio?.districtName);
    const mobility = nombreBarrio
      ? nombreDistrito
        ? `${nombreBarrio} (${nombreDistrito})`
        : nombreBarrio
      : null;

    const totalPoblacion = leerNumeroFinito(contexto.population.data?.total);
    const demography =
      totalPoblacion !== null ? Math.trunc(totalPoblacion) : null;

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
    try {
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

      const urbanContext = this.construirResumenSeguro(
        externalContext,
        incidencia.id,
      );
      if (!urbanContext) {
        return incidencia;
      }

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
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error inesperado al enriquecer el contexto urbano de la incidencia ${incidencia.id}: ${motivo}`,
      );
      return incidencia;
    }
  }

  async enriquecerDetalle(incidencia: Incident): Promise<Incident> {
    let persistido: ResumenContextoUrbano | null = null;
    try {
      persistido = await this.leerSnapshotPersistido(incidencia.id);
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
          ? this.construirResumenSeguro(externalContext, incidencia.id)
          : null);

      return {
        ...incidencia,
        urbanContext,
        externalContext,
      };
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error inesperado al enriquecer el detalle de la incidencia ${incidencia.id}: ${motivo}`,
      );
      return {
        ...incidencia,
        urbanContext: persistido,
        externalContext: null,
      };
    }
  }

  async consultarParaIncidencia(
    incidencia: Incident,
    radius?: number,
  ): Promise<RespuestaContextoIncidencia> {
    let persistido: ResumenContextoUrbano | null = null;
    try {
      persistido = await this.leerSnapshotPersistido(incidencia.id);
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
          ? this.construirResumenSeguro(externalContext, incidencia.id)
          : null);

      return {
        incidentId: incidencia.id,
        urbanContext,
        externalContext,
        available: externalContext !== null || urbanContext !== null,
      };
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error inesperado al consultar el contexto urbano de la incidencia ${incidencia.id}: ${motivo}`,
      );
      return {
        incidentId: incidencia.id,
        urbanContext: persistido,
        externalContext: null,
        available: persistido !== null,
      };
    }
  }

  private construirResumenSeguro(
    contexto: ContextoExternoIncidencia,
    incidentId: string,
  ): ResumenContextoUrbano | null {
    try {
      return this.construirResumenUrbanContext(contexto);
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `No se pudo construir el resumen de contexto urbano de la incidencia ${incidentId}: ${motivo}`,
      );
      return null;
    }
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
