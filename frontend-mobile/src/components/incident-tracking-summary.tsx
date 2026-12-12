import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { View } from 'react-native';

import { Card } from '@/components/card';
import { STATUS_LABELS } from '@/components/incident-status-badge';
import { ThemedText } from '@/components/themed-text';
import { INCIDENT_TRACKING_MESSAGES } from '@/constants/incident-tracking-messages';
import { IncidentStatusColors } from '@/constants/theme';
import type { IncidentStatus } from '@/types/incident';
import { toTintColor } from '@/utils/color';
import { getIncidentTrackingProgress } from '@/utils/incident-tracking';

type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

// Icono grande asociado a cada estado de la incidencia
const STATUS_ICONS: Record<IncidentStatus, MaterialIconName> = {
  reported: 'description',
  validated: 'check',
  assigned: 'person',
  in_progress: 'build',
  resolved: 'check-circle',
  closed: 'lock',
  rejected: 'close',
  reopened: 'refresh',
};

export interface IncidentTrackingSummaryProps {
  status: IncidentStatus;
}

// Tarjeta resumen del seguimiento: icono, etiqueta, frase, "Paso X de Y",
// mini barra de progreso y aviso de reapertura cuando corresponde.
export function IncidentTrackingSummary({ status }: IncidentTrackingSummaryProps) {
  const statusColor = IncidentStatusColors[status];
  const statusLabel = STATUS_LABELS[status];
  const { currentStepNumber, totalSteps } = getIncidentTrackingProgress(status);
  const progressPercentage = Math.round((currentStepNumber / totalSteps) * 100);

  return (
    <Card
      testID="incident-tracking-summary"
      accessible
      accessibilityLabel={`Estado actual: ${statusLabel}, paso ${currentStepNumber} de ${totalSteps}`}
      className="items-center gap-3">
      {/* El color del círculo depende del estado, por eso va en style */}
      <View
        testID="incident-tracking-summary-icon"
        className="h-16 w-16 items-center justify-center rounded-full"
        style={{ backgroundColor: statusColor }}>
        <MaterialIcons name={STATUS_ICONS[status]} size={36} color="#ffffff" />
      </View>

      <ThemedText type="subtitle" testID="incident-tracking-summary-label">
        {statusLabel}
      </ThemedText>
      <ThemedText
        type="small"
        themeColor="textSecondary"
        testID="incident-tracking-summary-message"
        className="text-center">
        {INCIDENT_TRACKING_MESSAGES[status]}
      </ThemedText>

      <ThemedText type="smallBold" testID="incident-tracking-summary-step">
        {`Paso ${currentStepNumber} de ${totalSteps}`}
      </ThemedText>
      <View className="h-2 w-full overflow-hidden rounded-full bg-element">
        {/* Ancho porcentual y color dinámicos: único uso de style necesario */}
        <View
          testID="incident-tracking-summary-progress-fill"
          className="h-2 rounded-full"
          style={{ width: `${progressPercentage}%`, backgroundColor: statusColor }}
        />
      </View>

      {status === 'reopened' ? (
        // Fondo clarito y texto del color de «reabierta»: colores dinámicos en `style`
        <View
          testID="incident-tracking-summary-reopened-notice"
          className="w-full rounded-control px-3 py-2"
          style={{ backgroundColor: toTintColor(IncidentStatusColors.reopened) }}>
          <ThemedText
            type="smallBold"
            className="text-center"
            style={{ color: IncidentStatusColors.reopened }}>
            Tu incidencia se ha reabierto
          </ThemedText>
        </View>
      ) : null}
    </Card>
  );
}
