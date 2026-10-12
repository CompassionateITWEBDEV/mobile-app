import type { AppNotification } from '@/types/mase';
import { config } from '@/config/env';

export const notificationRoutes: Record<AppNotification['kind'], string> = {
  appointment: '/check-in',
  message: '/messages',
  'take-home': '/take-home',
  'field-visit': '/field-visits',
  device: '/devices',
  intake: '/intake',
  'check-in': '/notifications',
  clinical: '/notifications',
};

export function getNotificationRoute(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const kind = (value as { kind?: unknown }).kind;
  return config.isMockMode && typeof kind === 'string' && kind in notificationRoutes
    ? notificationRoutes[kind as AppNotification['kind']]
    : null;
}

export async function registerForPushNotifications(): Promise<boolean> {
  // V1 has no push-token endpoint. Keep mock previews quiet and fail closed in
  // live mode rather than requesting a native token that cannot be registered.
  return false;
}