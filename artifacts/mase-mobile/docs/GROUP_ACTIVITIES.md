# MASE Mobile routes and group activities

App-side only. No publishing, backend/schema changes, live fixture data,
badge awards, host controls, or time-clock changes.

## Navigation

- Staff Messages is a visible tab only when `features.messages` is true.
- Patient `/intake` requires `features.intake`; live mode renders the existing
  live Bio-Psycho-Social assessment, not the mock admission questionnaire.
- Patient `/take-home` requires `features.takehome`; live mode renders the
  existing dose workflow. Its real consent, assignment, camera/location and
  server-verification requirements are unchanged. Mock-only device biometrics
  are not promoted to live proof.
- Patient Home and Telehealth link to `/group-activity`. Signed-out users,
  staff and mock-mode sessions cannot mount the game screen.
- `/group-activity?joinCode=ABC123` prefills only the code. EMR links of the form
  `https://mase-emr.com/patient-portal/group-activity?activity=<id>` resolve to a
  join code through the authenticated roster-scoped list. If the activity is
  not in that bounded list, ask the counselor for a code. No pasted URL is fetched.

## Exact EMR requests

- `GET /api/patient-portal/group-activities`
- `POST /api/patient-portal/group-activities/join` with `{joinCode,nickname}`
- `GET /api/patient-portal/group-activities/<id>`
- `POST /api/patient-portal/group-activities/<id>` with `{action}`
- `GET /api/patient-portal/group-activities/badges` (no patient selector)

The **MASE mobile patient access token** from `POST /api/v1/mobile/auth/login`
is sent unchanged as `Authorization: Bearer <payload>.<signature>`. No patient,
organization or role selectors in game bodies. Only the six participant action
types from EMR are sent; the returned nickname is used, never the profile name.
No POST replay/offline queue or optimistic scoring. Counselor-start/review/close,
clue selection, points, team management and badge awards stay on the web.

### Merged EMR contract

Contract confirmed against merged [EMR PR #697](https://github.com/CompassionateITWEBDEV/MASE-Behavioral-Health-EMR-dev/pull/697).

- Game and patient badge routes accept the existing two-part MASE mobile
  **patient access token**. EMR verifies the token and enforces own-patient,
  same-organization, account and roster access. Staff and refresh tokens are
  rejected. The app uses only its existing access-token store, never its refresh
  token for these requests.
- No Supabase token, token exchange, separate login or public Supabase settings
  are required. The app does not mint credentials or change the login contract.
- The new patient-only `/badges` feed returns approved awards with
  `id`, `key`, `label`, `sub`, `points`, `accent`, `awardedAt`, plus
  `activityPoints`. These awards replace the shorter home feed and its total.
  No chart badge or award endpoint is called. If a non-auth badge read fails,
  the separately confirmed home awards remain visible with a refresh warning;
  badge 401/403 fails closed.

No EMR routes, login contracts, database migrations or deployments were changed.

The mobile transport deliberately omits ambient browser cookies: an unrelated
portal session must never select another patient. A game-specific 401/403 is
an explicit feature error that clears game/badge data and stops polling, not a reason
to erase or implicitly refresh the entire mobile session or replay a mutation.
Do not forward cookies, mint portal sessions, use service-role keys, or build an
unauthenticated companion proxy. Do not mark these routes live-verified until
the owner supplies an authorized synthetic SRC-TEST patient session.

## Polling and privacy

- No realtime subscriptions: the MASE HMAC token is not a Supabase JWT and
  must never be sent to Supabase realtime. No anonymous/public-channel fallback.
- Poll `GET /api/patient-portal/group-activities/<id>` (when selected) and
  `GET /api/patient-portal/group-activities/badges` every two seconds while
  focused/active, with the same patient access bearer and `credentials: 'omit'`.
  Badge polling also runs on the game list before joining and after leaving.
  In-flight reads and mutations prevent overlapping polling batches.
- Validate nickname-only state, activity ID, revision and timestamp before
  rendering. Transient network/timeouts/server failures retain the last
  validated snapshot with an error and retry GET, never POST. Badge failures
  retain confirmed awards with a warning, without blocking successful game reads;
  badge 401/403 clears both views.
- Pause reads on background, blur and logout. Clear sensitive view data and
  invalidate late replies; background resume uses GET, not POST.
- Token changes immediately invalidate old replies.
  Resume the activity via GET only after verifying the same patient/org; another
  patient does not inherit the selection.
- No raw payload logging, analytics, persistent game storage or profile names.
  Only whitelisted participant fields render. Identifier/PHI patterns and
  private/host fields fail closed. Text checks cannot determine whether a user
  has typed a real person's name; nickname/privacy instructions and EMR checks
  remain essential.

## Five participant boards

1. Recovery Jeopardy: view counselor-selected clues and team scores; discuss
   answers verbally. The EMR defines no participant Jeopardy answer POST.
2. Coping Skills Card Battle: short coping pitch and unlocked vote.
3. Values Auction: whole-number bid within server-returned remaining purse.
4. Two Truths and a Goal: three statements, own goal selection, guess the
   focused participant's goal; other participants' goal indexes render only
   after counselor reveal.
5. Group Streak Board: own check-in, group progress and read-only goals.

Lobby/review/closed boards disable moves. Group game points are not awarded
badges or payroll/clinical completion. Only EMR-confirmed counselor awards display.

## How to test

1. Run `pnpm --filter @workspace/mase-mobile run typecheck` and
   `pnpm --filter @workspace/mase-mobile exec node --test scripts/*regression.test.*`.
   Regression fixtures are isolated synthetic data, never a live-mode fallback.
2. In an approved **SRC-TEST** EMR org only, use mock/test patient accounts
   rostered in counselor-created sessions. Never test with real patients.
3. Confirm staff Messages appears/disappears with the messages flag. Confirm
   `/intake` and `/take-home` open their live workflows with their flags true,
   and flags false/direct links/signed-out/staff paths are denied.
4. With an authorized SRC-TEST patient mobile login, join each game from Patient Home or
   Telehealth by code and session link; use a nickname unrelated to identity.
   Verify lobby/live/review/closed transitions and each allowed move.
5. Confirm counselor changes and approved badge updates arrive through
   two-second authenticated GET polling. There must be no realtime subscription.
   Test disconnect/background/resume/logout and rejected/failed moves without
   success fabrication or duplicate POSTs. Check 401/403, a temporary GET timeout,
   patient token rotation and switching patient accounts.
6. Verify badges remain absent until counselor approval, then appear through
   polling without a manual refresh. No mobile award action should exist.

Use `https://mase-behavioral-health-emr-dev-6889.vercel.app` for owner-authorized
live verification. It uses production data: **SRC-TEST only**. Unauthenticated
badge and activity requests returned 401 during this update; this is not proof
of signed-in patient flows. If SRC-TEST access is unavailable, report those flows
as unverified rather than testing against another organization.
