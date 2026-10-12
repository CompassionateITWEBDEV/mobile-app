# Live operations integration and EMR API gaps

The client uses the existing configured MASE base URL and mobile bearer session.
No backend URLs, secrets, cookie auth, or authorization checks are changed.

The source reviewed is `docs/MOBILE_API_V1_CONTRACT.md` and the route handlers
at the head of EMR PR #619. The PR was open, not merged, at review time.
Do not assume its deployment availability.

## Connected intake reads

Admin access requires a live authenticated `actorType: "staff"` **and exactly**
`actor.role: "admin"` from login/restored actor metadata. The actor type remains
staff; patients and ordinary staff cannot mount the admin route or start its
loaders. EMR remains responsible for token validation and tenant isolation.

- `GET /api/v1/mobile/intake/patients`: raw array of admissions with `patients`
  summaries. Filter to `status: "pending_orientation"`.
- `GET /api/v1/mobile/intake/progress?patient_id=<encoded-id>`: `{ admission,
  progress }`. Include only server-stamped `src_otp_setup.mobile_self_registration`
  with `source` of `self_signup` or `staff_invite`, `review_status` of
  `pending_staff_review`, and not admitted. Display `orientation_progress` when
  returned, otherwise **unknown**, never a fabricated zero.
- Only display-field projections are retained: admission/patient identifiers,
  patient label, progress, pending review. Setup secrets, contact details,
  media URLs, and assessment answers are not retained in the queue model.
- Reads are bounded in batches of five and limited by the EMR admissions page
  (currently up to 100 admissions). The client does not claim all-tenant totals.
- Feeds reload on focus, manual refresh, and every 60 seconds while focused.
  In-flight results are invalidated on logout and unmount.
- 404 and missing-contract errors show **Not available yet**. 401/403 remain
  authorization errors; other failures remain errors. No fallback mock rows.

The staff progress response does **not** contain server-calculated Smart
Onboarding blockers. The queue displays the server-stamped pending review
blocker and labels additional required blockers as unavailable, rather than
duplicating clinical readiness logic in the client.

## Missing EMR endpoints

The following are **requested contracts**, not existing or silently guessed
routes. The app does not probe these paths until an EMR contract is supplied.

| Requested mobile endpoint | Required response and security |
| --- | --- |
| `GET /api/v1/mobile/devices` | Bearer-authenticated staff device assignments/authorization: `{ devices: [{ id, name, modelLabel, status, battery? }] }`. EMR owns assignment and authorization. Empty array means no assigned devices, not endpoint unavailable. |
| `GET /api/v1/mobile/notifications` | Bearer-authenticated actor-scoped alerts: `{ notifications: [{ id, title, body, timestamp, kind, read }] }`. Tenant/recipient filtering is server-owned. |
| `PATCH /api/v1/mobile/notifications/:id` | Optional alert read-state update with ownership enforcement. Do not reuse the messaging PATCH endpoint for alerts. |
| `GET /api/v1/mobile/checkin/queue` | **Admin-only**, tenant-scoped today's queue with `{ queue: [{ id, patientLabel, checkInTime, status, queuePosition, locationVerified: boolean|null, biometricVerified: boolean|null }] }`. No raw coordinates, facial images, templates, media URLs, or biometric scores. Today's timezone must be server-defined. |
| `GET /api/v1/mobile/intake/queue` | Recommended **admin-only** projection of pending self-registered patients with progress, server-computed blockers/readiness, stage, and pagination. Alternatively extend staff intake progress with these server-computed fields. Must reflect the existing admission/chart records, not a second intake store. |

Device pairing/authorization and wearable session start/end also require a
documented native integration and EMR contract before live connection actions
can be enabled. Displaying a device is not proof of a BLE connection.

## Why today's queue is not yet connected

PR #619 `GET /api/v1/mobile/checkin` is patient-self only, not an admin queue.
The documented `GET /api/check-in/queue` uses web-session permissions and
organization context, not the mobile bearer contract. This client does not
send mobile credentials to that route or bypass its checks. The Admin view
therefore shows today's queue as **Not available yet** until an authorized
mobile queue endpoint is provided.

Devices, Smart glasses, and Alerts are accessible in their appropriate live
role surfaces, but show explicit **Not connected / Not available yet** states
because the inspected mobile route tree has no device or alert endpoint.
They never claim mock records are live data. Preview data remains isolated
behind explicit development mock mode. No PHI is logged by these integrations.

## Validation

`pnpm --filter @workspace/mase-mobile run test:operations` covers the intake
contract, exact admin gate, 404/error distinctions, projection, unsupported
feeds, and bearer HTTP URLs. Browser role/deep-link checks use synthetic
fixtures; they do not prove an upstream endpoint is deployed.
