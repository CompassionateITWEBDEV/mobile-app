---
name: Web session security
description: Why MASE web sessions are page-scoped rather than stored persistently in browser storage.
---

Do not add localStorage, sessionStorage, or client-set cookies for MASE bearer or refresh tokens to make web sessions persistent.

**Why:** The companion's current mobile auth contract returns bearer tokens, and Expo SecureStore is native-only. Page-memory credentials enable web use without adding persistent browser credential exposure or changing the authoritative backend. The user required the web fix not to weaken auth, change secrets or backend URLs, or break iOS/Android.

**How to apply:** Preserve authenticated requests, refresh rotation, logout, and exact-token invalidation on both platforms. Keep native credential storage unchanged. Full browser reloads require sign-in. If persistent web sign-in becomes a requirement, scope an intentional backend-supported cookie/session design rather than silently introducing browser token storage.
