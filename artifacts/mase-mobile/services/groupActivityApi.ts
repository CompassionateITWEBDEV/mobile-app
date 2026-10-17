import { config } from '@/config/env';
import { bindSession } from './careApi';
import { maseApi, MASEApiError } from './maseApi';
import { record } from './careContract';
import { nickname, parseActivity, parseActivityHome, parseBadges, parseJoinInput, participantAction } from './groupActivityContract';
import type { SessionBinding } from '@/types/care';
import type { ActivityHome, ParticipantAction, PublicActivitySnapshot } from '@/types/groupActivities';

const ROOT = '/api/patient-portal/group-activities';
export async function bindActivitySession(): Promise<SessionBinding> {
  if (config.isMockMode) throw Error('Group activities require a live EMR session.');
  const binding = await bindSession();
  if (binding.actorType !== 'patient') throw Error('Group activities are for patients only.');
  return binding;
}
export async function assertActivitySession(binding: SessionBinding) {
  const current = await bindActivitySession();
  if (binding.actorType !== 'patient' || current.actorId !== binding.actorId || current.organizationId !== binding.organizationId || current.token !== binding.token) throw Error('Patient session changed.');
}
async function request(binding: SessionBinding, path: string, body?: unknown) {
  await assertActivitySession(binding);
  try {
    const result = await maseApi.requestGroupActivity(path, {
      method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, binding.token);
    await assertActivitySession(binding);
    return result;
  } catch (error) { await assertActivitySession(binding); throw error; }
}
const pathFor = (activityId: string) => {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(activityId)) throw Error('Invalid activity identifier.');
  return `${ROOT}/${activityId}`;
};
export function activityError(error: unknown): string {
  if (error instanceof MASEApiError) {
    if (error.status === 401 || error.status === 403) return 'MASE has not authorized this patient session for group activities. Check your group roster and whether EMR supports mobile patient authentication. Contact your clinic; nothing was confirmed.';
    if (error.status === 409) return 'MASE could not accept that join or move. The nickname may already be in use or the activity may have changed. Refresh and choose again; it was not automatically retried.';
    if (error.status === 404) return 'That group activity is not available. Check the counselor’s code or session link.';
    if (error.status === 400) return 'MASE did not accept that response. Check your nickname or move and leave out personal information.';
    return 'MASE could not confirm the request. Refresh before trying again; no move was automatically replayed.';
  }
  // Only local validation messages; never expose arbitrary server bodies/PHI.
  return 'The activity could not be loaded or the response was not safe to display. Refresh or ask your counselor for help.';
}
export async function loadActivityHome(binding: SessionBinding): Promise<{ home: ActivityHome; badgeError: string | null }> {
  const home = parseActivityHome(await request(binding, ROOT));
  let badgeError: string | null = null;
  // Request only the authenticated patient's badges. Current EMR handler is staff-only;
  // patient home supplies its own authoritative awarded-badge feed independently.
  try {
    const badges = parseBadges(record(await request(binding, `/api/patients/${encodeURIComponent(binding.actorId)}/activity-badges`)).badges);
    // Portal home includes up to 12; chart endpoint only 6. Preserve both, deduplicated.
    home.badges = [...new Map([...home.badges, ...badges].map((b) => [b.id, b])).values()];
  } catch {
    await assertActivitySession(binding);
    badgeError = 'The chart badge endpoint is unavailable for this patient session. Any badges shown are confirmed awards from your patient activity feed, not new or pending awards.';
  }
  return { home, badgeError };
}
export async function getActivity(binding: SessionBinding, activityId: string): Promise<PublicActivitySnapshot> {
  const activity = parseActivity(record(await request(binding, pathFor(activityId))).activity);
  if (activity.activityId !== activityId) throw Error('Activity response mismatch.');
  return activity;
}
export async function joinActivity(binding: SessionBinding, input: string, inputNickname: string): Promise<PublicActivitySnapshot> {
  const name = nickname(inputNickname);
  const parsed = parseJoinInput(input);
  let code: string;
  if ('joinCode' in parsed) code = parsed.joinCode;
  else {
    // Session URLs carry an ID, not a code. Resolve exclusively against the
    // server's roster-scoped active list; never submit IDs as invented codes.
    const home = parseActivityHome(await request(binding, ROOT));
    const listing = home.activities.find((a) => a.activityId === parsed.activityId);
    if (!listing) throw Error('Ask your counselor for the active join code.');
    code = listing.joinCode;
  }
  const activity = parseActivity(record(await request(binding, `${ROOT}/join`, { joinCode: code, nickname: name })).activity);
  if (activity.joinCode !== code || !activity.yourNickname) throw Error('Join was not confirmed.');
  return activity;
}
export async function sendActivityAction(binding: SessionBinding, current: PublicActivitySnapshot, action: ParticipantAction): Promise<PublicActivitySnapshot> {
  const safe = participantAction(action, current);
  const next = parseActivity(record(await request(binding, pathFor(current.activityId), { action: safe })).activity);
  if (next.activityId !== current.activityId || next.yourNickname !== current.yourNickname) throw Error('Move response mismatch.');
  return next;
}
