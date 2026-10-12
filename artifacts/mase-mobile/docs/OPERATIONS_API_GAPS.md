# Live operations integration

The Devices, staff Alerts, Admin check-in queue and intake blockers now use the
mobile bearer endpoints documented on EMR main in
`docs/MOBILE_API_V1_CONTRACT.md`. The user confirmed the merged routes and
migrations are deployed at MASE EMR. The client retains its existing configured
base URL and session handling; no secrets or backend URLs are changed.

## Connected feeds

| Endpoint under `/api/v1/mobile` | Client behavior |
| --- | --- |
| `GET /devices` | Parses `{ devices }`. Shows actual device name/model, kind, registration, pairing, heartbeat connection status, battery and last-seen values. Unknown heartbeat/battery stays unknown. Server-marked simulated devices are labeled. No fabricated devices. |
| `GET /alerts` | Staff-only feed of intake, check-in and clinical alerts. Source filter uses `source=intake_queue\|check_in\|clinical`; acknowledged history uses `includeAcknowledged=true`. |
| `POST /alerts/read` | Sends exactly `{ id }`; verifies the returned alert identity and read flag, then refreshes. Never uses the messaging PATCH endpoint. |
| `POST /alerts/acknowledge` | Sends exactly `{ id }`; verifies the returned identity and acknowledged flag, then refreshes. EMR enforces the source-specific permission. Denials remain visible; no optimistic dismissal. |
| `GET /checkin/queue` | Reads `{ queue, appointments, stats }` and displays today's queue, location/biometric true/false/unknown flags, awaiting-check-in appointments, and server-calculated queue statistics. The server defines today's date; the client does not recalculate it. |
| `GET /intake/blockers?patient_id=<encoded-id>` | Joins actual pending intake rows with server-calculated blocker labels/actions and missing consent titles/required flags. Patient identity is checked against the row being enriched. No client-calculated clinical readiness. |

Intake still starts with `GET /intake/patients`, then
`GET /intake/progress?patient_id=...`, filtering server-stamped
`pending_staff_review` self-registration in pending orientation admissions.
Reads are bounded in batches of five and by the current admissions response
(up to the latest 100 admissions). Missing orientation progress remains unknown.

## Role boundaries

The Admin **screen** remains narrower than the backend queue capability:
authenticated `actorType: "staff"` **and exact** `actor.role: "admin"`.
Patient and ordinary-staff sessions cannot mount Admin or start its loaders.
The EMR endpoint itself also accepts super-admin and check-in-read permissions;
that does not automatically widen this app's requested Admin visibility.

`GET /alerts` and both alert mutations require staff tokens. The patient Alerts
surface explicitly explains this boundary; it does not send patient tokens to
the staff feed or show staff alerts as patient notifications.

The Devices endpoint supports both actor types; the existing staff Devices and
Smart glasses entry points remain unchanged. Authorization and tenant/recipient
isolation always remain EMR-owned.

Acknowledging an intake alert may dismiss that blocker from the default alert
list. It does not admit a patient or change a check-in's status. The UI confirms
acknowledgement and reflects only successful server results. Viewing a computed
blocker is not a client authorization to complete its clinical action.

## Explicit empty and error behavior

- A successful empty list is genuinely empty, not an unavailable feed.
- 404 remains an explicit unavailable state for deployments without a route or
  an intake that has moved away. 401/403 remain authorization errors; other
  failures remain errors with retry.
- A failed individual blocker read preserves that patient's intake row, with
  blockers explicitly unknown/error rather than zero blockers or fabricated
  readiness. Other sections and patients continue to display.
- Feeds refresh on focus, manual refresh and every 60 seconds while focused.
  Mutation and refresh results are invalidated on logout/unmount. Polling does
  not race pending alert mutations.
- Only display fields are projected. Device tokens/pairing secrets, phone
  numbers, raw clinical metadata, images, coordinates, assessments and setup
  credentials are not retained in operational models. No PHI is logged.

## Remaining hardware limitation

Device visibility is now live. Mobile BLE pairing/scan/connect actions remain
disabled because these feed endpoints do not establish a native hardware
connection or provide a pairing contract. A paired device or active phone
registration is never labeled connected unless the EMR heartbeat explicitly
reports it.

## Validation

`test:operations` covers real response shapes, bearer paths, filters, alert
mutation bodies/identities, strict Admin access, nullable flags, sensitive-field
projection, per-patient blocker failure, and empty/404/authorization distinctions.
Browser tests use synthetic contract fixtures and do not themselves prove
production tenant connectivity. Web and native build checks do not publish.
