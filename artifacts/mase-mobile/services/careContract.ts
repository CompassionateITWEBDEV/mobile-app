import type { CareAlert, CareAlertFeed, CareCapabilities, DoseAssignment, DoseAttempt, DoseCheck, DoseCompletion, MobileConsent, MobileFeature, SessionBinding, SessionConsents } from '@/types/care';

export const CARE_ENDPOINTS = {
  capabilities: '/api/v1/mobile/capabilities', consents: '/api/v1/mobile/consents',
  assignments: '/api/v1/mobile/takehome/assignments', attempts: '/api/v1/mobile/takehome/attempts',
  incidents: '/api/v1/mobile/takehome/incidents', alerts: '/api/v1/mobile/alerts',
  pushDevices: '/api/v1/mobile/push/devices',
} as const;
export const MOBILE_FEATURES: MobileFeature[] = ['accountDeletion', 'consents', 'takehome', 'alerts', 'pushDevices',
  'checkIn', 'checkInQueue', 'intake', 'devices', 'appointments', 'messages', 'telehealth', 'evv', 'evaSessions'];
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid EMR response.');
  return value as Record<string, unknown>;
}
export function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 8000) throw Error('Invalid EMR field.');
  return value;
}
export function flag(value: unknown): boolean {
  if (typeof value !== 'boolean') throw Error('Invalid EMR flag.');
  return value;
}
export function date(value: unknown): string {
  const result = text(value);
  if (!Number.isFinite(Date.parse(result))) throw Error('Invalid EMR timestamp.');
  return result;
}
const nullableDate = (value: unknown) => value == null ? null : date(value);
export function rows(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw Error('Invalid EMR list.');
  return value;
}
// Live routes authorize from the bearer JWT; they don't echo an actor envelope.
// If optional identity fields ARE returned, reject a conflicting identity.
export function scoped(value: unknown, binding: SessionBinding): Record<string, unknown> {
  const raw = record(value);
  if ((raw.actorId !== undefined && raw.actorId !== binding.actorId) ||
      (raw.organizationId !== undefined && raw.organizationId !== binding.organizationId) ||
      (raw.actorType !== undefined && raw.actorType !== binding.actorType)) throw Error('Invalid response scope.');
  return raw;
}
export function parseCapabilities(value: unknown, binding: SessionBinding): CareCapabilities {
  const raw = scoped(value, binding);
  if (raw.actorType !== binding.actorType || raw.organizationId !== binding.organizationId) throw Error('Invalid capability scope.');
  const source = record(raw.features);
  const features = Object.fromEntries(MOBILE_FEATURES.map((key) => [key, flag(source[key])])) as Record<MobileFeature, boolean>;
  // Optional extension: old capabilities must keep working, never enable implicitly.
  features.staffTimeClock = source.staffTimeClock === undefined ? false : flag(source.staffTimeClock);
  return { features, careAlerts: features.alerts, acknowledgeCareAlerts: features.alerts,
    takeHome: features.takehome && binding.actorType === 'patient', push: features.pushDevices };
}
export function parseConsent(value: unknown): MobileConsent {
  const raw = record(value);
  if (!['facial_biometric', 'location', 'eva_recording'].includes(String(raw.consentKey)) ||
      ![null, 'consented', 'declined'].includes(raw.decision as null | string)) throw Error('Invalid consent.');
  return { consentKey: raw.consentKey as MobileConsent['consentKey'], title: text(raw.title),
    documentVersion: text(raw.documentVersion), text: text(raw.text),
    decision: raw.decision as MobileConsent['decision'], signedAt: nullableDate(raw.signedAt) };
}
export function parseConsents(value: unknown, binding: SessionBinding): SessionConsents {
  if (binding.actorType !== 'patient') throw Error('Patient consent access required.');
  const items = rows(scoped(value, binding).consents).map(parseConsent);
  if (new Set(items.map((item) => item.consentKey)).size !== items.length) throw Error('Duplicate consent.');
  const granted = (key: MobileConsent['consentKey']) => items.some((item) => item.consentKey === key && item.decision === 'consented' && item.signedAt !== null);
  return { items, facialBiometric: granted('facial_biometric'), location: granted('location'),
    eva: granted('eva_recording'), evaVersion: items.find((item) => item.consentKey === 'eva_recording')?.documentVersion ?? null };
}
export function parseAssignments(value: unknown, binding: SessionBinding): DoseAssignment[] {
  if (binding.actorType !== 'patient') throw Error('Patient access required.');
  return rows(scoped(value, binding).assignments).map((value) => {
    const raw = scoped(value, binding);
    if (raw.kind !== 'bottle' || (raw.patientId !== undefined && raw.patientId !== binding.actorId)) throw Error('Invalid assignment.');
    const id = text(raw.id);
    const medication = raw.medicationName == null ? 'Assigned dose' : text(raw.medicationName);
    if (raw.doseAmount != null && (typeof raw.doseAmount !== 'number' || !Number.isFinite(raw.doseAmount) || raw.doseAmount < 0)) throw Error('Invalid dose amount.');
    return { id, bottleId: id, label: `${medication}${raw.bottleNumber == null ? '' : ` · Bottle ${raw.bottleNumber}`}`,
      instruction: [raw.doseAmount == null ? null : `${raw.doseAmount} ${text(raw.doseUnit)}`, raw.scheduledDate == null ? null : text(raw.scheduledDate)].filter(Boolean).join(' · ') };
  });
}
export function parseAttempt(value: unknown, binding: SessionBinding, assignment: Pick<DoseAssignment, 'id' | 'bottleId'>): DoseAttempt {
  const raw = record(scoped(value, binding).attempt);
  if (raw.bottleId !== assignment.bottleId) throw Error('Invalid attempt bottle.');
  for (const key of ['bottleCheck', 'faceCheck', 'geofenceCheck']) {
    if (!['pending', 'passed', 'failed'].includes(String(raw[key]))) throw Error('Invalid check state.');
  }
  if (!['pending', 'recorded'].includes(String(raw.consumption))) throw Error('Invalid consumption state.');
  return { id: text(raw.id), assignmentId: assignment.id, bottleId: assignment.bottleId, status: text(raw.status),
    bottleCheck: raw.bottleCheck as DoseAttempt['bottleCheck'], faceCheck: raw.faceCheck as DoseAttempt['faceCheck'],
    geofenceCheck: raw.geofenceCheck as DoseAttempt['geofenceCheck'], consumption: raw.consumption as DoseAttempt['consumption'] };
}
export function incidentAccepted(value: unknown, kind: string): boolean {
  if (value === undefined) return false;
  const raw = record(value);
  return !!text(raw.id) && raw.kind === kind;
}
export function parseCheck(value: unknown, binding: SessionBinding, prior: DoseAttempt, stage: 'bottle' | 'face' | 'location'): DoseCheck {
  const raw = scoped(value, binding);
  const attempt = parseAttempt(raw, binding, { id: prior.assignmentId, bottleId: prior.bottleId });
  if (attempt.id !== prior.id || attempt.consumption !== 'pending') throw Error('Invalid verification attempt.');
  const field = stage === 'bottle' ? 'bottleCheck' : stage === 'face' ? 'faceCheck' : 'geofenceCheck';
  const passed = flag(raw[stage === 'bottle' ? 'matched' : stage === 'face' ? 'verified' : 'inside']);
  if (attempt[field] !== (passed ? 'passed' : 'failed')) throw Error('Inconsistent check result.');
  if (passed && stage === 'face' && raw.livenessPassed !== true) throw Error('Liveness unconfirmed.');
  if (stage !== 'bottle' && attempt.bottleCheck !== 'passed') throw Error('Bottle check incomplete.');
  if (stage === 'location' && attempt.faceCheck !== 'passed') throw Error('Face check incomplete.');
  const kind = stage === 'bottle' ? 'bottle_mismatch' : stage === 'face' ? 'face_failed' : 'outside_geofence';
  return { attemptId: attempt.id, passed, attempt, staffAlertAccepted: !passed && incidentAccepted(raw.incident, kind) };
}
export function parseCompletion(value: unknown, binding: SessionBinding, prior: DoseAttempt): DoseCompletion {
  const raw = scoped(value, binding);
  const attempt = parseAttempt(raw, binding, { id: prior.assignmentId, bottleId: prior.bottleId });
  if (raw.recorded !== true || attempt.id !== prior.id || attempt.consumption !== 'recorded' ||
      attempt.bottleCheck !== 'passed' || attempt.faceCheck !== 'passed' || attempt.geofenceCheck !== 'passed') throw Error('Unconfirmed consumption.');
  return { status: 'recorded', attemptId: attempt.id, bottleId: attempt.bottleId,
    biometricPassed: true, locationResult: 'inside', recordedAt: date(raw.consumedAt) };
}
export const validCareAlertId = (id: unknown): id is string => typeof id === 'string' && /^(chart|callback):[a-zA-Z0-9_-]{1,128}$/.test(id);
export function parseCareAlert(value: unknown, binding: SessionBinding): CareAlert {
  const raw = scoped(value, binding);
  if (!validCareAlertId(raw.id) || !['chart', 'callback'].includes(String(raw.source)) ||
      !String(raw.id).startsWith(`${raw.source}:`) ||
      (binding.actorType === 'patient' && raw.patientId !== binding.actorId)) throw Error('Invalid alert scope.');
  if (!['normal', 'low', 'medium', 'high', 'urgent'].includes(String(raw.priority))) throw Error('Invalid alert priority.');
  return { id: raw.id, category: raw.source === 'chart' ? 'chart_precaution' : 'callback_policy',
    title: text(raw.title), body: text(raw.message), createdAt: nullableDate(raw.createdAt), dueAt: nullableDate(raw.dueAt),
    priority: raw.priority === 'high' || raw.priority === 'urgent' ? raw.priority : 'normal',
    read: flag(raw.read), acknowledged: flag(raw.acknowledged) };
}
export function parseCareAlerts(value: unknown, binding: SessionBinding, caps: CareCapabilities): CareAlertFeed {
  return { alerts: rows(scoped(value, binding).alerts).filter((value) => {
    const source = record(value).source;
    if (binding.actorType === 'patient' && source !== 'chart' && source !== 'callback') throw Error('Invalid patient alert source.');
    return source === 'chart' || source === 'callback';
  }).map((value) => parseCareAlert(value, binding)), nextCursor: null, canAcknowledge: caps.acknowledgeCareAlerts };
}
export function normalizeEvaPhone(value: string | undefined): string | null {
  const normalized = value?.replace(/[ ()-]/g, '');
  return normalized && /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}
export function validLocation(value: { latitude: number; longitude: number; accuracy: number | null; capturedAt: string }): boolean {
  const age = Date.now() - Date.parse(value.capturedAt);
  return Number.isFinite(value.latitude) && Math.abs(value.latitude) <= 90 && Number.isFinite(value.longitude) &&
    Math.abs(value.longitude) <= 180 && value.accuracy !== null && Number.isFinite(value.accuracy) &&
    value.accuracy >= 0 && age >= -5000 && age <= 60000;
}
