---
name: MASE publishing requirements
description: Why web and native delivery must both survive deployment changes.
---

The published root must serve the web app's sign-in screen with both Patient and Staff choices; the mobile/Expo experience must remain available too.

**Why:** The user reported that a native-only deployment removed the web export, left the root returning 404, and prevented staff from accessing web sign-in. A working Expo QR page is not sufficient deployment verification for this product.

**How to apply:** Preserve both web and native exports when changing publishing or build configuration. Verify browser root/deep-link assets separately from native manifests and bundles. Do not change secrets or backend URLs as part of deployment-routing repairs.
