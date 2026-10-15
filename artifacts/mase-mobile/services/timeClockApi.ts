import { bindSession, capabilities } from './careApi';
import { maseApi, MASEApiError } from './maseApi';
import type { SessionBinding } from '@/types/care';
import type { Feed } from '@/types/operations';
import type { ClockEventType, ClockLocation, ClockOutcome, ClockSnapshot } from '@/types/timeClock';
import { parseAllowed, parseClockHistory, parseClockSaved, parseClockStatus, parseClockType, TIME_CLOCK, validClockLocation } from './timeClockContract';

async function assertBinding(binding: SessionBinding) {
  const current = await bindSession();
  if (current.actorType !== 'staff' || current.actorId !== binding.actorId ||
      current.organizationId !== binding.organizationId || current.token !== binding.token) {
    throw new MASEApiError('Staff session changed.', 'unauthenticated', 403);
  }
}
async function request(binding: SessionBinding, path: string, body?: unknown) {
  await assertBinding(binding);
  try {
    const result = await maseApi.requestMobileFeature(path, {
      method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, binding.token);
    await assertBinding(binding);
    return result;
  } catch (error) { await assertBinding(binding); throw error; }
}
async function enabled(binding: SessionBinding) {
  await assertBinding(binding);
  if (!(await capabilities(binding)).features.staffTimeClock) {
    throw new MASEApiError('Time clock is not enabled for this account.', 'contract-unsupported');
  }
}
export function clockError(error: unknown): string {
  if (error instanceof MASEApiError) {
    if (error.status === 403 && error.message === 'No HR employee linked to this account') return 'No HR employee is linked to your account. Contact your practice administrator.';
    if (error.status === 401 || error.status === 403) return 'MASE has not authorized this staff session. Sign in again or contact your practice administrator.';
    if (error.status === 404 || error.code === 'contract-unsupported') return 'Staff time clock is not available for this account yet.';
  }
  return 'MASE could not confirm this request. Refresh status before trying again; do not assume a punch was recorded.';
}
export async function loadTimeClock(): Promise<Feed<ClockSnapshot>> {
  try {
    const binding = await bindSession();
    await enabled(binding);
    const status = parseClockStatus(await request(binding, `${TIME_CLOCK}/status`));
    let history: ClockSnapshot['history'] = null;
    let historyError: string | null = null;
    try { history = parseClockHistory(await request(binding, `${TIME_CLOCK}/history?limit=100`)); }
    catch (error) { historyError = clockError(error); }
    await assertBinding(binding);
    return { status: 'available', data: { binding, status, history, historyError } };
  } catch (error) {
    return { status: error instanceof MASEApiError && (error.status === 404 || error.code === 'contract-unsupported') ? 'not-available' : 'error', message: clockError(error) };
  }
}
export async function recordClockEvent(binding: SessionBinding, event_type: ClockEventType, location: ClockLocation): Promise<ClockOutcome> {
  try {
    if (!validClockLocation(location)) throw Error('Invalid location payload.');
    parseClockType(event_type);
    await enabled(binding);
    const result = parseClockSaved(await request(binding, `${TIME_CLOCK}/events`, {
      event_type, latitude: location.latitude, longitude: location.longitude,
      accuracy_m: location.accuracy_m, location_status: location.location_status,
    }), event_type);
    return { kind: 'saved', ...result };
  } catch (error) {
    if (error instanceof MASEApiError && error.status === 409 && error.allowedEventTypes) {
      return { kind: 'conflict', message: 'This event is not allowed right now. Choose one of the next allowed actions below.', allowed: parseAllowed(error.allowedEventTypes) };
    }
    return { kind: 'error', message: clockError(error) };
  }
}
