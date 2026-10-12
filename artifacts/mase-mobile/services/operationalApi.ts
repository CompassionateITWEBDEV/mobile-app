import { maseApi, MASEApiError } from './maseApi';
import { isAdminActor, parseIntakeCandidates, parseIntakeQueueItem } from './operationalContract';
import { sessionStore } from './session';
import type { Feed, IntakeQueueItem, AdminCheckIn } from '@/types/operations';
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
    const batch = await Promise.all(candidates.slice(index, index + 5).map(async (candidate) =>
      parseIntakeQueueItem(candidate, await maseApi.getIntakeProgress(candidate.patientId))));
    results.push(...batch.filter((item): item is IntakeQueueItem => item !== null));
  }
  return results;
});

export const loadAdminCheckIns = (): Promise<Feed<AdminCheckIn[]>> => loadFeed(async () => {
  await requireAdmin();
  // PR #619 GET /mobile/checkin is patient-self only. /api/check-in/queue
  // uses web-session auth. Do not guess a mobile route or bypass either guard.
  throw new MASEApiError('The admin mobile check-in queue is not available yet.', 'contract-unsupported');
});
