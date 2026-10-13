import type { MASEActorMetadata } from './session';

export interface AccountDeletionEligibility {
  patientId: string;
  organizationId: string;
  registrationSource: 'self_signup' | 'staff_invite' | 'staff_created' | null;
  eligible: boolean;
}

export interface AccountDeletionResult {
  status: 'deletion_requested';
  loginDisabled: true;
  clinicalRecordsRetained: true;
}

function ownPatient(value: unknown, actor: MASEActorMetadata): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid account response.');
  const raw = value as Record<string, unknown>;
  if (actor.actorType !== 'patient' || raw.patientId !== actor.id || raw.organizationId !== actor.organizationId) {
    throw new Error('Invalid account identity.');
  }
  return raw;
}

/** Eligibility is explicit EMR truth, never inferred from admission status or a role. */
export function parseAccountDeletionEligibility(value: unknown, actor: MASEActorMetadata): AccountDeletionEligibility {
  const raw = ownPatient(value, actor);
  if (raw.registrationSource !== 'self_signup' && raw.registrationSource !== 'staff_invite' &&
      raw.registrationSource !== 'staff_created' && raw.registrationSource !== null) {
    throw new Error('Invalid account origin.');
  }
  if (typeof raw.canDeleteAccount !== 'boolean') throw new Error('Invalid account eligibility.');
  return {
    patientId: actor.id,
    organizationId: actor.organizationId,
    registrationSource: raw.registrationSource,
    eligible: raw.registrationSource === 'self_signup' && raw.canDeleteAccount,
  };
}

export function parseAccountDeletionResult(value: unknown, actor: MASEActorMetadata): AccountDeletionResult {
  const raw = ownPatient(value, actor);
  if (raw.status !== 'deletion_requested' || raw.loginDisabled !== true || raw.clinicalRecordsRetained !== true) {
    throw new Error('Account deletion was not confirmed.');
  }
  return { status: 'deletion_requested', loginDisabled: true, clinicalRecordsRetained: true };
}
