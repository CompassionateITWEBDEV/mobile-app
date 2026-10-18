---
name: Group activity product boundaries
description: Patient-only mobile games, nickname privacy, badge approval and restricted live testing.
---

Mobile is the patient join-and-play side only. The counselor host screen stays
on the web. Show nicknames only, never real names or PHI. The app displays badges;
only counselor approval can award them.

**Why:** The user explicitly required these boundaries for MASE group therapy.

**How to apply:** Keep host controls, awards and clinical identities out of
participant views, request bodies and realtime handling. Do not populate a
nickname from the patient profile or infer a badge award from game points.

Test live group activities only with mock patients in the SRC-TEST EMR org.

**Why:** The user explicitly restricted testing to that organization and data.

**How to apply:** Require verified test-tenant access before live interactions;
do not use real patient accounts or another organization to unblock testing.

Use the existing MASE mobile patient access token for game and approved badge
requests. Poll both authenticated GET feeds every two seconds; do not subscribe
to Supabase realtime or introduce another login.

**Why:** The user replaced the earlier Supabase-token contract with merged EMR
support for MASE mobile patient access tokens. These tokens cannot authorize
Supabase realtime; staff and refresh tokens must be rejected by EMR.

**How to apply:** Send the existing access token as Bearer with no cookies,
patient selectors or auth fallback. Do not publish. The owner-supplied EMR test
URL uses production data, so its name does not make other organizations safe.
