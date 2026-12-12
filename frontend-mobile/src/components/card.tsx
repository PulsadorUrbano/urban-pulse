import { View, type ViewProps } from 'react-native';

export type CardProps = ViewProps;

// Tarjeta base del rediseño: superficie con esquinas redondeadas y sombra suave.
// La sombra necesita un fondo en nativo, que aquí aporta `bg-surface`.
export function Card({ className, ...otherProps }: CardProps) {
  const extraClass = className ? ` ${className}` : '';

  return <View className={`rounded-card bg-surface p-4 shadow-md${extraClass}`} {...otherProps} />;
}
