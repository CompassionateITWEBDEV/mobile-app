# Staff time clock — mobile integration

Uses the exact supplied mobile contract, through the existing configured MASE
bearer client. No companion backend, database changes, or published deployment.

## Capability integration requirement

Home, navigator, screen, and API adapter require staff access and
`features.staffTimeClock === true`. Missing defaults to false without breaking
the original capabilities. Mock mode cannot enter this screen.

The reviewed EMR time-clock PR and current upstream capabilities source do not
expose a clock capability. **EMR must expose `features.staffTimeClock: true` for
authorized staff, or confirm another exact flag name before activation.**
The app does not infer clock permission from EVV, HR role names, or successful
login. No backend flag was added here.

## Requests

All use the existing staff bearer JWT. No organization ID, employee ID, role,
or patient selector is sent. The returned HR employee ID is not assumed to
equal the authenticated user ID.

- `GET /api/v1/mobile/time-clock/status` — no body.
- `GET /api/v1/mobile/time-clock/history?limit=100` — no body; server's maximum.
- `POST /api/v1/mobile/time-clock/events`:

```ts
{
  event_type: "clock_in" | "clock_out" | "break_start" | "break_end",
  latitude: number | null,
  longitude: number | null,
  accuracy_m: number | null,
  location_status: "ok" | "denied" | "unavailable" | "timeout"
}
```

Only those five fields are projected into the body. No invented idempotency
key, captured timestamp, consent record, or biometric proof is sent.

## Location behavior

The ordinary OS foreground permission prompt is requested only on a deliberate
punch, never screen load. No separate consent screen, facial authentication,
continuous tracking, or background location permission.

A fresh single fix is attempted, with a 15-second acquisition timeout. Fixes
older than 30 seconds, unknown accuracy, invalid coordinates, and `0,0` become
`unavailable`, with all three GPS values null; the event is still submitted.
Permission denial and timeout use their corresponding exact status strings.
Native denial/timeout error codes are mapped as well.

Poor accuracy, including >100 m, is sent unchanged with `location_status:"ok"`.
There is no distance calculation or client-side geofence/accuracy rejection.
The server decides whether to flag a recorded punch.

## Response semantics

- Status uses `status`, `status_label`, `helper_text`, `latest_event`,
  `server_time`, and `allowed_event_types`. Unknown or failed status is never
  displayed as clocked out.
- An HTTP 200 event response requires `success:true`, a matching event type,
  event ID/timestamp, valid returned coordinate shape, explicit flag fields,
  and valid next actions.
- Both flagged and unflagged 200 responses mean **saved**. Flagged reasons are
  non-blocking notices for supervisor review, not request errors or payroll
  approval. Flagged events do not disable otherwise permitted next actions.
- A 409 is **not saved**. Its `allowed_event_types` controls enabled actions.
  The transport preserves only the validated four-value action list, not the
  raw error body. Read-only reconciliation preserves this list for the
  conflict; a later manual/poll refresh can reconcile current status.
- 400/401/403/500, malformed responses, and network/timeout results never
  manufacture a punch. A missing HR employee shows administrator guidance.
  Mutations are never automatically retried or replayed offline.
- History 500/error envelopes with `events:[]` show **History unavailable**,
  not an empty successful history. Genuine `{events:[]}` is an empty result.
- Approved and rejected verification statuses are distinct even when
  `flagged:false`.

## UI and privacy

Staff Home opens a separate Time clock screen with Clock In, Clock Out,
Start Break, End Break, refresh, current status/since time, and Today/Recent
history. Buttons use only server-allowed event types. Concurrent taps are
suppressed. True background/blur/logout clears sensitive view state and
invalidates pending results; permission-dialog inactivity does not cancel
the user's punch. An outstanding operation is not unlocked by backgrounding.

The contract has no practice timezone. Today and displayed times explicitly
use device-local time, anchored to `server_time`; Recent exposes the returned
bounded history. The UI does not claim an unlimited or practice-local history.

Raw GPS is not projected into status/history UI data, logged, or persisted.
No time-clock data enters AsyncStorage, SecureStore, analytics, or local storage.

## Verification and limits

Regression checks cover exact requests, all four events, all no-GPS reasons,
poor accuracy, flagged success, 409 actions, error/history envelopes, optional
capabilities, session races, duplicate taps, permission-dialog/background
handling, transport behavior and staff guards.

Typecheck and the regression suite passed. Unauthenticated live GET status
and history probes returned JSON 401. This does not establish authenticated
live correctness. No live punch was submitted.

An isolated mobile-browser fixture journey passed all four punch actions,
denied GPS, synthetic poor accuracy (175 m), saved-but-flagged notices, 409
allowed actions, event/history failures, approved/rejected history, logout,
and missing/false flag/patient access denial. No external EMR traffic occurred.
It found a stale conflict notice after manual refresh; the hook now clears that
notice on successful status reconciliation, covered by a regression assertion.

Physical iOS/Android GPS, OS prompts, real accuracy/timeout behavior, and live
HR account isolation/manager review still require authorized testing.
