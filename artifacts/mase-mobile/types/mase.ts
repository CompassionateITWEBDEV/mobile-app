export type UserRole = 'patient' | 'staff';

export type CheckInStatus =
  | 'Not Checked In'
  | 'Checked In'
  | 'Waiting'
  | 'Ready'
  | 'In Session'
  | 'Completed';

export interface Appointment {
  id: string;
  title: string;
  dateLabel: string;
  timeLabel: string;
  locationLabel: string;
  eligibleForCheckIn: boolean;
  telehealthAvailable: boolean;
}

export interface ConversationMessage {
  id: string;
  body: string;
  sender: 'patient' | 'care-team';
  timestamp: string;
  state: 'sent' | 'delivered' | 'read';
  senderId?: string;
  recipientId?: string;
  counterpartId?: string;
  direction?: 'incoming' | 'outgoing';
}

export interface TakeHomeEvent {
  id: string;
  dateLabel: string;
  windowLabel: string;
  instruction: string;
  status: 'available' | 'verified' | 'failed';
}

export interface FieldVisit {
  id: string;
  patientLabel: string;
  visitType: string;
  scheduledLabel: string;
  locationLabel: string;
  status: 'Assigned' | 'In progress' | 'Completed';
  requiresLocation: boolean;
  tasks: Array<{ id: string; label: string; required: boolean; completed: boolean }>;
}

export interface DeviceRecord {
  id: string;
  name: string;
  modelLabel: string;
  status: 'Available' | 'Connected' | 'Disconnected' | 'Unknown' | 'Registered' | 'Inactive' | 'Revoked';
  battery?: number;
  kind?: 'wearable' | 'patient_device';
  connectionStatus?: string | null;
  pairingStatus?: string | null;
  registrationStatus?: string | null;
  lastSeenAt?: string | null;
  simulated?: boolean;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  timestamp: string;
  kind: 'appointment' | 'message' | 'take-home' | 'field-visit' | 'device' | 'intake' | 'check-in' | 'clinical';
  read: boolean;
  source?: 'intake_queue' | 'check_in' | 'clinical' | 'chart' | 'callback';
  acknowledged?: boolean;
  priority?: string;
}

export type IntakeAnswerValue = string | boolean | string[];
export type IntakeAnswerMap = Record<string, IntakeAnswerValue>;

export interface IntakeCondition {
  questionId: string;
  operator: 'equals' | 'includes';
  value: IntakeAnswerValue;
}

export interface IntakeItem {
  id: string;
  kind: 'content' | 'acknowledgement' | 'consent' | 'text' | 'single-choice' | 'multi-choice';
  title: string;
  body?: string;
  options?: Array<{ value: string; label: string }>;
  required: boolean;
  condition?: IntakeCondition;
}

export interface IntakeSection {
  id: string;
  title: string;
  description?: string;
  kind: 'orientation' | 'biopsychosocial';
  items: IntakeItem[];
}

export interface IntakeValidationIssue {
  itemId: string;
  message: string;
}

export interface IntakeMutationResult {
  intake: PatientIntake;
  validation: IntakeValidationIssue[];
}

export interface PatientIntake {
  id: string;
  version: string;
  status: 'not-started' | 'in-progress' | 'ready-for-review' | 'submitted';
  title: string;
  dueLabel?: string;
  completionPercentage: number;
  sections: IntakeSection[];
  savedAnswers: IntakeAnswerMap;
  submittedAtLabel?: string;
  portalHandoffMessage?: string;
}

export interface UserProfile {
  firstName: string;
  role: UserRole;
  organizationLabel: string;
  permissions: string[];
}

export interface TelehealthSession {
  url: string;
  expiresAt?: string;
  provider?: string;
}

export interface BioPsychoSocialDraft {
  social?: Record<string, string>;
  cultural?: Record<string, string>;
  biological?: Record<string, string>;
  psychological?: Record<string, string>;
  [key: string]: unknown;
}
