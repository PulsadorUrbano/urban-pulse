import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, View } from 'react-native';

import { IncidentStatusBadge } from '@/components/incident-status-badge';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { type IncidentSummary } from '@/types/incident';

export interface IncidentListItemProps {
  incident: IncidentSummary;
  onPress: (id: string) => void;
}

// Formatea una fecha ISO como DD/MM/AAAA; no existe ningún formateador
// equivalente reutilizable en src/utils/, así que se define aquí mismo,
// mínimo y sin dependencias nuevas de fechas.
function formatIncidentDate(isoDate: string): string {
  const parsedDate = new Date(isoDate);
  const day = String(parsedDate.getDate()).padStart(2, '0');
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
  const year = parsedDate.getFullYear();
  return `${day}/${month}/${year}`;
}

// Fila presentacional de una incidencia en el listado "Mis incidencias".
// No navega por sí misma: delega en onPress, igual que LogoutButton.
export function IncidentListItem({ incident, onPress }: IncidentListItemProps) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onPress(incident.id)}
      className="active:opacity-70">
      <View
        testID="incident-list-item-card"
        className="flex-row items-center gap-3 rounded-card bg-surface px-4 py-4 shadow-sm">
        <View className="flex-1">
          <ThemedText type="default" className="font-semibold" numberOfLines={1}>
            {incident.title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" className="mt-1">
            {formatIncidentDate(incident.createdAt)}
          </ThemedText>
        </View>
        <IncidentStatusBadge status={incident.status} />
        {/* Chevron decorativo: indica que la fila abre el detalle */}
        <MaterialIcons
          name="chevron-right"
          size={22}
          color={theme.textSecondary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      </View>
    </Pressable>
  );
}
