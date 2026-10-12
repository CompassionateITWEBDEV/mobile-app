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
