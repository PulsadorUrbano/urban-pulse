import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { View } from 'react-native';

import { STATUS_LABELS } from '@/components/incident-status-badge';
import { IncidentTrackingCurrentDot } from '@/components/incident-tracking-current-dot';
import { ThemedText } from '@/components/themed-text';
import { INCIDENT_TRACKING_MESSAGES } from '@/constants/incident-tracking-messages';
import { IncidentStatusColors } from '@/constants/theme';
import type { IncidentStatus } from '@/types/incident';
import type { IncidentTrackingStepState } from '@/types/incident-tracking';
import { buildIncidentTrackingSteps } from '@/utils/incident-tracking';

export interface IncidentTrackingTimelineProps {
  status: IncidentStatus;
  createdAt: string;
}

// Clases del tema para lo pendiente (anillo y segmento): se adaptan al modo oscuro.
export const PENDING_RING_CLASS = 'border-muted/40';
export const PENDING_SEGMENT_CLASS = 'bg-muted/40';
// Icono sobre el círculo de color del estado: siempre blanco.
const WHITE = '#ffffff';

const STATE_ACCESSIBILITY_LABELS: Record<IncidentTrackingStepState, string> = {
  done: 'completado',
  current: 'en curso',
  pending: 'pendiente',
  rejected: 'rechazada',
};

// Formatea la fecha de creación; devuelve null si no es válida.
function formatCreatedAt(createdAt: string): string | null {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
}

interface StepIndicatorProps {
  state: IncidentTrackingStepState;
  color: string;
}

// Indicador visual del paso según su estado. Decorativo para lectores de pantalla.
function StepIndicator({ state, color }: StepIndicatorProps) {
  if (state === 'current') {
    return <IncidentTrackingCurrentDot color={color} />;
  }

  if (state === 'pending') {
    return (
      <View className="h-7 w-7 items-center justify-center">
        <View
          testID="incident-tracking-pending-ring"
          className={`h-4 w-4 rounded-full border-2 ${PENDING_RING_CLASS}`}
        />
      </View>
    );
  }

  // done y rejected: círculo relleno con icono blanco
  return (
    <View className="h-7 w-7 items-center justify-center">
      <View
        className="h-4 w-4 items-center justify-center rounded-full"
        style={{ backgroundColor: color }}>
        <MaterialIcons name={state === 'rejected' ? 'close' : 'check'} size={11} color={WHITE} />
      </View>
    </View>
  );
}

// Línea de tiempo vertical del seguimiento, estilo seguimiento de paquete.
// No incluye ScrollView: se renderiza dentro del scroll de la pantalla.
export function IncidentTrackingTimeline({ status, createdAt }: IncidentTrackingTimelineProps) {
  const steps = buildIncidentTrackingSteps(status);
  const totalSteps = steps.length;
  const formattedDate = formatCreatedAt(createdAt);

  return (
    <View testID="incident-tracking-timeline">
      {steps.map((step, index) => {
        const stepColor = IncidentStatusColors[step.status];
        const stepLabel = STATUS_LABELS[step.status];
        const nextStep = steps[index + 1];
        const isLastStep = nextStep === undefined;
        const isPending = step.state === 'pending';
        // El segmento se colorea si el paso siguiente ya se alcanzó; si no, gris del tema
        const isSegmentReached = nextStep !== undefined && nextStep.state !== 'pending';

        return (
          <View
            key={step.status}
            testID={`incident-tracking-step-${step.status}`}
            accessible
            accessibilityLabel={`Paso ${index + 1} de ${totalSteps}, ${stepLabel}, ${STATE_ACCESSIBILITY_LABELS[step.state]}`}
            className="flex-row gap-3">
            <View className="w-7 items-center">
              <StepIndicator state={step.state} color={stepColor} />
              {isLastStep ? null : (
                <View
                  testID={`incident-tracking-segment-${step.status}`}
                  className={`w-0.5 flex-1${isSegmentReached ? '' : ` ${PENDING_SEGMENT_CLASS}`}`}
                  style={isSegmentReached ? { backgroundColor: stepColor } : undefined}
                />
              )}
            </View>

            <View className={`flex-1 gap-1 ${isLastStep ? '' : 'pb-5'}`}>
              <ThemedText
                type={step.state === 'current' ? 'smallBold' : 'small'}
                themeColor={isPending ? 'textSecondary' : undefined}>
                {stepLabel}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {INCIDENT_TRACKING_MESSAGES[step.status]}
              </ThemedText>
              {step.status === 'reported' && formattedDate ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {formattedDate}
                </ThemedText>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
