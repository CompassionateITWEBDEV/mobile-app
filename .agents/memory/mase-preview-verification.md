---
name: MASE preview verification
description: Distinguishing early Expo capture blankness from real rendering failures.
---

A white initial Expo screenshot is not enough to diagnose a broken MASE screen. Verify settled route, fonts, visible DOM and element bounds before changing layout or authentication.

**Why:** Fresh static captures repeatedly appeared white even though the browser later rendered the sign-in screen with loaded fonts and normal-sized visible fields. The signed-in fixture journeys worked once hydration settled.

**How to apply:** Use workflow/browser errors and settled browser evidence to distinguish startup delay from actual blankness. Do not repeatedly restart or rewrite working UI based only on an early capture. Protected screens still need authenticated verification; a signed-out capture cannot establish their correctness.
