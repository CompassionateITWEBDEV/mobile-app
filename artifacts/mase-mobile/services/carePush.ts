import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { bindSession, capabilities, careFeed, registerCarePush, unregisterCarePush } from './careApi';
import type { SessionBinding } from '@/types/care';
import { validCareAlertId } from './careContract';

export const SAFE_PUSH_TITLE = 'New alert';
export const SAFE_PUSH_BODY = 'You have a new alert from your care team.';
let registration: { binding: SessionBinding; id: string; token: string } | null = null;
let epoch = 0;
let listeners = new Set<() => void>();
export const signalCareAlerts = () => listeners.forEach((listener) => listener());
export const onCareAlertsChanged = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function safeCarePush(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const raw = data as Record<string, unknown>;
  if (Object.keys(raw).some((key) => key !== 'kind' && key !== 'alertId')) return null;
  return raw.kind === 'care_alert' && validCareAlertId(raw.alertId) ? raw.alertId : null;
}
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const content = notification.request.content;
    const safe = content.title === SAFE_PUSH_TITLE && content.body === SAFE_PUSH_BODY && !!safeCarePush(content.data);
    return { shouldShowBanner: safe, shouldShowList: safe, shouldPlaySound: false, shouldSetBadge: false };
  },
});
export const enableCarePush = () => careFeed(async () => {
  const started = epoch;
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') throw Error('Native device required.');
  const binding = await bindSession();
  if (!(await capabilities(binding)).push) throw Error('EMR push support unavailable.');
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw Error('Native push project configuration unavailable.');
  if (!(await Notifications.requestPermissionsAsync()).granted) throw Error('Push permission declined.');
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  // Do not attach a token obtained for an earlier account to a newer session.
  const current = await bindSession();
  if (current.actorId !== binding.actorId || current.organizationId !== binding.organizationId || current.token !== binding.token) throw Error('Session changed.');
  const registered = await registerCarePush(data, Platform.OS, binding);
  const confirmed = await bindSession();
  if (started !== epoch || confirmed.actorId !== binding.actorId ||
      confirmed.organizationId !== binding.organizationId || confirmed.token !== binding.token) {
    throw Error('Push registration session changed.');
  }
  registration = registered;
  return true;
});
export async function detachCarePush() {
  epoch += 1;
  const current = registration;
  registration = null;
  if (current) await unregisterCarePush(current.binding, current.token).catch(() => undefined);
}
export function forgetCarePush() { epoch += 1; registration = null; }
