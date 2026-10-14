import { config } from '@/config/env';
import { maseApi, MASEApiError } from '@/services/maseApi';
import { sessionStore } from '@/services/session';
import type { Feed } from '@/types/operations';
import type { CareAlert, CareAlertFeed, DoseAssignment, DoseAttempt, DoseSetup, MobileConsent, MobileFeature, SessionBinding } from '@/types/care';
import { CARE_ENDPOINTS, incidentAccepted, parseConsent, parseAssignments, parseAttempt, parseCapabilities, parseCheck,
  parseCompletion, parseConsents, parseCareAlert, parseCareAlerts, record, scoped, text, validCareAlertId, validLocation } from './careContract';

export function careErrorMessage(error: unknown): string {
  if (error instanceof MASEApiError && error.status === 409) {
    return 'MASE requires review before continuing. Consent text may have changed, or face enrollment, a verified home location, or dose eligibility may be missing. Reload and review the current requirements or contact your clinic. Nothing new has been confirmed.';
  }
  if (error instanceof MASEApiError && (error.status === 404 || error.code === 'contract-unsupported')) {
    return 'This capability is not connected to MASE yet. No completion or staff notification has been confirmed.';
  }
  if (error instanceof MASEApiError && (error.status === 401 || error.status === 403)) {
    return 'MASE has not authorized this action for the current session. Please sign in again or contact your clinic.';
  }
  return 'MASE could not confirm this action. Please retry or contact your clinic. Do not assume it was recorded.';
}
export async function careFeed<T>(action: () => Promise<T>): Promise<Feed<T>> {
  try { return { status: 'available', data: await action() }; }
  catch (error) {
    return { status: error instanceof MASEApiError && (error.status === 404 || error.code === 'contract-unsupported')
      ? 'not-available' : 'error', message: careErrorMessage(error) };
  }
}
export async function bindSession(patientOnly = false): Promise<SessionBinding> {
  if (config.isMockMode) throw new MASEApiError('Live EMR required.', 'contract-unsupported');
  const actor = await sessionStore.getActorMetadata();
  const token = await sessionStore.getAccessToken();
  if (!actor || !token || (patientOnly && actor.actorType !== 'patient')) {
    throw new MASEApiError('Session required.', 'unauthenticated', 403);
  }
  return { actorId: actor.id, organizationId: actor.organizationId, actorType: actor.actorType, token };
}
async function request(binding: SessionBinding, path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const current = await bindSession();
  if (current.actorId !== binding.actorId || current.organizationId !== binding.organizationId ||
      current.actorType !== binding.actorType || current.token !== binding.token) {
    throw new MASEApiError('Session changed.', 'unauthenticated', 403);
  }
  const result = await maseApi.requestMobileFeature(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, binding.token);
  const after = await bindSession();
  if (after.actorId !== binding.actorId || after.organizationId !== binding.organizationId ||
      after.actorType !== binding.actorType || after.token !== binding.token) throw new MASEApiError('Session changed.', 'unauthenticated', 403);
  return result;
}
export async function capabilities(binding: SessionBinding) {
  return parseCapabilities(await request(binding, CARE_ENDPOINTS.capabilities), binding);
}
export async function requireCareFeature(binding: SessionBinding, key: MobileFeature) {
  if (!(await capabilities(binding)).features[key]) throw new MASEApiError('Feature unavailable.', 'contract-unsupported');
}
export const loadMobileCapabilities = () => careFeed(async () => capabilities(await bindSession()));
export const loadEvaConsents = () => careFeed(async () => {
  const binding = await bindSession();
  await requireCareFeature(binding, 'consents');
  return parseConsents(await request(binding, CARE_ENDPOINTS.consents), binding);
});
export const saveMobileConsent = (consent: MobileConsent, decision: 'consented' | 'declined') => careFeed(async () => {
  const binding = await bindSession();
  await requireCareFeature(binding, 'consents');
  const saved = parseConsent(record(await request(binding, CARE_ENDPOINTS.consents, 'POST',
    { consentKey: consent.consentKey, decision, documentVersion: consent.documentVersion })).consent);
  if (saved.consentKey !== consent.consentKey || saved.documentVersion !== consent.documentVersion ||
      saved.decision !== decision || !saved.signedAt) throw Error('Unconfirmed consent.');
  return saved;
});
export const loadDoseSetup = () => careFeed<DoseSetup>(async () => {
  const binding = await bindSession(true);
  const caps = await capabilities(binding);
  if (!caps.takeHome || !caps.features.consents) throw new MASEApiError('Take-home unavailable.', 'contract-unsupported');
  const consents = parseConsents(await request(binding, CARE_ENDPOINTS.consents), binding);
  const assignments = parseAssignments(await request(binding, CARE_ENDPOINTS.assignments), binding);
  return { binding, consents, assignments };
});
export async function ensureDoseConsents(binding: SessionBinding) {
  await requireCareFeature(binding, 'takehome');
  await requireCareFeature(binding, 'consents');
  const consents = parseConsents(await request(binding, CARE_ENDPOINTS.consents), binding);
  if (!consents.facialBiometric || !consents.location) throw new MASEApiError('Consent missing or revoked.', 'unauthenticated', 403);
}
export async function startDoseAttempt(setup: DoseSetup, assignment: DoseAssignment, _operationId?: string) {
  if (setup.binding.actorType !== 'patient' || !setup.assignments.some((a) => a.id === assignment.id && a.bottleId === assignment.bottleId)) throw Error('Invalid assignment.');
  await ensureDoseConsents(setup.binding);
  return parseAttempt(await request(setup.binding, CARE_ENDPOINTS.attempts, 'POST',
    { bottleId: assignment.bottleId }), setup.binding, assignment);
}
const attemptPath = (attempt: DoseAttempt, stage: string) =>
  `${CARE_ENDPOINTS.attempts}/${encodeURIComponent(attempt.id)}/${stage}`;
async function doseCheck(setup: DoseSetup, attempt: DoseAttempt, stage: string, body: unknown) {
  if (attempt.consumption !== 'pending' || [attempt.bottleCheck, attempt.faceCheck, attempt.geofenceCheck].includes('failed') ||
      (stage === 'bottle-check' && attempt.bottleCheck !== 'pending') ||
      (stage === 'face-check' && (attempt.bottleCheck !== 'passed' || attempt.faceCheck !== 'pending')) ||
      (stage === 'geofence-check' && (attempt.bottleCheck !== 'passed' || attempt.faceCheck !== 'passed' || attempt.geofenceCheck !== 'pending'))) {
    throw Error('Verification order is invalid.');
  }
  await ensureDoseConsents(setup.binding);
  const raw = await request(setup.binding, attemptPath(attempt, stage), 'POST', body);
  return parseCheck(raw, setup.binding, attempt, stage === 'bottle-check' ? 'bottle' : stage === 'face-check' ? 'face' : 'location');
}
export function checkDoseBottle(setup: DoseSetup, attempt: DoseAttempt, qr: string) {
  if (!qr || qr.length > 2048) throw Error('Invalid bottle code.');
  return doseCheck(setup, attempt, 'bottle-check', { qrCodeData: qr });
}
export function checkDoseFace(setup: DoseSetup, attempt: DoseAttempt, imageData: string) {
  const imageDataUrl = imageData.startsWith('data:image/') ? imageData : `data:image/jpeg;base64,${imageData}`;
  if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=\r\n]+$/.test(imageDataUrl) || imageDataUrl.length > 2_000_000) throw Error('Invalid facial capture.');
  return doseCheck(setup, attempt, 'face-check', { imageDataUrl });
}
export function checkDoseLocation(setup: DoseSetup, attempt: DoseAttempt,
  location: { latitude: number; longitude: number; accuracy: number | null; capturedAt: string }) {
  if (!validLocation(location)) throw Error('Location unavailable or stale.');
  return doseCheck(setup, attempt, 'geofence-check', { latitude: location.latitude, longitude: location.longitude, accuracyMeters: location.accuracy });
}
export async function submitDoseConsumption(setup: DoseSetup, attempt: DoseAttempt,
  checks: { bottle: boolean; face: boolean; location: boolean }, cameraConfirmation: boolean) {
  if (!cameraConfirmation || !checks.bottle || !checks.face || !checks.location ||
      attempt.bottleCheck !== 'passed' || attempt.faceCheck !== 'passed' || attempt.geofenceCheck !== 'passed') throw Error('Checks incomplete.');
  await ensureDoseConsents(setup.binding);
  return parseCompletion(await request(setup.binding, attemptPath(attempt, 'consumption'), 'POST',
    { attested: true }), setup.binding, attempt);
}
export const reportDoseIncident = (setup: DoseSetup, attempt: DoseAttempt, reason: string) => careFeed(async () => {
  if (!['bottle_mismatch', 'face_failed', 'outside_geofence'].includes(reason)) throw Error('Unsupported incident kind.');
  await requireCareFeature(setup.binding, 'takehome');
  const result = record(await request(setup.binding, CARE_ENDPOINTS.incidents, 'POST', { attemptId: attempt.id, kind: reason }));
  if (!incidentAccepted(result.incident, reason)) throw Error('Unconfirmed incident.');
  return true;
});
export const loadCareAlerts = (cursor?: string) => careFeed<CareAlertFeed>(async () => {
  const binding = await bindSession();
  const caps = await capabilities(binding);
  if (!caps.careAlerts) throw new MASEApiError('Care alerts unavailable.', 'contract-unsupported');
  void cursor;
  return parseCareAlerts(await request(binding, CARE_ENDPOINTS.alerts), binding, caps);
});
export const loadCareAlert = (id: string) => careFeed<{ alert: CareAlert; canAcknowledge: boolean }>(async () => {
  const binding = await bindSession();
  const caps = await capabilities(binding);
  if (!caps.careAlerts) throw new MASEApiError('Care alerts unavailable.', 'contract-unsupported');
  if (!validCareAlertId(id)) throw Error('Invalid alert ID.');
  const raw = scoped(await request(binding, `${CARE_ENDPOINTS.alerts}/${encodeURIComponent(id)}`), binding);
  const alert = parseCareAlert(raw.alert, binding);
  if (alert.id !== id) throw Error('Invalid alert.');
  return { alert, canAcknowledge: caps.acknowledgeCareAlerts };
});
export const mutateCareAlert = (id: string, action: 'read' | 'acknowledge') => careFeed(async () => {
  const binding = await bindSession();
  if (!validCareAlertId(id)) throw Error('Invalid alert ID.');
  const caps = await capabilities(binding);
  if (!caps.careAlerts || (action === 'acknowledge' && !caps.acknowledgeCareAlerts)) throw new MASEApiError('Not permitted.', 'unauthenticated', 403);
  const raw = scoped(await request(binding, `${CARE_ENDPOINTS.alerts}/${action}`, 'POST', { id }), binding);
  const alert = parseCareAlert(record(raw).alert, binding);
  if (alert.id !== id || (action === 'read' ? !alert.read : !alert.acknowledged)) throw Error('Unconfirmed alert update.');
  return alert;
});
export async function registerCarePush(token: string, platform: 'ios' | 'android', expectedBinding?: SessionBinding) {
  const binding = expectedBinding ?? await bindSession();
  if (!(await capabilities(binding)).push) throw new MASEApiError('Push unavailable.', 'contract-unsupported');
  const raw = record(record(await request(binding, CARE_ENDPOINTS.pushDevices, 'POST', { expoPushToken: token, platform })).device);
  if (raw.registered !== true) throw Error('Unconfirmed push registration.');
  return { binding, id: text(raw.id), token };
}
export const unregisterCarePush = async (binding: SessionBinding, token: string) => {
  const raw = record(await request(binding, `${CARE_ENDPOINTS.pushDevices}/unregister`, 'POST', { expoPushToken: token }));
  if (raw.unregistered !== true) throw Error('Unconfirmed push removal.');
};
