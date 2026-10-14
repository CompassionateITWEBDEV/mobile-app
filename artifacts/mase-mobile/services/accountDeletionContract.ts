import type { MASEActorMetadata } from './session';

export interface AccountDeletionEligibility {
  patientId: string;
  organizationId: string;
  registrationSource: 'self_signup' | 'staff_invite' | 'staff_created' | null;
  eligible: boolean;
  reason: 'self_signup' | 'not_self_signup' | 'already_requested';
  deletionRequestedAt: string | null;
}

export interface AccountDeletionResult {
  status: 'deletion_requested';
  loginDisabled: true;
  clinicalRecordsRetained: true;
}

function ownPatient(value: unknown, actor: MASEActorMetadata): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid account response.');
  const raw = value as Record<string, unknown>;
  if (actor.actorType !== 'patient' || (raw.patientId !== undefined && raw.patientId !== actor.id) ||
      (raw.organizationId !== undefined && raw.organizationId !== actor.organizationId)) {
    throw new Error('Invalid account identity.');
  }
  return raw;
}

/** Eligibility is explicit EMR truth, never inferred from admission status or a role. */
export function parseAccountDeletionEligibility(value: unknown, actor: MASEActorMetadata): AccountDeletionEligibility {
  const raw = ownPatient(value, actor);
  if (!['self_signup', 'not_self_signup', 'already_requested'].includes(String(raw.reason)) ||
      typeof raw.eligible !== 'boolean' || raw.clinicalRecordsRetained !== true) throw Error('Invalid account eligibility.');
  if (raw.deletionRequestedAt !== null && (typeof raw.deletionRequestedAt !== 'string' ||
      !Number.isFinite(Date.parse(raw.deletionRequestedAt)))) throw Error('Invalid deletion timestamp.');
  return {
    patientId: actor.id,
    organizationId: actor.organizationId,
    registrationSource: raw.reason === 'self_signup' ? 'self_signup' : null,
    eligible: raw.reason === 'self_signup' && raw.eligible,
    reason: raw.reason as AccountDeletionEligibility['reason'],
    deletionRequestedAt: raw.deletionRequestedAt as string | null,
  };
}

export function parseAccountDeletionResult(value: unknown, actor: MASEActorMetadata): AccountDeletionResult {
  const raw = ownPatient(value, actor);
  if (raw.ok !== true || raw.status !== 'deletion_requested' || raw.loginDisabled !== true || raw.clinicalRecordsRetained !== true) {
    throw new Error('Account deletion was not confirmed.');
  }
  return { status: 'deletion_requested', loginDisabled: true, clinicalRecordsRetained: true };
}
