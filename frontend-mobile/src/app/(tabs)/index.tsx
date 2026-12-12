import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { LogoutButton } from '@/components/logout-button';
import { PrimaryButton } from '@/components/primary-button';
import { TypewriterText } from '@/components/typewriter-text';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useSession } from '@/hooks/use-session';
import { confirmAction } from '@/utils/confirm-action';
import { buildGreetings } from '@/utils/greetings';

export default function HomeScreen() {
  const { user, signOut } = useSession();
  const insets = useSafeAreaInsets();
  // Se elige un saludo al montar para que no cambie en cada render
  const [greeting] = useState(() => {
    const greetings = buildGreetings(user?.username ?? '');
    return greetings[Math.floor(Math.random() * greetings.length)];
  });

  // Sin sesión en memoria, la app arranca en el login (sesión no persistida).
  if (!user) {
    return <Redirect href="/login" />;
  }

  // Cierra la sesión y vuelve al login tras confirmar el aviso destructivo.
  const handleConfirmLogout = async () => {
    await signOut();
    router.replace('/login');
  };

  // Pide confirmación antes de cerrar sesión para evitar cierres accidentales.
  const handleLogoutPress = () => {
    // En web se usa window.confirm porque Alert.alert es un no-op en react-native-web
    confirmAction({
      title: 'Cerrar sesión',
      message: '¿Seguro que quieres cerrar sesión?',
      cancel: { text: 'Cancelar', onPress: () => {} },
      confirm: {
        text: 'Cerrar sesión',
        style: 'destructive',
        onPress: () => {
          void handleConfirmLogout();
        },
      },
    });
  };

  return (
    <ThemedView className="flex-1 flex-row justify-center">
      <SafeAreaView
        className="max-w-[800px] flex-1 items-center gap-4 px-6"
        // El margen inferior depende de la altura de la barra de pestañas de cada plataforma
        style={{ paddingBottom: BottomTabInset + Spacing.three }}>
        <View className="flex-1 items-center justify-center gap-4 px-6">
          <TypewriterText type="serifTitle" text={greeting} className="text-center" />
          <ThemedText type="default" themeColor="brand" className="text-center">
            UrbanPulse
          </ThemedText>
        </View>

        <PrimaryButton
          label="Registrar incidencia"
          onPress={() => router.push('/incidents/new')}
          className="self-stretch"
        />
      </SafeAreaView>

      <LogoutButton
        onPress={handleLogoutPress}
        style={{
          position: 'absolute',
          zIndex: 10,
          // La posición depende de los insets de la safe area (dato dinámico)
          top: insets.top + Spacing.two,
          left: insets.left + Spacing.three,
        }}
      />
    </ThemedView>
  );
}
