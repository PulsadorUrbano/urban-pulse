/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { InlineNotice } from '@/components/inline-notice';

const NOTICE_MESSAGE = 'No se pudo enviar la incidencia.';

describe('InlineNotice', () => {
  it('muestra el mensaje en el color de error sobre un fondo rojo suave', async () => {
    await render(<InlineNotice testID="notice" message={NOTICE_MESSAGE} />);

    expect(screen.getByText(NOTICE_MESSAGE)).toHaveProp(
      'className',
      expect.stringContaining('text-danger'),
    );
    expect(screen.getByTestId('notice')).toHaveProp(
      'className',
      expect.stringContaining('bg-danger/10'),
    );
  });

  it('renderiza el contenido extra bajo el mensaje y añade el className del consumidor', async () => {
    await render(
      <InlineNotice testID="notice" message={NOTICE_MESSAGE} className="self-stretch">
        <Text>Reintentar</Text>
      </InlineNotice>,
    );

    expect(screen.getByText('Reintentar')).toBeOnTheScreen();
    expect(screen.getByTestId('notice')).toHaveProp(
      'className',
      expect.stringContaining(' self-stretch'),
    );
  });
});
