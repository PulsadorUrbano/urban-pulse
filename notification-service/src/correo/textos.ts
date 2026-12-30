/** Mismos nombres que el tipo de aviso de la base de notificaciones (#312). */
export type TipoAviso = 'creada' | 'asignada' | 'resuelta';

export interface TextoCorreo {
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

export function prepararTexto(tipo: TipoAviso, titulo: string): TextoCorreo {
  const { asunto, mensaje, cierre } = PLANTILLAS[tipo];
  return {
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
