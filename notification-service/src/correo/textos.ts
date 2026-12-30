import type { TipoAviso } from '../generated/prisma/client.js';

export interface TextoAviso {
  /** Asunto y mensaje sueltos, para el push. */
  readonly tema: string;
  readonly mensaje: string;
  readonly asunto: string;
  readonly texto: string;
  readonly html: string;
}

interface Plantilla {
  readonly asunto: string;
  readonly mensaje: (titulo: string) => string;
  readonly cierre: string;
}

const PLANTILLAS: Record<TipoAviso, Plantilla> = {
  creada: {
    asunto: 'Nueva incidencia',
    mensaje: (titulo) => `Se ha registrado una nueva incidencia: «${titulo}».`,
    cierre: 'Puedes consultarla en el panel de Urban Pulse.',
  },
  asignada: {
    asunto: 'Incidencia asignada',
    mensaje: (titulo) => `Se te ha asignado la incidencia «${titulo}».`,
    cierre: 'Puedes consultarla en el panel de Urban Pulse.',
  },
  resuelta: {
    asunto: 'Incidencia resuelta',
    mensaje: (titulo) => `La incidencia «${titulo}» que comunicaste se ha resuelto.`,
    cierre: 'Gracias por ayudar a mejorar tu ciudad.',
  },
};

export function prepararTexto(tipo: TipoAviso, titulo: string): TextoAviso {
  const { asunto, mensaje, cierre } = PLANTILLAS[tipo];
  return {
    tema: asunto,
    mensaje: mensaje(titulo),
    asunto: `${asunto}: «${titulo}»`,
    texto: `${mensaje(titulo)}\n\n${cierre}\n\nUrban Pulse`,
    // Los programas de correo ignoran a menudo las hojas de estilo: se usan estilos en línea.
    html: `<!doctype html>
<html lang="es">
  <body style="margin: 0; padding: 24px; font-family: Arial, sans-serif; font-size: 16px; line-height: 1.5;">
    <p>${mensaje(`<strong>${escaparHtml(titulo)}</strong>`)}</p>
    <p>${cierre}</p>
    <p>Urban Pulse</p>
  </body>
</html>`,
  };
}

/** El título lo escribe un usuario: sin escapar, podría añadir enlaces o imágenes al correo. */
function escaparHtml(valor: string): string {
  return valor
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
