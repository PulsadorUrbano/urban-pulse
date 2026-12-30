import { router } from 'expo-router';
import { useEffect } from 'react';

import { useSession } from '@/hooks/use-session';
import {
  registerPushDevice,
  subscribeToIncidentNotifications,
} from '@/services/push-notifications.service';

// Conecta los avisos push con la sesión: registra el móvil del ciudadano, tanto
// al iniciar sesión como al restaurarla, y abre la incidencia del aviso tocado.
export function usePushNotifications(): void {
  const { user, token } = useSession();
  const isCitizen = user?.role === 'civic';

  useEffect(() => {
    if (isCitizen && token != null) {
      void registerPushDevice(token);
    }
  }, [isCitizen, token]);

  useEffect(
    () =>
      subscribeToIncidentNotifications((incidentId) => {
        router.push({ pathname: '/incidents/[id]', params: { id: incidentId } });
      }),
    [],
  );
}
