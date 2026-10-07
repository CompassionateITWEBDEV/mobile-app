# Patient appointment discovery

`GET /api/v1/mobile/appointments` requires a patient bearer access token.
The server derives both `patient_id` and `organization_id` from verified claims.
It accepts no patient or organization selector. Staff receives 403; an invalid
or absent token receives 401.

The patient must exist in the authenticated organization. The query returns
the earliest active appointment on or after today's date in MASE's existing
appointment timezone, ordered by date, time, and ID. Completed, cancelled,
and no-show appointments are excluded.

Response:

```json
{
  "appointment": {
    "id": "server-issued-appointment-id",
    "title": "Therapy",
    "dateLabel": "Oct 6, 2026",
    "timeLabel": "10:30 AM",
    "locationLabel": "Telehealth",
    "eligibleForCheckIn": true,
    "telehealthAvailable": true
  }
}
```

An authorized patient with no current/future active appointment receives
`200 { "appointment": null }`. A missing tenant-scoped patient receives 404.
Database errors receive 500, not a synthetic empty assignment.
Responses use `Cache-Control: private, no-store`.

No notes, staff identifiers, medication details, patient identifiers, tenant
identifiers, or join URLs are returned. `eligibleForCheckIn` follows the
existing eligible status list and requires today's appointment.
`telehealthAvailable` requires telehealth mode, a patient URL, and a meeting
that is not closed. It is an availability hint, not final authorization.

The mobile app passes the discovered `id` unchanged into
`GET /api/v1/mobile/telehealth?appointmentId=...`. That existing endpoint
rechecks tenant/actor ownership and returns `appointmentId`, `canJoin`,
`closed`, and the actor-specific `joinUrl`. The client validates these
before launching its HTTPS-host-allowlisted browser handoff.

`POST /api/v1/mobile/checkin` still accepts `{}` for self check-in without
an appointment. No check-in status retrieval endpoint is introduced here.

Run focused route tests:

```sh
node --test scripts/mobile-appointments-regression.test.cjs
```

These tests mock auth and database boundaries; a live tenant smoke test must
also verify two-patient/two-organization isolation after backend deployment.
