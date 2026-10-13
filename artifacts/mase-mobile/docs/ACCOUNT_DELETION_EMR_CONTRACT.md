# Patient self-signup account deletion

## Current status — backend work is required

MASE Mobile includes a guarded Profile entry and a typed-DELETE confirmation
flow. It does **not** claim that deletion is connected or that the app is ready
for App Review without the EMR implementation.

Read-only inspection of EMR main found no mobile account-deletion route.
`POST /api/v1/mobile/auth/login` does not return account origin.
`GET /api/v1/mobile/intake/self` projects review/admission information but not
the `mobile_self_registration.source` stamp. The intake-progress endpoint that
exposes this stamp is staff-only and must not be called with patient credentials.
Neither pending admission status nor `pending_staff_review` distinguishes
self-signup from a staff invitation.

The two paths below are **proposed contracts**, not verified existing endpoints.
Mobile uses its existing configured EMR base URL and bearer request client.
Missing routes produce a clean unavailable state; no mock deletion, local-only
success, clinical-data deletion, or sign-out implying success is performed.
No changes were made to the EMR repository or any other project.

## Required read endpoint

### `GET /api/v1/mobile/account/deletion-eligibility`

Authorization: patient's access bearer token, with the patient and organization
derived from verified claims. No patient ID query parameter.

Example response:

```json
{
  "patientId": "<authenticated-patient-id>",
  "organizationId": "<authenticated-organization-id>",
  "registrationSource": "self_signup",
  "canDeleteAccount": true
}
```

- `registrationSource`: exactly `self_signup`, `staff_invite`, `staff_created`,
  or `null` when unproven. Resolve it from **original account provenance**,
  not whichever admission happens to be latest.
- `canDeleteAccount`: required boolean; true only for self-signup patients.
  Self-signup must remain eligible after intake or admission is complete.
- Clinical-retention obligations are not a reason to remove the account-deletion
  entry; preserve legally required clinical records separately.
- Staff actors must be denied; staff-created/invited patients return false.
  Unknown provenance is not silently classified as self-signup.
- Both returned identity fields must match the signed-in actor.
- Do not return medical details, credentials, contacts or intake setup secrets.
- Use `Cache-Control: no-store`. Support the existing mobile web CORS policy.

The client hides the deletion button on unavailable/error/unknown/ineligible
responses. Patient Profile offers retry for unavailable eligibility; staff and
mock preview sessions make no eligibility request. A direct confirmation-screen
link is also guarded and re-checks eligibility.

## Required mutation endpoint

### `POST /api/v1/mobile/account/delete`

Authorization: patient's access bearer token. Body:

```json
{ "confirmation": "DELETE" }
```

Server behavior:

1. Verify patient/organization claims, active account, exact confirmation and
   original self-signup provenance. Reject staff and staff-created patients.
   Never accept a client-provided patient/organization ID or eligibility flag.
2. Atomically disable the patient's portal/mobile login and mark the **account**
   `deletion_requested`, with a server timestamp and appropriately minimized
   audit event. Do not change treatment, admission, dosing or clinical status
   just to prevent login.
3. Revoke active access/refresh sessions across devices and ensure subsequent
   login and refresh reject the disabled account. Existing stateless mobile
   tokens require a server-side disabled-account/revocation check; clearing this
   device alone is not sufficient.
4. Queue actual account deletion and removal of non-retained account data under
   MASE policy. A flag or temporary login suspension alone is not completed
   account deletion. Provide the process/timeline and patient communication
   required for App Review; do not leave requests indefinitely unprocessed.
5. **Do not delete clinical records** MASE must retain under HIPAA/state law.
   Preserve chart records, admissions, consents, treatment/dosing histories and
   legally required audit information according to MASE's retention policy.
   Decide the exact legal retention period in EMR/policy, not in mobile code.
6. Make repeat confirmed requests idempotent; do not process destructive work
   twice. Return success only after the disable/request transaction commits.
7. Avoid PHI, credentials and confirmation text in application logs. Support
   CORS and return non-cacheable responses.

Required success body (`200` or `202`, JSON):

```json
{
  "patientId": "<authenticated-patient-id>",
  "organizationId": "<authenticated-organization-id>",
  "status": "deletion_requested",
  "loginDisabled": true,
  "clinicalRecordsRetained": true
}
```

Error responses use appropriate 400/401/403/409/429/5xx status codes with a safe
error envelope. Until the route is implemented, 404 means unavailable, not
success. Avoid an empty 204: mobile requires affirmative, identity-checked
confirmation of disabled login and retained clinical records.

## Mobile safety and user experience

- Profile's **Delete my account** action appears only for verified self-signup
  patients in a live session. No staff/staff-created account deletion controls.
- The confirmation screen explains disabled login and account deletion,
  legally retained medical records under HIPAA/state law and MASE retention
  policy, and `info@mase.health` for questions.
- The user must type **exactly** `DELETE`; no automatic capitalization matching,
  whitespace trimming, PIN collection or guessed PIN-verification endpoint.
- Cancel does not mutate or sign out. Repeated presses are blocked while busy.
- Eligibility is re-read when confirming. The POST is bound to the checked
  access token, contains only confirmation, and is not automatically retried
  after 401.
- Only a valid own-account success response triggers the existing session and
  clinical-state purge/sign-out. Delayed success for an old session cannot sign
  out a newer account.
- 404/denied/network/malformed responses display safe errors; no fake success or
  clinical record modification. An uncertain network result is described as
  unconfirmed, not as proof that nothing happened.
- Mobile makes no requests to delete chart records or to the workspace sample
  API. Backend implementation and App Store submission remain separate approvals.
