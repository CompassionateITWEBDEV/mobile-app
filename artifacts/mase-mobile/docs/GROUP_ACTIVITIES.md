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

The **Supabase patient access token** is scoped to the existing signed-in patient. No patient,
organization or role selectors in game bodies. Only the six participant action
types from EMR are sent; the returned nickname is used, never the profile name.
No POST replay/offline queue or optimistic scoring. Counselor-start/review/close,
clue selection, points, team management and badge awards stay on the web.

### Draft EMR contract and remaining prerequisites — do not bypass

Contract inspected at [EMR PR #686](https://github.com/CompassionateITWEBDEV/MASE-Behavioral-Health-EMR-dev/pull/686),
head `e9341dbcaa8755a8556ebc2e624bab5504fa74fc`. The PR is draft and unmerged
as of inspection; no claim is made that its routes are deployed.

- The game routes validate the bearer through Supabase Auth and match its email
  to an active portal account. The EMR owns organization, roster and account checks.
  Invalid/expired/unlinked tokens return 401; unauthorized patient/org/roster
  or staff-only actions return 403. No cookie fallback is used by this app.
- **Token-source mismatch:** at this same PR head,
  `app/api/v1/mobile/auth/login/route.ts` still calls `signMobileAccessToken`
  from `lib/auth/mobile-jwt.ts`. That creates a custom two-part HMAC token,
  not a Supabase Auth JWT. This companion uses that mobile login. The new game
  bearer validator instead calls `auth.getUser`. Therefore merging this PR alone
  does not establish a compatible mobile patient session.
- A supported EMR token exchange or approved sign-in update is still required
  to obtain the actual Supabase patient access token. The app does not retain
  passwords, create Supabase users, mint tokens, or silently introduce another
  sign-in. It rejects the known incompatible token format with a clear feature
  error before sending game requests. A three-part token format is only a
  compatibility check, never proof of identity; EMR validation remains mandatory.
- The new patient-only `/badges` feed returns approved awards with
  `id`, `key`, `label`, `sub`, `points`, `accent`, `awardedAt`, plus
  `activityPoints`. These awards replace the shorter home feed and its total.
  No chart badge or award endpoint is called. If a non-auth badge read fails,
  the separately confirmed home awards remain visible with a refresh warning;
  badge 401/403 fails closed.

No EMR routes, login contracts, database migrations or deployments were changed.

The mobile transport deliberately omits ambient browser cookies: an unrelated
portal session must never select another patient. A game-specific 401/403 is
an explicit feature error that clears the game view and subscription, not a reason
to erase or implicitly refresh the entire mobile session or replay a mutation.
Do not forward cookies, mint portal sessions, use service-role keys, or build an
unauthenticated companion proxy. Do not mark these routes live-verified until
the owner supplies an authorized synthetic SRC-TEST patient session.

## Realtime and privacy

Mirrors `lib/group-activities/realtime.ts` and the channel lifecycle of
`components/group-activities/use-live-activity.ts`:

- **Private** Supabase channel `group-activity:<activityId>`, event `snapshot`.
- Call `supabase.realtime.setAuth(patientAccessToken)` before creating/subscribing
  with `{ config: { private: true } }`. Never join anonymously or downgrade
  to a public channel. Never use `postgres_changes`.
- Use the **same EMR Supabase project**, via build-time public settings
  `EXPO_PUBLIC_MASE_SUPABASE_URL` and
  `EXPO_PUBLIC_MASE_SUPABASE_PUBLISHABLE_KEY`. Standard
  `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  are also accepted; legacy `EXPO_PUBLIC_MASE_SUPABASE_ANON_KEY` /
  `EXPO_PUBLIC_SUPABASE_ANON_KEY` remain supported.
  Use the EMR's existing public settings, never a service-role key or a different
  project. These settings were not present in this workspace at inspection.
- Subscribe only after authenticated activity access. Validate nickname-only
  state, activity ID, status/revision and timestamp. Treat private broadcasts as
  update hints and fetch authenticated state before rendering changed scores.
- Poll authenticated activity GET every two seconds while focused/active, even
  when private realtime connects. Transient network/timeouts/server failures
  retain the last validated snapshot with an error and retry GET, never POST.
- The private-realtime migration is not yet applied. Missing settings or rejected
  private subscriptions visibly leave polling active. Retry private subscription
  every 30 seconds, authenticating first, and show connected only after
  `SUBSCRIBED`. Polling remains the fallback after migration; no migration is
  applied by this app.
- Remove subscriptions on leave, background, blur and logout. Clear sensitive
  view data and invalidate late replies; background resume uses GET, not POST.
- Token changes immediately close the old channel and invalidate old replies.
  Resume the activity via GET only after verifying the same patient/org; another
  patient does not inherit the selection or subscription.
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
4. After the EMR routes are deployed and a supported Supabase patient token is
   available, join each game from Patient Home or
   Telehealth by code and session link; use a nickname unrelated to identity.
   Verify lobby/live/review/closed transitions and each allowed move.
5. Before the private migration, confirm counselor changes arrive through
   two-second GET polling despite subscription denial. After owner-approved
   migration/configuration, confirm private `snapshot` broadcasts wake an
   authenticated GET and polling still reconciles. There must be no public or
   anonymous subscription.
   Test disconnect/background/resume/logout and rejected/failed moves without
   success fabrication or duplicate POSTs. Check 401/403, a temporary GET timeout,
   patient token rotation and switching patient accounts.
6. Verify badges remain absent until counselor approval, then refresh the
   activity list to see confirmed awards. No mobile award action should exist.

If auth, public realtime settings or SRC-TEST accounts are unavailable, report
those as unverified prerequisites rather than testing against another org.
