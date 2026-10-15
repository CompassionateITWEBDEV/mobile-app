import type { SessionBinding } from './care';

export const CLOCK_EVENTS = ['clock_in', 'clock_out', 'break_start', 'break_end'] as const;
export type ClockEventType = typeof CLOCK_EVENTS[number];
export type ClockLocation =
  | { location_status: 'ok'; latitude: number; longitude: number; accuracy_m: number }
  | { location_status: 'denied' | 'unavailable' | 'timeout'; latitude: null; longitude: null; accuracy_m: null };
export interface ClockEvent {
  id: string;
  event_type: ClockEventType;
  event_timestamp: string;
  flagged: boolean;
  flag_reason: string | null;
  clock_location: string | null;
  verification_status: string | null;
  review_status: string | null;
}
export interface ClockStatus {
  employee_id: string;
  status: 'not_clocked_in' | 'clocked_in' | 'on_break';
  status_label: string;
  helper_text: string;
  allowed_event_types: ClockEventType[];
  latest_event: ClockEvent | null;
  server_time: string;
}
export interface ClockSnapshot {
  binding: SessionBinding;
  status: ClockStatus;
  history: ClockEvent[] | null;
  historyError: string | null;
}
export type ClockOutcome =
  | { kind: 'saved'; event: ClockEvent; allowed: ClockEventType[] }
  | { kind: 'conflict'; message: string; allowed: ClockEventType[] }
  | { kind: 'error'; message: string };
export const CLOCK_LABELS: Record<ClockEventType, string> = {
  clock_in: 'Clock In', clock_out: 'Clock Out', break_start: 'Start Break', break_end: 'End Break',
};
