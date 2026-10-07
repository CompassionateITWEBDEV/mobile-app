import type { Appointment } from '@/types/mase';

/** An ineligible future assignment must not block unassigned self check-in. */
export function getCheckInAppointmentId(appointment: Appointment | null): string | undefined {
  return appointment?.eligibleForCheckIn ? appointment.id : undefined;
}

/** Strict, allowlisted projection of the authoritative mobile assignment. */
export function parseAppointmentAssignment(value: unknown): Appointment | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('MASE returned an invalid appointment assignment.');
  }
  const record = value as Record<string, unknown>;
  if (record.appointment === null) return null;
  const item = record.appointment;
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new Error('MASE response is missing its appointment assignment.');
  }
  const row = item as Record<string, unknown>;
  const stringField = (key: string) => {
    const field = row[key];
    if (typeof field !== 'string' || !field.trim()) {
      throw new Error(`MASE appointment has invalid ${key}.`);
    }
    return field;
  };
  if (typeof row.eligibleForCheckIn !== 'boolean' || typeof row.telehealthAvailable !== 'boolean') {
    throw new Error('MASE appointment eligibility flags are invalid.');
  }
  return {
    id: stringField('id'),
    title: stringField('title'),
    dateLabel: stringField('dateLabel'),
    timeLabel: stringField('timeLabel'),
    locationLabel: stringField('locationLabel'),
    eligibleForCheckIn: row.eligibleForCheckIn,
    telehealthAvailable: row.telehealthAvailable,
  };
}
