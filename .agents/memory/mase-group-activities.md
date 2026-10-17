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

Use the existing EMR Supabase project for group realtime. Do not create another
project or relax private-channel authentication to bypass a missing migration.

**Why:** The user specified the existing project and private, patient-authenticated
broadcasts, with polling until the owner applies the required migration.

**How to apply:** Keep authenticated polling available when private realtime
cannot connect; leave migration approval and application to the EMR owner.
