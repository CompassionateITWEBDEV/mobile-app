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
}

export interface ConversationMessage {
  id: string;
  body: string;
  sender: 'patient' | 'care-team';
  timestamp: string;
  state: 'sent' | 'delivered' | 'read';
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
}

export interface DeviceRecord {
  id: string;
  name: string;
  modelLabel: string;
  status: 'Available' | 'Connected' | 'Disconnected';
  battery?: number;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  timestamp: string;
  kind: 'appointment' | 'message' | 'take-home' | 'field-visit' | 'device';
  read: boolean;
}

export interface UserProfile {
  firstName: string;
  role: UserRole;
  organizationLabel: string;
  permissions: string[];
}