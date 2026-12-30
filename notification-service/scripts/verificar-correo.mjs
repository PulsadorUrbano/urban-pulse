// Comprueba el envío de correos compilado con un Mailpit temporal en Docker.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import { promisify } from 'node:util';
import { CorreoService, ErrorEnvioCorreo } from '../dist/correo/correo.service.js';

const ejecutar = promisify(execFile);
const docker = async (...argumentos) => (await ejecutar('docker', argumentos)).stdout.trim();
const contenedor = `notificaciones-correo-${randomUUID().slice(0, 8)}`;
const TITULO = `Farola <b>rota</b> & 'luz' en plaza`;
const PERSONAS = ['personal', 'tecnico', 'ciudadano'].map((nombre) => `${nombre}@ciudad.example`);

try {
  await docker(
    ...['run', '--detach', '--rm', '--name', contenedor],
    ...['--publish', '127.0.0.1::1025', '--publish', '127.0.0.1::8025'],
    ...['--env', 'MP_DISABLE_VERSION_CHECK=true', 'axllent/mailpit:v1.35'],
  );
  const puerto = async (interno) => (await docker('port', contenedor, interno)).split(':').pop();
  const api = `http://127.0.0.1:${await puerto('8025')}`;
  const consultar = async (ruta) => (await fetch(`${api}/api/v1/${ruta}`)).json();
  const limite = Date.now() + 30_000;
  while (!(await fetch(`${api}/readyz`).then((respuesta) => respuesta.ok, () => false))) {
    if (Date.now() > limite) throw new Error('Mailpit no está disponible.');
    await esperar(100);
  }

  const configuracion = {
    habilitado: true,
    url: `smtp://127.0.0.1:${await puerto('1025')}`,
    remitente: 'Urban Pulse <avisos@urbanpulse.example>',
  };
  const correo = new CorreoService(configuracion);

  const envios = [
    ['creada', PERSONAS[0], 'Nueva incidencia'],
    ['asignada', PERSONAS[1], 'Incidencia asignada'],
    ['resuelta', PERSONAS[2], 'Incidencia resuelta'],
  ];
  for (const [tipo, email, asunto] of envios) {
    const identificador = await correo.enviar(tipo, TITULO, email);
    const { messages } = await consultar(`search?query=${encodeURIComponent(`to:${email}`)}`);
    assert.equal(messages.length, 1);
    const mensaje = await consultar(`message/${messages[0].ID}`);
    assert.equal(`<${mensaje.MessageID}>`, identificador);
    assert.deepEqual(mensaje.To.map(({ Address }) => Address), [email]);
    assert.deepEqual([...mensaje.Cc, ...mensaje.Bcc], []);
    assert.equal(mensaje.From.Address, 'avisos@urbanpulse.example');
    assert.equal(mensaje.Subject, `${asunto}: «${TITULO}»`);
    assert.ok(mensaje.Text.includes(`«${TITULO}»`));
    assert.ok(mensaje.HTML.includes('Farola &lt;b&gt;rota&lt;/b&gt; &amp; &#39;luz&#39; en plaza'));
    const original = await (await fetch(`${api}/api/v1/message/${messages[0].ID}/raw`)).text();
    assert.ok(PERSONAS.every((otra) => otra === email || !original.includes(otra)));
    console.log(`Correcto: incidencia ${tipo}, a una sola persona y con el título escapado`);
  }

  await correo.enviar('creada', 'Título\r\nBcc: intruso@ciudad.example', PERSONAS[0]);
  const intrusos = await consultar(`search?query=${encodeURIComponent('to:intruso@ciudad.example')}`);
  const copias = await consultar(`search?query=${encodeURIComponent('bcc:intruso@ciudad.example')}`);
  assert.equal(intrusos.messages.length + copias.messages.length, 0);
  console.log('Correcto: un título con saltos de línea no añade destinatarios');

  const { total } = await consultar('messages');
  const rechaza = (servicio, email, codigo) =>
    assert.rejects(servicio.enviar('creada', TITULO, email), (error) => {
      assert.ok(error instanceof ErrorEnvioCorreo);
      assert.ok(!error.message.includes('ciudad.example'));
      if (codigo) assert.equal(error.codigo, codigo);
      return true;
    });
  await rechaza(correo, PERSONAS.join(', '), 'EMAXRECIPIENTS');
  await rechaza(correo, 'no-es-una-direccion', 'EENVELOPE');
  const { port } = new URL(configuracion.url);
  await rechaza(
    new CorreoService({ ...configuracion, url: `smtp://usuario:prueba@127.0.0.1:${port}` }),
    PERSONAS[0],
  );
  const apagado = new CorreoService({ ...configuracion, habilitado: false });
  assert.equal(await apagado.enviar('creada', TITULO, PERSONAS[0]), null);
  assert.equal((await consultar('messages')).total, total);
  console.log('Correcto: no envía a varias personas, a direcciones inválidas, sin cifrar las credenciales ni apagado');

  await docker('stop', '--time', '1', contenedor);
  await rechaza(correo, PERSONAS[0]);
  console.log('Correcto: con el servidor caído, el error no revela la dirección');
  console.log('Verificación completada.');
} finally {
  await docker('stop', '--time', '1', contenedor).catch(() => undefined);
}
