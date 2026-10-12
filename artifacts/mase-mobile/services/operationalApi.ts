import { maseApi, MASEApiError } from './maseApi';
import { isAdminActor, parseIntakeCandidates, parseIntakeQueueItem } from './operationalContract';
import { sessionStore } from './session';
import { applyIntakeBlockers } from './liveOperationsContract';
import type { Feed, IntakeQueueItem, AdminQueue, AlertFilters } from '@/types/operations';
import type { AppNotification, DeviceRecord } from '@/types/mase';

export async function loadFeed<T>(load: () => Promise<T>): Promise<Feed<T>> {
  try { return { status: 'available', data: await load() }; }
  catch (error) {
    if (error instanceof MASEApiError && (error.status === 404 || error.code === 'contract-unsupported')) {
      return { status: 'not-available', message: 'Not available yet. This mobile API feed is not connected in MASE EMR.' };
    }
    if (error instanceof MASEApiError && (error.status === 401 || error.status === 403)) {
      return { status: 'error', message: 'This session is not authorized to read this feed.' };
    }
    return { status: 'error', message: 'Unable to load this MASE feed. Please try again.' };
  }
}

export const loadDevices = (): Promise<Feed<DeviceRecord[]>> => loadFeed(() => maseApi.getDevices());
export const loadAlerts = (): Promise<Feed<AppNotification[]>> => loadFeed(() => maseApi.getNotifications());
export const loadFilteredAlerts = (filters: AlertFilters): Promise<Feed<AppNotification[]>> => loadFeed(() => maseApi.getNotifications(filters));
export const updateAlert = (id: string, action: 'read' | 'acknowledge'): Promise<Feed<void>> => loadFeed(async () => {
  if ((await sessionStore.getActorMetadata())?.actorType !== 'staff' || !await sessionStore.getAccessToken()) {
    throw new MASEApiError('Staff access is required.', 'unauthenticated', 403);
  }
  if (action === 'read') await maseApi.markNotificationRead(id);
  else await maseApi.acknowledgeAlert(id);
});

export async function requireAdmin() {
  if (!await sessionStore.getAccessToken() || !isAdminActor(await sessionStore.getActorMetadata())) {
    throw new MASEApiError('Admin access is required.', 'unauthenticated', 403);
  }
}

export const loadIntakeQueue = (): Promise<Feed<IntakeQueueItem[]>> => loadFeed(async () => {
  await requireAdmin();
  const candidates = parseIntakeCandidates(await maseApi.getIntakeAdmissions());
  const results: IntakeQueueItem[] = [];
  // Bounded batches avoid hundreds of simultaneous staff reads.
  for (let index = 0; index < candidates.length; index += 5) {
    await requireAdmin();
    const batch = await Promise.all(candidates.slice(index, index + 5).map(async (candidate) => {
      const item = parseIntakeQueueItem(candidate, await maseApi.getIntakeProgress(candidate.patientId));
      if (!item) return null;
      const blockers = await loadFeed(() => maseApi.getIntakeBlockers(candidate.patientId));
      if (blockers.status === 'available') return applyIntakeBlockers(item, blockers.data);
      // A single departed/unavailable intake must not hide other patients.
      return { ...item, blockersError: blockers.message };
    }));
    results.push(...batch.filter((item): item is IntakeQueueItem => item !== null));
  }
  return results;
});

export const loadAdminCheckIns = (): Promise<Feed<AdminQueue>> => loadFeed(async () => {
  await requireAdmin();
  return maseApi.getAdminCheckInQueue();
});
