import AppTabs from '@/components/app-tabs';
import { usePushNotifications } from '@/hooks/use-push-notifications';

// Capa de layout del grupo de pestañas: expone las secciones fijas de la app.
// El Stack raíz (`src/app/_layout.tsx`) envuelve este grupo para poder empujar
// pantallas (como el formulario) por encima de la tab bar. Solo se monta con la
// sesión iniciada o restaurada, por eso los avisos push se conectan aquí.
export default function TabsLayout() {
  usePushNotifications();

  return <AppTabs />;
}
