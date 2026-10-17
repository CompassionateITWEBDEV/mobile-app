import React, { memo, useMemo } from 'react';
import { Platform, StyleSheet, useColorScheme, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/store/AppContext';
import { Feather } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';

type TabScreenOptions = NonNullable<React.ComponentProps<typeof Tabs>['screenOptions']>;

function PatientTabs({ screenOptions }: { screenOptions: TabScreenOptions }) {
  const { featureEnabled } = useApp();
  return (
    <Tabs screenOptions={screenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <Feather name="home" size={22} color={color} /> }} />
      <Tabs.Protected guard={featureEnabled('messages')}><Tabs.Screen name="messages" options={{ title: 'Messages', tabBarIcon: ({ color }) => <Feather name="message-circle" size={21} color={color} /> }} /></Tabs.Protected>
      <Tabs.Protected guard={featureEnabled('alerts')}><Tabs.Screen name="notifications" options={{ title: 'Alerts', tabBarIcon: ({ color }) => <Feather name="bell" size={21} color={color} /> }} /></Tabs.Protected>
      <Tabs.Protected guard={false}>
        <Tabs.Screen name="admin-tab" options={{ tabBarButton: () => null }} />
      </Tabs.Protected>
      <Tabs.Protected guard={false}>
        <Tabs.Screen name="devices-tab" options={{ tabBarButton: () => null }} />
      </Tabs.Protected>
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }) => <Feather name="user" size={21} color={color} /> }} />
      <Tabs.Protected guard={false}>
        <Tabs.Screen name="field-visits-tab" options={{ tabBarButton: () => null }} />
      </Tabs.Protected>
    </Tabs>
  );
}

function StaffTabs({ screenOptions }: { screenOptions: TabScreenOptions }) {
  const { isAdmin, featureEnabled } = useApp();
  return (
    <Tabs screenOptions={screenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <Feather name="home" size={22} color={color} /> }} />
      <Tabs.Protected guard={featureEnabled('evv')}><Tabs.Screen name="field-visits-tab" options={{ title: 'Visits', tabBarIcon: ({ color }) => <Feather name="map-pin" size={21} color={color} /> }} /></Tabs.Protected>
      <Tabs.Protected guard={featureEnabled('devices')}><Tabs.Screen name="devices-tab" options={{ title: 'Devices', tabBarIcon: ({ color }) => <Feather name="radio" size={21} color={color} /> }} /></Tabs.Protected>
      <Tabs.Protected guard={featureEnabled('alerts')}><Tabs.Screen name="notifications" options={{ title: 'Alerts', tabBarIcon: ({ color }) => <Feather name="bell" size={21} color={color} /> }} /></Tabs.Protected>
      <Tabs.Protected guard={isAdmin && (featureEnabled('intake') || featureEnabled('checkInQueue'))}>
        <Tabs.Screen name="admin-tab" options={{ title: 'Admin', tabBarIcon: ({ color }) => <Feather name="shield" size={21} color={color} /> }} />
      </Tabs.Protected>
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }) => <Feather name="user" size={21} color={color} /> }} />
      <Tabs.Protected guard={featureEnabled('messages')}><Tabs.Screen name="messages" options={{ title: 'Messages', tabBarIcon: ({ color }) => <Feather name="message-circle" size={21} color={color} /> }} /></Tabs.Protected>
    </Tabs>
  );
}

const MemoPatientTabs = memo(PatientTabs);
const MemoStaffTabs = memo(StaffTabs);

export default function TabLayout() {
  const colors = useColors();
  const { role } = useApp();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const isIOS = Platform.OS === 'ios';
  const isWeb = Platform.OS === 'web';

  const screenOptions = useMemo(
    () => ({
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.mutedForeground,
      tabBarLabelStyle: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
      tabBarStyle: {
        position: 'absolute' as const,
        backgroundColor: isIOS ? 'transparent' : colors.card,
        borderTopWidth: isWeb ? 1 : 0,
        borderTopColor: colors.border,
        elevation: 0,
        ...(isWeb ? { height: 84 } : {}),
      },
      tabBarBackground: () =>
        isIOS ? (
          <BlurView intensity={100} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        ) : isWeb ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.card }]} />
        ) : null,
    }),
    [colors.background, colors.border, colors.card, colors.mutedForeground, colors.primary, isDark, isIOS, isWeb],
  );

  return role === 'staff' ? (
    <MemoStaffTabs key="staff-tabs" screenOptions={screenOptions} />
  ) : (
    <MemoPatientTabs key="patient-tabs" screenOptions={screenOptions} />
  );
}