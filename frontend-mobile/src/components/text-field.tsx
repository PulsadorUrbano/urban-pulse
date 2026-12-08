import { TextInput, type TextInputProps } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

export type TextFieldProps = TextInputProps;

// Clases compartidas por los campos de texto (también las usa `PasswordInput`
// en su contenedor) para que todos los formularios tengan el mismo aspecto.
export const FIELD_CONTAINER_CLASSES = 'rounded-control border border-border bg-surface';

// Campo de texto base de los formularios, con los colores del tema.
export function TextField({ className, editable = true, ...rest }: TextFieldProps) {
  const theme = useTheme();
  const disabledClass = editable ? '' : ' opacity-50';
  const extraClass = className ? ` ${className}` : '';

  return (
    <TextInput
      className={`${FIELD_CONTAINER_CLASSES} px-4 py-3.5 text-base text-foreground${disabledClass}${extraClass}`}
      // El color del placeholder es una prop (no un estilo): se lee del tema
      placeholderTextColor={theme.textSecondary}
      editable={editable}
      {...rest}
    />
  );
}
