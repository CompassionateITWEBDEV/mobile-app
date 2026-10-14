# MASE Mobile live care contracts

The app consumes the bearer-authenticated contracts at `https://mase-emr.com`.
The merged upstream implementation was inspected before adapting the client.
No backend, database, environment, or published deployment was changed.

## Authorization and capability gates

All clinical calls use the existing mobile bearer JWT. The client never sends
`role` or `patient_id`, including encoded query selectors. Responses are checked
against the originating session after the request completes; another account
cannot inherit an in-flight result.

`GET /api/v1/mobile/capabilities` returns:

```ts
{
  actorType: "patient" | "staff",
  organizationId: string,
  features: {
    accountDeletion: boolean, consents: boolean, takehome: boolean,
    alerts: boolean, pushDevices: boolean, checkIn: boolean,
    checkInQueue: boolean, intake: boolean, devices: boolean,
    appointments: boolean, messages: boolean, telehealth: boolean,
    evv: boolean, evaSessions: boolean
  }
}
```

Capabilities are loaded before the live initial clinical feeds. Tabs, Home
actions, protected routes, admin sections and push controls honor these flags.
Unknown/malformed/unavailable capabilities fail closed. Home, Profile, refresh,
and logout remain usable. Role restrictions still apply in addition to flags.
Care mutations re-read capabilities; all authorization remains EMR-owned.

The old staff intake progress/blocker adapters require `patient_id`. Those
requests are now explicitly blocked at transport rather than violating the
identity-selector restriction or inventing another parameter. A selector-free
EMR contract is needed to reactivate those legacy intake queue details.

## Account deletion

- `GET /api/v1/mobile/account/deletion-eligibility`
  → `{eligible, reason: "self_signup"|"not_self_signup"|"already_requested",
  deletionRequestedAt, clinicalRecordsRetained}`.
- `POST /api/v1/mobile/account/delete`
  ← `{confirmation: "DELETE_MY_ACCOUNT"}`.
  → `{ok:true,status:"deletion_requested",alreadyRequested,
  deletionRequestedAt,loginDisabled:true,clinicalRecordsRetained:true}`.

The UI still asks the patient to type **DELETE** as its explicit confirmation;
the adapter sends the server's exact confirmation token. Eligibility and the
account-deletion capability are checked again before POST. No automatic retry.
Sign-out occurs only after an affirmative, server-confirmed success. Clinical
records are retained. Errors, including `{ok:false,error}`, never count as success.

## Consents and Eva

- `GET /api/v1/mobile/consents` → `{consents: MobileConsent[]}`.
- `POST /api/v1/mobile/consents`
  ← `{consentKey,decision:"consented"|"declined",documentVersion}`
  → `{consent: MobileConsent}`.
- Each item has `consentKey` (`facial_biometric`, `location`, `eva_recording`),
  `title`, `text`, `documentVersion`, `decision`, and `signedAt`.

The displayed text and submitted version come from EMR, never a hardcoded
version. Take-home consent review allows an explicit consent/decline and then
reloads authoritative decisions. A 409 cannot silently accept new text or
replay a signature; the patient must reload/review and submit again.
Device permissions are separate and never substitute for signed consent.

Eva recording consent uses the same live documents. Failed saves do not grant
session-only permission to call. The current server disables consents for staff;
staff Eva access is therefore unavailable rather than bypassing a 403.

`evaSessions` is false. Chat and in-app voice remain disconnected; no microphone
is opened and no session creation endpoint is called. Optional external dialing
still requires a valid configured, non-sales E.164 number and confirmed consent:

- `EXPO_PUBLIC_EVA_PATIENT_PHONE_NUMBER`
- `EXPO_PUBLIC_EVA_STAFF_PHONE_NUMBER`

Neither line has a default. Phone numbers are public configuration, not caller
authentication. The external Eva service must authenticate callers and enforce
staff permissions. The app does not infer whether a dialed call connected.
988/911 remain visible on Eva; no emergency number is dialed automatically.

## Take-home verification

- `GET /api/v1/mobile/takehome/assignments` → `{assignments,orders}`.
  A bottle assignment has `id`, `kind:"bottle"`, `orderId`, `bottleNumber`,
  `medicationName`, `doseAmount`, `doseUnit`, `scheduledDate`, `status`.
- `POST /api/v1/mobile/takehome/attempts` ← `{bottleId}` → `{attempt}`.
- `POST /api/v1/mobile/takehome/attempts/:id/bottle-check`
  ← `{qrCodeData}` → `{attempt,matched,incident?}`.
- `POST .../:id/face-check` ← `{imageDataUrl:"data:image/jpeg;base64,..."}`
  → `{attempt,verified,livenessPassed,incident?}`.
  Missing enrollment is 409.
- `POST .../:id/geofence-check` ← `{latitude,longitude,accuracyMeters}`
  → `{attempt,inside,distanceMeters,incident?}`. Missing verified home is 409.
- `POST .../:id/consumption` ← `{attested:true}`
  → `{attempt,recorded:true,consumedAt}`. Failure may be `{recorded:false,error}`.
- `POST /api/v1/mobile/takehome/incidents` ← `{attemptId,kind}`
  → `{incident:{id,kind}}`.
  Only `bottle_mismatch`, `face_failed`, and `outside_geofence` are sent.

An attempt contains `id`, `bottleId`, `status`, `bottleCheck`, `faceCheck`,
`geofenceCheck`, `consumption`. Check states are `pending|passed|failed`;
consumption is `pending|recorded`. The client does not require invented server
challenge IDs, proof IDs, scope envelopes, or expiry fields.

The client enforces QR → face/liveness → location → camera-attestation ordering,
tracks the latest server attempt state, and rechecks consent before each call.
Completion requires `recorded:true`, a matching attempt/bottle, all three server
checks passed, `consumption:"recorded"`, and valid `consumedAt`. Face ID/device
authentication is not patient identity. Positive facial results without positive
liveness remain blocked.

Fresh location with known accuracy is required. Face uploads must be valid
JPEG/PNG data URLs within the server's 2,000,000-character limit. Captured camera
files are deleted in `finally`; no consumption photo/video is recorded or kept.
Camera-assisted attestation is not automated proof of ingestion.

Failure responses can include an incident confirmation; only the matching
incident counts as accepted by MASE, not proof that a human read it. Unsupported
camera/location/network incident kinds are never invented. Stopped attempts
remain stopped until explicit Start over. True background/blur clears attempt
state; temporary native permission-dialog inactivity pauses the camera without
resetting the attempt. Logout clears all session-scoped clinical state.

## Alerts and push

- `GET /api/v1/mobile/alerts` → `{alerts}` works for patients and staff.
- `GET /api/v1/mobile/alerts/:id` → `{alert}`.
- `POST /api/v1/mobile/alerts/read` and `/acknowledge` ← `{id}` → `{alert}`.
  Care IDs are `chart:<id>` or `callback:<id>`.
- Alerts use `source:"chart"|"callback"`, `title`, `message`, `patientId`,
  `createdAt` (possibly null), `priority`, `read`, and `acknowledged`.
  Callback `dueAt` is preserved and displayed. EMR enforces visibility and staff
  acknowledgment permissions. Patients may read/acknowledge their own care items.
- `POST /api/v1/mobile/push/devices`
  ← `{expoPushToken,platform:"ios"|"android"}`
  → `{device:{id,registered:true}}`.
- `POST /api/v1/mobile/push/devices/unregister`
  ← `{expoPushToken}` → `{unregistered:true}`.

The in-session registration stores the token needed to unregister before
sign-out; delayed old-session registration is never adopted by a newer session.
Push body is exactly **You have a new alert from your care team.**
No patient name, diagnosis, medication, address, or note is placed in push text.
The existing strict generic title/data handler accepts only safe care-alert IDs;
detail fetch authorization still happens in EMR. The sender must honor the
PHI-free contract even for OS-displayed background notifications.

## Verification

Automated regression checks cover exact paths/bodies, capability and session
gates, consent version conflicts/decline, ordered attempts, liveness/geofence
failure, authoritative completion, alert scope/deadlines/mutations, push
registration/unregister, account confirmation and logout, and camera cleanup.

Live unauthenticated probes reached all 18 listed routes/methods and received
401 JSON errors, not missing endpoints. No bearer test account was supplied;
authenticated live success, migration-backed reads/writes, actual facial
verification and native push delivery are not established by those probes.
Browser fixture journeys are isolated from all real EMR traffic. A physical
device is still required for camera/QR/liveness, real GPS/background transitions,
and remote push delivery. Nothing has been published.
