---
name: MASE upstream access
description: Authoritative backend location and GitHub access constraints for companion integrations.
---

The user identified https://github.com/CompassionateITWEBDEV/MASE-Behavioral-Health-EMR-dev.git as the authoritative MASE backend.

**Why:** This workspace's API service is not the clinical backend. Adding mobile endpoints only here would create a competing, unauthenticated implementation.

**How to apply:** Inspect the current upstream mobile routes before changing client contracts. Stage backend changes in a review branch/pull request; do not treat a local copy or an open PR as a deployed endpoint.

The sandbox connection helper can return no GitHub connection even while the integration reports healthy. The documented ReplitConnectors authenticated proxy worked from the workspace in that situation.

**Why:** Treating the empty sandbox result as expired authorization would ask the user to reconnect an integration that already works.

**How to apply:** Read the installed integration's current setup instructions and try its documented authenticated SDK proxy without reading tokens before requesting reauthorization.
