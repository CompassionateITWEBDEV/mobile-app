import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AppProvider } from '@/store/AppContext';
import { useApp } from '@/store/AppContext';
import { setBaseUrl } from '@workspace/api-client-react';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { getNotificationRoute } from '@/services/pushNotifications';
import { config } from '@/config/env';

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();
const domain = process.env.EXPO_PUBLIC_DOMAIN;
if (domain) setBaseUrl(`https://${domain}`);

function RootLayoutNav() {
  const router = useRouter();
  const { hasSession, hydrated, role } = useApp();
  useEffect(() => {
    if (!config.isMockMode) return;
    const received = Notifications.addNotificationReceivedListener(() => undefined);
    const response = Notifications.addNotificationResponseReceivedListener((event) => {
      const route = getNotificationRoute(event.notification.request.content.data);
      if (route) router.push(route as never);
    });
    return () => {
      received.remove();
      response.remove();
    };
  }, [router]);
  if (!hydrated) return null;
  return (
    <Stack screenOptions={{ headerShown: false, headerBackTitle: 'Back' }}>
      <Stack.Protected guard={hasSession}>
        <Stack.Screen name="(tabs)" />
        <Stack.Protected guard={role === 'patient'}>
          <Stack.Screen name="check-in" options={{ presentation: 'modal' }} />
          <Stack.Screen name="bio-psycho-social" options={{ presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Screen name="telehealth" options={{ presentation: 'modal' }} />
        <Stack.Protected guard={!config.isMockMode && role === 'patient'}>
          <Stack.Screen name="delete-account" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack.Protected>
      <Stack.Protected guard={hasSession && role === 'staff'}>
        <Stack.Screen name="field-visits" />
      </Stack.Protected>
      <Stack.Protected guard={hasSession && config.isMockMode}>
        <Stack.Screen name="take-home" options={{ presentation: 'modal' }} />
        <Stack.Screen name="intake" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={hasSession && role === 'staff'}>
        <Stack.Screen name="devices" />
      </Stack.Protected>
      <Stack.Protected guard={!hasSession}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AppProvider>
            <GestureHandlerRootView style={{ flex: 1 }}>
              <KeyboardProvider>
                <RootLayoutNav />
              </KeyboardProvider>
            </GestureHandlerRootView>
          </AppProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
