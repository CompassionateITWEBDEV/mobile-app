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
import { Platform } from 'react-native';
import { SAFE_PUSH_BODY, SAFE_PUSH_TITLE, safeCarePush, signalCareAlerts } from '@/services/carePush';

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();
const domain = process.env.EXPO_PUBLIC_DOMAIN;
if (domain) setBaseUrl(`https://${domain}`);

function RootLayoutNav() {
  const router = useRouter();
  const { hasSession, hydrated, role, featureEnabled } = useApp();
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
  useEffect(() => {
    if (config.isMockMode || !hasSession || !featureEnabled('alerts') || Platform.OS === 'web') return;
    let active = true;
    const openAlert = (response: Notifications.NotificationResponse) => {
      const content = response.notification.request.content;
      const id = safeCarePush(content.data);
      if (!active || !id || content.title !== SAFE_PUSH_TITLE || content.body !== SAFE_PUSH_BODY) return;
      signalCareAlerts();
      router.push({ pathname: '/care-alert', params: { id } });
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    const received = Notifications.addNotificationReceivedListener((notification) => {
      if (active && safeCarePush(notification.request.content.data)) signalCareAlerts();
    });
    const response = Notifications.addNotificationResponseReceivedListener(openAlert);
    void Notifications.getLastNotificationResponseAsync().then((last) => {
      if (last) openAlert(last);
    }).catch(() => undefined);
    return () => { active = false; received.remove(); response.remove(); };
  }, [hasSession, role, router, featureEnabled('alerts')]);
  if (!hydrated) return null;
  return (
    <Stack screenOptions={{ headerShown: false, headerBackTitle: 'Back' }}>
      <Stack.Protected guard={hasSession}>
        <Stack.Screen name="(tabs)" />
        <Stack.Protected guard={role === 'patient'}>
          <Stack.Protected guard={featureEnabled('checkIn')}><Stack.Screen name="check-in" options={{ presentation: 'modal' }} /></Stack.Protected>
          <Stack.Protected guard={featureEnabled('intake')}><Stack.Screen name="bio-psycho-social" options={{ presentation: 'modal' }} /></Stack.Protected>
          <Stack.Protected guard={featureEnabled('intake')}><Stack.Screen name="intake" options={{ presentation: 'modal' }} /></Stack.Protected>
          <Stack.Protected guard={featureEnabled('takehome')}><Stack.Screen name="take-home" options={{ presentation: 'modal' }} /></Stack.Protected>
          <Stack.Protected guard={!config.isMockMode}><Stack.Screen name="group-activity" /></Stack.Protected>
        </Stack.Protected>
        <Stack.Protected guard={featureEnabled('telehealth')}><Stack.Screen name="telehealth" options={{ presentation: 'modal' }} /></Stack.Protected>
        <Stack.Protected guard={!config.isMockMode}>
          <Stack.Protected guard={featureEnabled('consents') || featureEnabled('evaSessions')}><Stack.Screen name="eva" /></Stack.Protected>
          <Stack.Protected guard={featureEnabled('alerts')}><Stack.Screen name="care-alert" /></Stack.Protected>
          <Stack.Protected guard={role === 'patient' && featureEnabled('takehome') && featureEnabled('consents')}>
            <Stack.Screen name="take-home-dose" />
          </Stack.Protected>
        </Stack.Protected>
        <Stack.Protected guard={!config.isMockMode && role === 'patient' && featureEnabled('accountDeletion')}>
          <Stack.Screen name="delete-account" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack.Protected>
      <Stack.Protected guard={hasSession && role === 'staff' && featureEnabled('evv')}>
        <Stack.Screen name="field-visits" />
      </Stack.Protected>
      <Stack.Protected guard={hasSession && !config.isMockMode && role === 'staff' && featureEnabled('staffTimeClock')}>
        <Stack.Screen name="time-clock" />
      </Stack.Protected>
      <Stack.Protected guard={hasSession && role === 'staff' && featureEnabled('devices')}>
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
