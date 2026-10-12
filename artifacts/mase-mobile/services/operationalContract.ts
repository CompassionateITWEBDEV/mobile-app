import type { IntakeQueueItem } from '@/types/operations';
import type { MASEActorMetadata } from './session';

export function isAdminActor(actor: MASEActorMetadata | null): boolean {
  return actor?.actorType === 'staff' && actor.role === 'admin';
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid intake response.');
  return value as Record<string, unknown>;
}

export function parseIntakeCandidates(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Invalid intake admissions response.');
  return value.map((entry) => {
    const row = record(entry);
    if (typeof row.id !== 'string' || !row.id || typeof row.patient_id !== 'string' || !row.patient_id || typeof row.status !== 'string') {
      throw new Error('Invalid intake admission.');
    }
    const patient = row.patients == null ? {} : record(row.patients);
    return {
      id: row.id, patientId: row.patient_id, status: row.status,
      patientLabel: [patient.first_name, patient.last_name].filter((part): part is string => typeof part === 'string').join(' ') || 'Intake patient',
    };
  }).filter((row) => row.status === 'pending_orientation');
}

/** Project only queue display fields; never retain setup secrets or assessments. */
export function parseIntakeQueueItem(
  candidate: ReturnType<typeof parseIntakeCandidates>[number],
  value: unknown,
): IntakeQueueItem | null {
  const raw = record(value);
  const admission = raw.admission == null ? null : record(raw.admission);
  const progress = raw.progress == null ? null : record(raw.progress);
  if (!admission || admission.status !== 'pending_orientation') return null;
  if (admission.patient_id !== candidate.patientId) throw new Error('Invalid intake admission identity.');
  const setupValue = admission.src_otp_setup ?? progress?.src_otp_setup;
  if (setupValue == null) return null;
  const setup = record(setupValue);
  if (setup.mobile_self_registration == null) return null;
  const registration = record(setup.mobile_self_registration);
  if (registration.review_status !== 'pending_staff_review' || registration.admitted === true ||
      (registration.source !== 'self_signup' && registration.source !== 'staff_invite')) return null;
  const percent = progress?.orientation_progress;
  if (percent != null && (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100)) {
    throw new Error('Invalid intake progress.');
  }
  // PR #619 does not return computed Smart Onboarding blockers on staff mobile
  // reads. Pending review is server-stamped; do not infer clinical readiness.
  return {
    id: candidate.id, patientId: candidate.patientId, patientLabel: candidate.patientLabel,
    progress: typeof percent === 'number' ? percent : null, progressUnavailable: false,
    reviewStatus: 'pending_staff_review', blockers: ['Pending staff review'], blockersAvailable: false,
  };
}
