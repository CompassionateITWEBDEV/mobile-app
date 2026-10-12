# MASE Mobile

Live operations and Admin API coverage, security boundaries, and the mobile
endpoints still needed from EMR are documented in
[`docs/OPERATIONS_API_GAPS.md`](docs/OPERATIONS_API_GAPS.md).

## Web and native publishing

The production build must generate **both** exports:
`pnpm --filter @workspace/mase-mobile run build`.
Do not replace it with the native-only build script.

- `/` serves the Expo web app, including the Patient / Staff sign-in screen.
- Web routes such as `/sign-in` use the browser export's SPA fallback.
- `/mase-mobile/` keeps the Expo Go QR landing page for browser visitors.
- `/mase-mobile/manifest` and the native bundle/assets remain available to Expo Go.

The existing mobile artifact owns both `/` and `/mase-mobile/`; API routing is
unchanged. `pnpm --filter @workspace/mase-mobile run test:deployment` checks the
actual generated web and native files through the production HTTP server.
Run it after the full build and before republishing. The server deliberately
fails startup if the web export is missing instead of publishing a QR-only app.

MASE Mobile is an Android-first React Native companion for the existing MASE Behavioral Health OS. It is intentionally not a second EMR, telehealth platform, wearable backend, or medication authorization engine. MASE remains the source of truth.

## Run on Android from Windows

1. Open the MASE Mobile artifact preview and use **Preview on your phone** to scan the Expo QR code with Expo Go.
2. Keep the Android phone and development machine on a network that can reach the Replit preview URL.
3. For camera, biometric, notifications, and location flows, grant permissions when prompted.
4. Use the profile screen's preview role switch to inspect patient and staff navigation while development mock mode is enabled.

## Role-switch smoke test

Repeat this short preview check after upgrading Expo Router or changing the tab layout:

1. Start the `artifacts/mase-mobile: expo` workflow and open the MASE Mobile preview.
2. Confirm the Profile tab shows `PATIENT` and the bottom tabs are exactly **Home**, **Messages**, **Alerts**, and **Profile**. Staff-only **Visits** and **Devices** tabs should not be visible.
3. From Profile, press **Preview as staff** once. Wait for the role-change alert to dismiss, then confirm the profile card shows `STAFF` and the bottom tabs are exactly **Home**, **Visits**, **Devices**, **Alerts**, and **Profile**.
4. Press **Preview as patient**, then repeat the same Staff → Patient switch at least two more times. Each switch should settle on the expected five-tab or four-tab configuration without redirecting away from Profile.
5. During the sequence, verify there is no redirect loop, route flicker that never settles, red error screen, or `Maximum update depth exceeded` message in the preview or workflow/browser logs.

This smoke test covers in-session switching only. Persistence after a full app restart is tracked separately.

## Development mock mode

The first build runs with an explicit, visible development indicator when `EXPO_PUBLIC_MASE_MOCK_MODE=true`. Mock data is isolated in `services/maseApi.ts`. Staging and production fail closed: they require an absolute HTTPS `EXPO_PUBLIC_MASE_API_BASE_URL` and `EXPO_PUBLIC_MASE_MOCK_MODE=false`; they never silently fall back to mock data.

Copy `.env.example` to the environment used by the app and set:

```text
EXPO_PUBLIC_MASE_API_BASE_URL=
EXPO_PUBLIC_MASE_APP_ENV=development
EXPO_PUBLIC_MASE_MOCK_MODE=true
EXPO_PUBLIC_APP_NAME=MASE Mobile
EXPO_PUBLIC_MASE_TELEHEALTH_HOSTS=
```

Live mode uses the Patient / Staff sign-in screen. iOS and Android store the
token pair and actor metadata in SecureStore (never passwords). Web keeps these
only in page memory, not localStorage, sessionStorage, or cookies. Navigation
and API token refresh retain the web session; reloading or closing the page
requires signing in again. Profile labels this as an in-memory session.
Run `pnpm --filter @workspace/mase-mobile run test:session` for web/native
session and authenticated-request regression checks.
The V1 source contract is the GitHub branch
`v0/mase-mobile-api-v1`, rooted at `/api/v1/mobile`.
After sign-in, only supported datasets are loaded: messages for either actor
and assigned EVV visits for staff. Patients also load a strictly validated,
tenant-scoped next appointment from `/api/v1/mobile/appointments`. Actor metadata
is persisted with the token pair on native so a restart can restore the authenticated role.
Appointment discovery requires the upstream backend extension in
`integrations/mase-upstream/`; merge and deploy its pull request before rollout.
Self check-in remains supported without an appointment. Live check-in status
polling is not available in this contract.

### V1 support matrix

Supported: login/refresh, patient check-in, biometric check-in (API adapter),
patient appointment discovery (backend extension), telehealth GET by
`appointmentId` with server-authorized join checks, messages GET/POST/PATCH, and staff EVV
visits/clock-in/clock-out. Refresh responses may omit `refreshToken`; the
existing refresh token is retained.

Unavailable in this V1 contract: profile, check-in status lookup, take-home
retrieval/validation, notifications and push registration, wearables, and
patient intake. Live adapters fail explicitly with `contract-unsupported`;
development mocks remain available for preview role-switch testing. There is
no revoke/logout endpoint, so sign-out clears local tokens only. EVV clock-out
requires an upstream appointment ID, a fresh device GPS capture, and all
required server-supplied tasks completed; the app never invents task
completion. EVV clock-in also requires the device biometric unlock mandated by
the source contract. Live mode is gated until both a valid access token and
strictly validated actor metadata are present. No live tenant credentials are
included or verified here.
Live telehealth links also fail closed unless their HTTPS host appears in the
comma-separated `EXPO_PUBLIC_MASE_TELEHEALTH_HOSTS` allowlist.

## Expo Development Build

Expo Go can preview the JavaScript UI and camera/location/biometric permission flows. BLE scanning and pairing require an Expo Development Build with the eventual wearable adapter and native BLE package configured. The app keeps that integration behind a `WearableAdapter` boundary; it must connect to the existing MASE Wearables authorization APIs rather than creating a new device backend.

## MASE contracts still needed

The production adapter expects contracts for:

- Short-lived login/session tokens, refresh, logout/revocation, and role/permission retrieval.
- Today's eligible appointment, check-in submission, and server-driven status updates.
- Authorized telehealth session handoff/deep-link or in-app session URL.
- Eligible take-home event, barcode validation, server-side identity/face verification, location policy, and final result.
- Communication Center conversation history, message send, and delivery/read state.
- Push-token registration, deep-link notification payloads, and preference controls.
- Patient-scoped admission intake:
  - `GET /v1/mobile/patient/intake/assigned` returns the authorized, versioned intake or `null`.
  - `PUT /v1/mobile/patient/intakes/:id/draft` accepts `{ version, answers }` and returns `{ intake, validation }`.
  - `POST /v1/mobile/patient/intakes/:id/submit` accepts `{ version, answers, confirmation: true }` and returns the MASE-confirmed intake plus validation issues.
  - MASE must enforce the authenticated patient scope, reject stale versions or unavailable records, calculate authoritative completion, and own draft/final status.
  - Intake notifications use a non-sensitive title/body and a payload such as `{ kind: "intake", route: "/intake", intakeId }`; answers must never appear in notification copy.
- Authorized field visits, one-time location verification, notes/tasks, start, and completion.
- Wearable authorization, BLE device session start/end, and device status.

No production credentials or PHI are included in this repository.