import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { PasswordStrengthColors } from '@/constants/theme';
import { getPasswordStrengthLevel, type PasswordStrengthLevel } from '@/utils/password-strength';

// Etiqueta en español para cada nivel de fortaleza.
export const STRENGTH_LABELS: Record<PasswordStrengthLevel, string> = {
  invalid: 'Débil: mínimo 8 caracteres, una mayúscula y un número',
  acceptable: 'Aceptable',
  strong: 'Robusta',
};

// Parte de la barra que se rellena en cada nivel (progreso visual).
export const STRENGTH_FILL_CLASSES: Record<PasswordStrengthLevel, string> = {
  invalid: 'w-1/3',
  acceptable: 'w-2/3',
  strong: 'w-full',
};

export interface PasswordStrengthMeterProps {
  password: string;
}

// Indicador presentacional puro de la fortaleza de una contraseña.
// No valida el formulario ni despacha nada: solo refleja el `password` recibido.
export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  if (password === '') return null;

  const strengthLevel = getPasswordStrengthLevel(password);
  const strengthColor = PasswordStrengthColors[strengthLevel];

  return (
    <View className="mt-2 gap-1">
      <View className="h-1.5 w-full overflow-hidden rounded-full bg-element">
        {/* El color depende del nivel (dato dinámico), por eso va en `style` */}
        <View
          testID="password-strength-fill"
          className={`h-full rounded-full ${STRENGTH_FILL_CLASSES[strengthLevel]}`}
          style={{ backgroundColor: strengthColor }}
        />
      </View>
      <ThemedText type="small" style={{ color: strengthColor }}>
        {STRENGTH_LABELS[strengthLevel]}
      </ThemedText>
    </View>
  );
}
