# Live-contract integration verification

## Passed

- Mobile TypeScript check.
- All 95 automated regression tests.
- Whitespace/diff validation.
- Expo workflow restart and successful web bundle. The container's optional
  React Native DevTools launcher reports a missing shared library; Metro and the
  app continue running. Existing web notification/deprecated-shadow warnings
  are not application crashes.

## Live EMR checks

All 18 supplied route/method combinations were probed at `mase-emr.com` without
credentials, using empty bodies for POSTs and a nonexistent synthetic ID for
attempt/detail routes. Every response was 401 JSON with an `error` field, rather
than 404 or HTML. Authentication rejected the probes before any operation.
No production account was deleted, consent signed, attempt created, dose
recorded, alert changed, or push device registered.

These probes establish route reachability and unauthenticated rejection only.
No authorized test account/bearer token was supplied, so authenticated live
success and migration-backed reads/writes remain unverified.

## Browser fixture checks

Fresh mobile-sized contexts used the real app with browser-only synthetic API
fixtures. All-host interception and a real-EMR deny were active. No environment
or source configuration was changed for testing, and no external EMR traffic
occurred.

- All 14 capability flags false: only Home/Profile remained; refresh and logout
  worked; feature tabs/cards/deletion access were hidden; no eligibility GET.
- Only accountDeletion true: eligible self-signup response unlocked review.
  Cancel issued no POST. Typed `DELETE` sent exactly
  `{confirmation:"DELETE_MY_ACCOUNT"}`. A synthetic 500 retained the session
  and showed unconfirmed failure. Confirmed success signed out and closed
  protected access.
- Only consents/takehome true: authoritative facial/location documents appeared
  before any device controls. Location decline sent the exact version/decision
  and kept verification blocked. Facial consent 409 showed unconfirmed failure,
  disabled signing, and required explicit reload. Reload displayed updated
  text without replaying a signature. Only two confirmed consents unlocked
  selection/Start. Start sent exactly `{bottleId}` and reached QR scanning /
  Allow camera, not a fabricated completed dose.

## Remaining limits and deliberate restrictions

- Native QR/camera, enrolled facial/liveness checks, real GPS/geofence,
  physical background transitions, and actual push delivery need device testing.
- Camera permissions were not activated in the browser checks.
- Alert detail/read/acknowledge, callback deadlines, push register/unregister
  payloads, negative checks and incident mappings are covered by regression
  fixtures; they were not authenticated live EMR mutations.
- Staff consents are disabled in current capabilities. Staff Eva access cannot
  bypass that authorization; chat/voice stay disconnected.
- Legacy staff intake progress/blocker adapters require `patient_id`; transport
  now blocks those requests under the user's selector prohibition.
- Eva phone numbers and native push project configuration remain external
  configuration requirements. API-base configuration was not changed.

Nothing was published, and no EMR/backend or database changes were made.
