/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';

import { FIELD_CONTAINER_CLASSES, TextField } from '@/components/text-field';
import { Colors } from '@/constants/theme';

const FIELD_LABEL = 'Correo electrónico';

describe('TextField', () => {
  it('usa las clases comunes de campo y el color de texto del tema', async () => {
    await render(<TextField accessibilityLabel={FIELD_LABEL} />);

    const className = screen.getByLabelText(FIELD_LABEL).props.className as string;
    expect(className).toContain(FIELD_CONTAINER_CLASSES);
    expect(className).toContain('text-foreground');
    expect(className).not.toContain('opacity-50');
  });

  it('usa el color secundario del tema para el placeholder', async () => {
    await render(<TextField accessibilityLabel={FIELD_LABEL} placeholder="Correo" />);

    expect(screen.getByLabelText(FIELD_LABEL)).toHaveProp(
      'placeholderTextColor',
      Colors.light.textSecondary,
    );
  });

  it('no editable se atenúa y no admite edición', async () => {
    await render(<TextField accessibilityLabel={FIELD_LABEL} editable={false} />);

    const field = screen.getByLabelText(FIELD_LABEL);
    expect(field.props.className).toContain('opacity-50');
    expect(field).toHaveProp('editable', false);
  });

  it('añade el className del consumidor', async () => {
    await render(<TextField accessibilityLabel={FIELD_LABEL} className="flex-1" />);

    expect(screen.getByLabelText(FIELD_LABEL).props.className).toContain(' flex-1');
  });
});
