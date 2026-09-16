import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { config } from '@/config/env';
import { maseApi } from '@/services/maseApi';
import type { AppNotification } from '@/types/mase';

export const notificationRoutes: Record<AppNotification['kind'], string> = {
  appointment: '/check-in',
  message: '/messages',
  'take-home': '/take-home',
  'field-visit': '/field-visits',
  device: '/devices',
  intake: '/intake',
};

export function getNotificationRoute(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const kind = (value as { kind?: unknown }).kind;
  return typeof kind === 'string' && kind in notificationRoutes
    ? notificationRoutes[kind as AppNotification['kind']]
    : null;
}

export async function registerForPushNotifications(): Promise<boolean> {
  if (Platform.OS === 'web' || config.isMockMode) return false;
  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== Notifications.PermissionStatus.GRANTED) {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== Notifications.PermissionStatus.GRANTED) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('mase-updates', {
      name: 'MASE updates',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const token = await Notifications.getDevicePushTokenAsync();
  if (typeof token.data !== 'string' || token.data.length === 0) return false;
  await maseApi.registerPushToken({ token: token.data, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  return true;
}