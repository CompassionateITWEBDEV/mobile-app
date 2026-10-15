import { date, flag, record, rows, text } from './careContract';
import { CLOCK_EVENTS, type ClockEventType, type ClockEvent, type ClockLocation, type ClockStatus } from '@/types/timeClock';

export const TIME_CLOCK = '/api/v1/mobile/time-clock';
export function parseClockType(value: unknown): ClockEventType {
  if (!CLOCK_EVENTS.includes(value as ClockEventType)) throw Error('Invalid clock event.');
  return value as ClockEventType;
}
export function parseAllowed(value: unknown): ClockEventType[] {
  return [...new Set(rows(value).map(parseClockType))];
}
const nullableText = (value: unknown) => value == null ? null : text(value);
export function parseClockEvent(value: unknown): ClockEvent {
  const r = record(value);
  const flagged = flag(r.flagged);
  const reason = nullableText(r.flag_reason);
  if (flagged && !reason) throw Error('Missing review reason.');
  return {
    id: text(r.id), event_type: parseClockType(r.event_type), event_timestamp: date(r.event_timestamp),
    flagged, flag_reason: reason, clock_location: nullableText(r.clock_location),
    verification_status: nullableText(r.verification_status), review_status: nullableText(r.review_status),
  };
}
export function parseClockStatus(value: unknown): ClockStatus {
  const r = record(value);
  if (!['not_clocked_in', 'clocked_in', 'on_break'].includes(String(r.status))) throw Error('Invalid clock status.');
  return {
    employee_id: text(r.employee_id), status: r.status as ClockStatus['status'],
    status_label: text(r.status_label), helper_text: text(r.helper_text),
    allowed_event_types: parseAllowed(r.allowed_event_types),
    latest_event: r.latest_event === null ? null : parseClockEvent(r.latest_event),
    server_time: date(r.server_time),
  };
}
export function validClockLocation(value: ClockLocation): boolean {
  if (value.location_status !== 'ok') return ['denied', 'unavailable', 'timeout'].includes(value.location_status) &&
    value.latitude === null && value.longitude === null && value.accuracy_m === null;
  return Number.isFinite(value.latitude) && Number.isFinite(value.longitude) && Number.isFinite(value.accuracy_m) &&
    value.latitude >= -90 && value.latitude <= 90 && value.longitude >= -180 && value.longitude <= 180 &&
    !(value.latitude === 0 && value.longitude === 0) && value.accuracy_m >= 0;
}
export function parseClockSaved(value: unknown, expected: ClockEventType) {
  const r = record(value);
  if (r.success !== true || r.event_type !== expected) throw Error('Punch not confirmed.');
  const eventRaw = record(r.event);
  const event = parseClockEvent({ ...eventRaw, flagged: r.flagged, flag_reason: r.flag_reason });
  if (event.event_type !== expected) throw Error('Unexpected recorded event.');
  const coords = { latitude: eventRaw.latitude, longitude: eventRaw.longitude, accuracy_m: eventRaw.accuracy_m };
  if (!validClockLocation({ ...coords, location_status: coords.latitude === null ? 'unavailable' : 'ok' } as ClockLocation)) {
    throw Error('Invalid recorded location.');
  }
  return { event, allowed: parseAllowed(r.allowed_event_types) };
}
export function parseClockHistory(value: unknown): ClockEvent[] {
  const r = record(value);
  if (r.error !== undefined) throw Error('History was not loaded.');
  return rows(r.events).map(parseClockEvent);
}
