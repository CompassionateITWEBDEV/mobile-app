# MASE Mobile API (`/api/v1/mobile`) Contract

This document describes the REST API exposed by this MASE Behavioral Health EMR
deployment for the companion **MASE mobile app** (patient check-in, telehealth,
messaging, staff EVV, and facial biometric medication check-in).

Give the mobile app team this deployment's base URL plus the `/api/v1/mobile`
path prefix — this is the "staging/test API base URL" a mobile client needs.

All routes live under `app/api/v1/mobile/` in this repo.

## Authentication

Every endpoint except login/refresh requires a bearer access token:

```
Authorization: Bearer <accessToken>
```

Tokens are short-lived HMAC-signed JWT-like tokens (`lib/auth/mobile-jwt.ts`),
independent of the browser session-cookie auth used by the web app. The
token's claims (`sub`, `actorType`, `organizationId`, `role`) are resolved
server-side on every request via `lib/auth/mobile-request.ts` — the mobile
app never needs to pass `organizationId` itself.

### `POST /api/v1/mobile/auth/login`

Request body:

```json
{ "actorType": "patient" | "staff", "email": "string", "password": "string" }
```

Responses:
- `200` — `{ accessToken, refreshToken, tokenType: "Bearer", expiresIn, actor: {...} }`
- `400` — missing/invalid body fields
- `401` — invalid email or password
- `423` — account temporarily locked (5 failed attempts)
- `403` — patient account inactive
- `429` — rate limited (20 attempts / 15 min per IP+email)
- `500` — internal/upstream error (e.g. database unreachable)

Access tokens expire in **15 minutes**. Refresh tokens expire in **30 days**.

### `POST /api/v1/mobile/auth/refresh`

Request body: `{ "refreshToken": "string" }`

Response: same shape as login (`200` with new `accessToken`/`refreshToken` pair,
or `401` if the refresh token is invalid/expired).

## Patient Check-In

### `POST /api/v1/mobile/checkin`

Patient self check-in (kiosk-equivalent). Requires a **patient** access token.

Request body: `{ "appointmentId"?: "string", "notes"?: "string" }`

Reuses the same check-in logic as the web kiosk (`app/api/check-in/patient/route.ts`).

## Facial Biometric Medication Check-In

### `POST /api/v1/mobile/biometric-checkin`

Verifies a patient's face against their enrolled biometric template before
allowing a take-home/dosing check-in. Requires a **patient** access token.

Request body: `{ "imageBase64": "string", "doseId"?: "string" }`

Wraps the existing `lib/takehome/patient-face-verify.ts` matcher — the same
logic used by `app/api/dosing/verify-patient-biometric/route.ts` on the web.

Responses:
- `200` — `{ matched: true, confidence: number, ... }`
- `401` / `403` — face does not match enrolled template, or biometrics not enrolled

## Telehealth

### `POST /api/v1/mobile/telehealth`

Creates or fetches a telehealth session join link for an appointment. Works
for both **patient** and **staff** tokens.

Request body: `{ "appointmentId": "string" }`

Response: `{ "joinUrl": "string", "sessionId": "string", "provider": "zoho" }`

Backed by the existing Zoho Meeting integration (`lib/appointments/telehealth.ts`).

## Messaging

### `GET /api/v1/mobile/messages?conversationId=<id>`

Fetches messages for a patient-staff conversation, scoped to the caller's
organization and identity.

### `POST /api/v1/mobile/messages`

Request body: `{ "conversationId"?: "string", "recipientId"?: "string", "body": "string" }`

Backed by the existing unified care hub message store
(`lib/unified-care-hub/service.ts`).

## Staff EVV (Electronic Visit Verification)

All EVV endpoints require a **staff** access token.

### `GET /api/v1/mobile/evv/visits`

Returns the authenticated staff member's assigned visit list for the day.

### `POST /api/v1/mobile/evv/clock-in`

Request body: `{ "visitId": "string", "latitude": number, "longitude": number }`

Verifies the GPS coordinates against the visit's geofence
(`lib/visits/verification/home-visit.ts`) before clocking in
(`lib/visits/session-clock.ts`).

Responses:
- `200` — clocked in
- `422` — outside geofence radius
- `409` — already clocked in

### `POST /api/v1/mobile/evv/clock-out`

Request body: `{ "visitId": "string", "latitude": number, "longitude": number, "notes"?: "string" }`

Clocks out, verifies GPS the same way as clock-in, and finalizes the visit
clinical record via `lib/evvmase/complete-visit-clinical.ts`.

## Error Format

All endpoints return errors as:

```json
{ "error": "human-readable message" }
```

with a standard HTTP status code (`400`, `401`, `403`, `404`, `409`, `422`,
`423`, `429`, `500`).

## Known Operational Notes

- Backed by this project's Supabase instance. A transient Cloudflare 522 from
  Supabase's edge will surface as a `500` from any endpoint — this is an
  upstream network issue, not an API bug, and typically resolves on retry.
- Token secret is `OAUTH_JWT_SECRET` (falls back to `ORG_SESSION_SECRET` or
  `SUPABASE_JWT_SECRET` if unset) — already configured in this project's
  environment variables.
- No separate mobile-specific database tables were introduced; all data is
  read from/written to the same tables the web app uses, scoped by the same
  `organization_id` isolation rules.
