import { describe, expect, it } from 'vitest';
import { ErrorConfiguracion, validarEntorno } from '../../src/configuracion/entorno.js';

const databaseUrl = 'postgresql://notifications:prueba@localhost:5435/notifications_test';
const backend = {
  NOTIFICATIONS_BACKEND_URL: 'http://backend:3000',
  NOTIFICATIONS_INTERNAL_TOKEN: 'a'.repeat(43),
};

describe('Configuración del entorno', () => {
  it('usa el puerto 3003 por defecto', () => {
    expect(validarEntorno({ NOTIFICATIONS_DATABASE_URL: databaseUrl })).toEqual({
      puerto: 3003,
      databaseUrl,
      consumo: { habilitado: false, url: '' },
      correo: { habilitado: false, url: '', remitente: '' },
      push: { habilitado: false },
      backend: { url: '', token: '' },
    });
  });

  it('acepta un puerto propio', () => {
    expect(validarEntorno({ PORT: '4500', NOTIFICATIONS_DATABASE_URL: databaseUrl }).puerto).toBe(4500);
  });

  it.each(['', '0', '65536', '3003.5', '-1', 'abc'])('rechaza el puerto "%s"', (PORT) => {
    expect(() => validarEntorno({ PORT, NOTIFICATIONS_DATABASE_URL: databaseUrl })).toThrow('PORT');
  });

  it.each([
    undefined,
    '',
    'no-es-una-url',
    'mysql://usuario:clave@localhost/base',
    'postgresql://localhost/base',
    'postgresql://usuario:clave@localhost',
  ])('rechaza la base "%s"', (url) => {
    expect(() => validarEntorno({ NOTIFICATIONS_DATABASE_URL: url })).toThrow(ErrorConfiguracion);
  });

  describe('consumidor', () => {
    const rabbitUrl = 'amqp://notifications:prueba@localhost:5672/audit';
    const validar = (NOTIFICATIONS_CONSUMER_ENABLED: string, NOTIFICATIONS_RABBITMQ_URL?: string) =>
      validarEntorno({
        NOTIFICATIONS_DATABASE_URL: databaseUrl,
        NOTIFICATIONS_PUSH_ENABLED: 'true',
        ...backend,
        NOTIFICATIONS_CONSUMER_ENABLED,
        NOTIFICATIONS_RABBITMQ_URL,
      }).consumo;

    it('se activa con una URL AMQP completa', () => {
      expect(validar('true', rabbitUrl)).toEqual({ habilitado: true, url: rabbitUrl });
    });

    it.each(['', 'false'])('no exige la URL con el valor "%s"', (valor) => {
      expect(validar(valor).habilitado).toBe(false);
    });

    it.each(['1', 'TRUE', 'si'])('rechaza el valor "%s"', (valor) => {
      expect(() => validar(valor, rabbitUrl)).toThrow('NOTIFICATIONS_CONSUMER_ENABLED');
    });

    it.each([
      undefined,
      '',
      'http://usuario:clave@localhost/audit',
      'amqp://localhost/audit',
      'amqp://usuario:clave@localhost',
    ])('activado, rechaza la URL "%s"', (url) => {
      expect(() => validar('true', url)).toThrow(ErrorConfiguracion);
    });

    it('no se puede activar sin ningún canal', () => {
      expect(() =>
        validarEntorno({
          NOTIFICATIONS_DATABASE_URL: databaseUrl,
          NOTIFICATIONS_CONSUMER_ENABLED: 'true',
          NOTIFICATIONS_RABBITMQ_URL: rabbitUrl,
        }),
      ).toThrow('NOTIFICATIONS_EMAIL_ENABLED o NOTIFICATIONS_PUSH_ENABLED');
    });

    it('no muestra la URL recibida en el error', () => {
      expect(() => validar('true', 'http://usuario:secreto@localhost/audit')).toThrow(
        /^(?!.*secreto)/,
      );
    });
  });

  it('no muestra la URL recibida en el error', () => {
    expect(() =>
      validarEntorno({ NOTIFICATIONS_DATABASE_URL: 'mysql://usuario:secreto@localhost/base' }),
    ).toThrow(/^(?!.*secreto)/);
  });
});

describe('Configuración del correo', () => {
  const entornoCorreo = {
    NOTIFICATIONS_DATABASE_URL: databaseUrl,
    ...backend,
    NOTIFICATIONS_EMAIL_ENABLED: 'true',
    NOTIFICATIONS_SMTP_URL: 'smtp://localhost:1025',
    NOTIFICATIONS_EMAIL_FROM: 'Urban Pulse <avisos@urbanpulse.example>',
  };

  it('acepta el canal activo con servidor y remitente', () => {
    expect(validarEntorno(entornoCorreo).correo).toEqual({
      habilitado: true,
      url: 'smtp://localhost:1025',
      remitente: 'Urban Pulse <avisos@urbanpulse.example>',
    });
  });

  it('acepta credenciales y un remitente sin nombre', () => {
    const entorno = {
      ...entornoCorreo,
      NOTIFICATIONS_SMTP_URL: 'smtps://usuario:prueba@localhost:465',
      NOTIFICATIONS_EMAIL_FROM: 'avisos@urbanpulse.example',
    };
    expect(validarEntorno(entorno).correo.habilitado).toBe(true);
  });

  it('no exige servidor ni remitente con el canal apagado', () => {
    const entorno = { NOTIFICATIONS_DATABASE_URL: databaseUrl, NOTIFICATIONS_EMAIL_ENABLED: 'false' };
    expect(validarEntorno(entorno).correo.habilitado).toBe(false);
  });

  it('rechaza un interruptor que no sea true o false', () => {
    expect(() => validarEntorno({ ...entornoCorreo, NOTIFICATIONS_EMAIL_ENABLED: 'si' })).toThrow(
      'NOTIFICATIONS_EMAIL_ENABLED',
    );
  });

  it.each([undefined, '', 'localhost:1025', 'http://localhost', 'smtp://', 'smtp://usuario@localhost'])(
    'rechaza el servidor "%s"',
    (url) => {
      expect(() => validarEntorno({ ...entornoCorreo, NOTIFICATIONS_SMTP_URL: url })).toThrow(
        'NOTIFICATIONS_SMTP_URL',
      );
    },
  );

  it.each([undefined, '', 'Urban Pulse', 'uno@urbanpulse.example, dos@urbanpulse.example', 'A\nB <a@b.example>'])(
    'rechaza el remitente "%s"',
    (remitente) => {
      expect(() => validarEntorno({ ...entornoCorreo, NOTIFICATIONS_EMAIL_FROM: remitente })).toThrow(
        'NOTIFICATIONS_EMAIL_FROM',
      );
    },
  );

  it('no muestra las credenciales en el error', () => {
    const entorno = { ...entornoCorreo, NOTIFICATIONS_SMTP_URL: 'http://usuario:secreto@localhost' };
    expect(() => validarEntorno(entorno)).toThrow(/^(?!.*secreto)/);
  });
});

describe('Configuración del push y del backend', () => {
  const entornoPush = {
    NOTIFICATIONS_DATABASE_URL: databaseUrl,
    NOTIFICATIONS_PUSH_ENABLED: 'true',
    ...backend,
  };

  it('acepta el push con el backend configurado', () => {
    expect(validarEntorno(entornoPush)).toMatchObject({
      push: { habilitado: true },
      backend: { url: 'http://backend:3000', token: 'a'.repeat(43) },
    });
  });

  it('rechaza un interruptor que no sea true o false', () => {
    expect(() => validarEntorno({ ...entornoPush, NOTIFICATIONS_PUSH_ENABLED: 'si' })).toThrow(
      'NOTIFICATIONS_PUSH_ENABLED',
    );
  });

  it.each([undefined, '', 'backend:3000', 'ftp://backend'])('rechaza el backend "%s"', (url) => {
    expect(() => validarEntorno({ ...entornoPush, NOTIFICATIONS_BACKEND_URL: url })).toThrow(
      'NOTIFICATIONS_BACKEND_URL',
    );
  });

  it.each([undefined, '', 'demasiado-corto'])('rechaza el token "%s" sin mostrarlo', (token) => {
    expect(() => validarEntorno({ ...entornoPush, NOTIFICATIONS_INTERNAL_TOKEN: token })).toThrow(
      /^NOTIFICATIONS_INTERNAL_TOKEN(?!.*demasiado-corto)/,
    );
  });
});
