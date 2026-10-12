export type Feed<T> =
  | { status: 'available'; data: T }
  | { status: 'not-available'; message: string }
  | { status: 'error'; message: string };

export interface IntakeQueueItem {
  id: string;
  patientId: string;
  patientLabel: string;
  progress: number | null;
  progressUnavailable: boolean;
  reviewStatus: 'pending_staff_review';
  blockers: string[];
  blockersAvailable: boolean;
  blockerActions: Array<{ label: string; action: string | null }>;
  missingConsents: Array<{ formKey: string; title: string; required: boolean }>;
  blockersError?: string;
}

export interface AdminCheckIn {
  id: string;
  patientLabel: string;
  checkInTime: string;
  status: string;
  queuePosition: number;
  locationVerified: boolean | null;
  biometricVerified: boolean | null;
}

export interface AlertFilters {
  source?: 'intake_queue' | 'check_in' | 'clinical';
  includeAcknowledged?: boolean;
}

export interface AdminQueue {
  queue: AdminCheckIn[];
  appointments: Array<{ id: string; patientLabel: string; time: string | null; type: string; status: string }>;
  stats: {
    totalWaiting: number;
    averageWaitTime: number;
    longestWaitTime: number;
    patientsServedToday: number;
    currentServiceRate: number | null;
    estimatedClearTime: string;
  };
}
