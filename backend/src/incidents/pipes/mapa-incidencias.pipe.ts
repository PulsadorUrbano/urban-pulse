import {
  BadRequestException,
  Injectable,
  ParseUUIDPipe,
  type PipeTransform,
} from '@nestjs/common';
import { ListarIncidenciasPipe } from '../listar-incidencias.pipe.js';
import { IncidentStatus } from '../../generated/prisma/enums.js';
import type {
  ConsultaMapaIncidencias,
  LimitesMapa,
} from '../types/mapa-incidencias.js';

@Injectable()
export class MapaIncidenciasPipe implements PipeTransform<
  unknown,
  Promise<ConsultaMapaIncidencias>
> {
  private readonly validadorCategoria = new ParseUUIDPipe({
    exceptionFactory: () =>
      new BadRequestException('categoryIds debe contener UUID válidos'),
  });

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
            'statuses',
            'categoryIds',
            'since',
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
    for (const [simple, multiple] of [
      ['status', 'statuses'],
      ['categoryId', 'categoryIds'],
      ['from', 'since'],
    ]) {
      if (simple in consulta && multiple in consulta) {
        throw new BadRequestException(
          `${simple} y ${multiple} no se pueden combinar`,
        );
      }
    }
    let statuses: IncidentStatus[] | undefined;
    if ('statuses' in consulta) {
      const estados = this.validarLista(consulta.statuses, 'statuses', 8);
      if (
        !estados.every((estado) =>
          Object.values(IncidentStatus).includes(estado as IncidentStatus),
        )
      ) {
        throw new BadRequestException('statuses contiene estados no válidos');
      }
      statuses = estados as IncidentStatus[];
    }
    let categoryIds: string[] | undefined;
    if ('categoryIds' in consulta) {
      categoryIds = this.validarLista(consulta.categoryIds, 'categoryIds', 100);
      for (const categoria of categoryIds) {
        await this.validadorCategoria.transform(categoria, {
          type: 'query',
          data: 'categoryIds',
        });
      }
    }
    const since =
      'since' in consulta ? this.validarInstante(consulta.since) : undefined;
    const {
      bbox: _bbox,
      zoom: _zoom,
      limit: _limit,
      statuses: _statuses,
      categoryIds: _categoryIds,
      since: _since,
      ...entradaFiltros
    } = consulta;
    const {
      civicId: _civicId,
      limit: _limiteListado,
      cursor: _cursor,
      ...filtros
    } = await new ListarIncidenciasPipe().transform(entradaFiltros);
    if (since && filtros.to) {
      const fin = new Date(`${filtros.to}T00:00:00.000Z`);
      fin.setUTCDate(fin.getUTCDate() + 1);
      if (new Date(since) >= fin) {
        throw new BadRequestException('since debe ser anterior al final de to');
      }
    }
    return {
      bbox,
      zoom: Number(consulta.zoom),
      limit: Number(consulta.limit ?? 500),
      filtros,
      ...(statuses ? { statuses } : {}),
      ...(categoryIds ? { categoryIds } : {}),
      ...(since ? { since } : {}),
    };
  }

  private validarLista(
    valor: unknown,
    campo: string,
    maximo: number,
  ): string[] {
    if (typeof valor !== 'string' || valor.length > maximo * 37) {
      throw new BadRequestException(`${campo} debe ser una lista CSV válida`);
    }
    const elementos = (
      campo === 'categoryIds' ? valor.toLowerCase() : valor
    ).split(',');
    if (
      elementos.length > maximo ||
      elementos.some((elemento) => elemento === '') ||
      new Set(elementos).size !== elementos.length
    ) {
      throw new BadRequestException(
        `${campo} debe contener entre 1 y ${maximo} valores únicos`,
      );
    }
    return elementos;
  }

  private validarInstante(valor: unknown): string {
    if (
      typeof valor !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(valor)
    ) {
      throw new BadRequestException(
        'since debe ser un instante ISO UTC válido',
      );
    }
    const fecha = new Date(valor);
    if (!Number.isFinite(fecha.getTime()) || fecha.toISOString() !== valor) {
      throw new BadRequestException(
        'since debe ser un instante ISO UTC válido',
      );
    }
    return valor;
  }
}
