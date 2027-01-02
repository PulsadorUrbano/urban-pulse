import { describe, expect, it } from 'vitest';
import { prepararTexto } from '../../src/correo/textos.js';

describe('Textos de los correos', () => {
  it.each([
    ['creada', 'Nueva incidencia: «Farola rota»', 'Se ha registrado una nueva incidencia: «Farola rota».'],
    ['asignada', 'Incidencia asignada: «Farola rota»', 'Se te ha asignado la incidencia «Farola rota».'],
    ['resuelta', 'Incidencia resuelta: «Farola rota»', 'La incidencia «Farola rota» que comunicaste se ha resuelto.'],
  ] as const)('prepara el aviso de incidencia %s', (tipo, asunto, mensaje) => {
    const correo = prepararTexto(tipo, 'Farola rota');
    expect(correo.asunto).toBe(asunto);
    expect(correo.texto).toContain(mensaje);
    expect(correo.mensaje).toBe(mensaje);
    expect(asunto.startsWith(`${correo.tema}: `)).toBe(true);
    expect(correo.html).toContain('«<strong>Farola rota</strong>»');
  });

  it('escapa el título solo en el HTML', () => {
    const titulo = `<a href="x">Luz & 'agua'</a>`;
    const { asunto, texto, html } = prepararTexto('creada', titulo);
    expect(html).toContain('&lt;a href=&quot;x&quot;&gt;Luz &amp; &#39;agua&#39;&lt;/a&gt;');
    expect(html).not.toContain('<a');
    expect(asunto).toContain(titulo);
    expect(texto).toContain(titulo);
  });
});
