import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import { ListarIncidenciasPipe } from '../listar-incidencias.pipe.js';
import type {
  ConsultaMapaIncidencias,
  LimitesMapa,
} from '../types/mapa-incidencias.js';

@Injectable()
export class MapaIncidenciasPipe implements PipeTransform<
  unknown,
  Promise<ConsultaMapaIncidencias>
> {
  async transform(valor: unknown): Promise<ConsultaMapaIncidencias> {
    if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
      throw new BadRequestException('La consulta del mapa no es válida');
    }
    const consulta = valor as Record<string, unknown>;
    if (
      Object.keys(consulta).some(
        (campo) =>
          ![
            'bbox',
            'zoom',
            'limit',
            'status',
            'priority',
            'categoryId',
            'from',
            'to',
          ].includes(campo),
      )
    ) {
      throw new BadRequestException(
        'La consulta contiene parámetros no permitidos',
      );
    }
    if (typeof consulta.bbox !== 'string' || consulta.bbox.length > 200) {
      throw new BadRequestException(
        'bbox debe contener minLon,minLat,maxLon,maxLat',
      );
    }
    const componentes = consulta.bbox.split(',');
    const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
    if (
      componentes.length !== 4 ||
      componentes.some((parte) => !decimal.test(parte.trim()))
    ) {
      throw new BadRequestException(
        'bbox debe contener cuatro coordenadas numéricas',
      );
    }
    const bbox = componentes.map(Number) as LimitesMapa;
    const [minLon, minLat, maxLon, maxLat] = bbox;
    if (
      !bbox.every(Number.isFinite) ||
      minLon < -180 ||
      maxLon > 180 ||
      minLat < -90 ||
      maxLat > 90 ||
      minLon >= maxLon ||
      minLat >= maxLat
    ) {
      throw new BadRequestException(
        'bbox está fuera de rango o sus límites están invertidos',
      );
    }
    if (
      typeof consulta.zoom !== 'string' ||
      !/^\d+(?:\.\d+)?$/.test(consulta.zoom) ||
      !Number.isFinite(Number(consulta.zoom)) ||
      Number(consulta.zoom) > 22
    ) {
      throw new BadRequestException('zoom debe ser un número entre 0 y 22');
    }
    if (
      consulta.limit !== undefined &&
      (typeof consulta.limit !== 'string' ||
        !/^[1-9]\d*$/.test(consulta.limit) ||
        Number(consulta.limit) > 1000)
    ) {
      throw new BadRequestException('limit debe ser un entero entre 1 y 1000');
    }
    const {
      bbox: _bbox,
      zoom: _zoom,
      limit: _limit,
      ...entradaFiltros
    } = consulta;
    const {
      civicId: _civicId,
      limit: _limiteListado,
      cursor: _cursor,
      ...filtros
    } = await new ListarIncidenciasPipe().transform(entradaFiltros);
    return {
      bbox,
      zoom: Number(consulta.zoom),
      limit: Number(consulta.limit ?? 500),
      filtros,
    };
  }
}
