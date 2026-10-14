import type { AppNotification, DeviceRecord } from '@/types/mase';
import type { AdminQueue, IntakeQueueItem } from '@/types/operations';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid mobile feed.');
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid mobile feed field.');
  return value;
}
function nullableText(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== 'string') throw new Error('Invalid mobile feed field.');
  return value;
}
function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('Invalid mobile feed flag.');
  return value;
}
function triState(value: unknown): boolean | null {
  return value == null ? null : boolean(value);
}
function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Invalid mobile feed number.');
  return value;
}
function rows(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid mobile feed list.');
  return value;
}
function patientLabel(row: Record<string, unknown>): string {
  return [nullableText(row.firstName), nullableText(row.lastName)].filter(Boolean).join(' ') || 'Patient name unavailable';
}

/** Allowlist projection: do not retain token, pairing secret, phone or raw clinical fields. */
export function parseDevices(value: unknown): DeviceRecord[] {
  return rows(object(value).devices).map((entry) => {
    const row = object(entry);
    if ((row.kind !== 'wearable' && row.kind !== 'patient_device') ||
        (row.source !== 'wearable_devices' && row.source !== 'patient_registered_devices')) throw new Error('Invalid device kind.');
    const connection = nullableText(row.connectionStatus);
    const registration = nullableText(row.registrationStatus);
    const pairing = nullableText(row.pairingStatus);
    const battery = row.batteryLevelPct == null ? undefined : number(row.batteryLevelPct);
    if (battery != null && battery > 100) throw new Error('Invalid battery level.');
    boolean(row.active);
    return {
      id: text(row.id), name: nullableText(row.name) || 'Unnamed device',
      modelLabel: nullableText(row.model) || nullableText(row.deviceType) || 'Model unavailable',
      kind: row.kind, connectionStatus: connection, pairingStatus: pairing, registrationStatus: registration,
      lastSeenAt: nullableText(row.lastSeenAt), simulated: boolean(row.simulated), battery,
      // Never equate a paired device or active phone registration with a live connection.
      status: pairing === 'revoked' ? 'Revoked' : connection === 'online' || connection === 'connected' ? 'Connected'
        : connection === 'offline' || connection === 'disconnected' ? 'Disconnected'
          : registration === 'active' ? 'Registered' : registration === 'inactive' ? 'Inactive' : 'Unknown',
    };
  });
}

export function parseAlert(value: unknown): AppNotification {
  const row = object(value);
  if (!['intake_queue', 'check_in', 'clinical', 'chart', 'callback'].includes(String(row.source))) throw new Error('Invalid alert source.');
  return {
    id: text(row.id), source: row.source as AppNotification['source'], title: text(row.title),
    body: text(row.message), timestamp: nullableText(row.createdAt) || 'Time unavailable',
    kind: row.source === 'intake_queue' ? 'intake' : row.source === 'check_in' ? 'check-in' : 'clinical',
    priority: text(row.priority), read: boolean(row.read), acknowledged: boolean(row.acknowledged),
  };
}
export function parseAlerts(value: unknown): AppNotification[] {
  // Chart/callback records have their own care-alert list/detail and actions.
  return rows(object(value).alerts).filter((entry) => !['chart', 'callback'].includes(String(object(entry).source))).map(parseAlert);
}
export function parseAlertMutation(value: unknown, id: string): AppNotification {
  const alert = parseAlert(object(value).alert);
  if (alert.id !== id) throw new Error('Invalid alert identity.');
  return alert;
}

export function parseAdminQueue(value: unknown): AdminQueue {
  const raw = object(value);
  const stats = object(raw.stats);
  return {
    queue: rows(raw.queue).map((entry) => {
      const row = object(entry);
      return {
        id: text(row.id), patientLabel: patientLabel(row), checkInTime: text(row.checkInTime),
        status: text(row.status), queuePosition: number(row.queuePosition),
        locationVerified: triState(row.locationVerified), biometricVerified: triState(row.biometricVerified),
      };
    }),
    appointments: rows(raw.appointments).map((entry) => {
      const row = object(entry);
      return { id: text(row.appointmentId), patientLabel: patientLabel(row), time: nullableText(row.appointmentTime),
        type: text(row.appointmentType), status: text(row.status) };
    }),
    stats: {
      totalWaiting: number(stats.totalWaiting), averageWaitTime: number(stats.averageWaitTime),
      longestWaitTime: number(stats.longestWaitTime), patientsServedToday: number(stats.patientsServedToday),
      currentServiceRate: stats.currentServiceRate == null ? null : number(stats.currentServiceRate),
      estimatedClearTime: text(stats.estimatedClearTime),
    },
  };
}

export function applyIntakeBlockers(item: IntakeQueueItem, value: unknown): IntakeQueueItem | null {
  const raw = object(value);
  if (raw.patientId !== item.patientId) throw new Error('Invalid blocker patient identity.');
  boolean(raw.pending);
  if (!raw.pending || raw.admissionStatus !== 'pending_orientation') return null;
  const blockerActions = rows(raw.blockers).map((entry) => {
    const row = object(entry);
    return { label: text(row.label), action: nullableText(row.action) };
  });
  const missingConsents = rows(raw.missingConsents).map((entry) => {
    const row = object(entry);
    return { formKey: text(row.formKey), title: text(row.title), required: boolean(row.required) };
  });
  return { ...item, blockersAvailable: true, blockers: blockerActions.map((blocker) => blocker.label),
    blockerActions, missingConsents, blockersError: undefined };
}
