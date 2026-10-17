---
name: MASE upstream access
description: Authoritative backend location and GitHub access constraints for companion integrations.
---

The user identified https://github.com/CompassionateITWEBDEV/MASE-Behavioral-Health-EMR-dev.git as the authoritative MASE backend.

**Why:** This workspace's API service is not the clinical backend. Adding mobile endpoints only here would create a competing, unauthenticated implementation.

**How to apply:** Inspect the current upstream mobile routes before changing client contracts. Stage backend changes in a review branch/pull request; do not treat a local copy or an open PR as a deployed endpoint.

An endpoint mentioned in mobile documentation may still require a web-cookie session. Verify its route handler's authentication, not just its path, before treating it as a mobile bearer feed.

**Why:** The documented web check-in queue and the patient-self mobile check-in route are not interchangeable with an admin mobile queue. Reusing either would imply access the mobile contract does not grant.

**How to apply:** Use only verified bearer routes. Missing device, alert, admin queue, or clinical-blocker contracts must remain explicit unavailable states; never infer readiness or fabricate authorization from existing web endpoints.

Browser fixture tests must intercept mobile API requests across origins and deny unhandled EMR requests before the first login.

**Why:** This companion intentionally calls an external clinical backend from the preview. A preview-host-only interceptor does not protect production from synthetic test requests.

**How to apply:** Confirm external-origin fixture coverage before interacting. Do not retarget the app to this workspace's sample API just to make a test harness work.

The sandbox connection helper can return no GitHub connection even while the integration reports healthy. The documented ReplitConnectors authenticated proxy worked from the workspace in that situation.

**Why:** Treating the empty sandbox result as expired authorization would ask the user to reconnect an integration that already works.

**How to apply:** Read the installed integration's current setup instructions and try its documented authenticated SDK proxy without reading tokens before requesting reauthorization.

Do not treat a MASE mobile bearer as a Supabase Auth access token.

**Why:** Upstream mobile login has issued a custom two-part HMAC token, while new patient-game bearer support validates Supabase Auth via `auth.getUser`. Both being called "Bearer" did not make their issuers compatible.

**How to apply:** Verify the actual upstream login issuer and the target validator together. Require an approved token source/exchange before using direct Supabase services; never mint a replacement or silently introduce a second login.
