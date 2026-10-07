# Authoritative MASE backend change

This directory contains the exact files sent to the backend repository's pull
request. It is **not** a second API server or part of the Replit runtime.

- Repository: https://github.com/CompassionateITWEBDEV/MASE-Behavioral-Health-EMR-dev
- Base branch: `main`
- Pull request: https://github.com/CompassionateITWEBDEV/MASE-Behavioral-Health-EMR-dev/pull/611
- Runtime route: `app/api/v1/mobile/appointments/route.ts`
- Focused tests: `scripts/mobile-appointments-regression.test.cjs`
- Contract: `docs/MOBILE_APPOINTMENT_DISCOVERY.md`

The backend pull request must be merged and that MASE deployment updated
before live mobile discovery can succeed. The mobile app fails explicitly
when the upstream endpoint is unavailable; self check-in remains available.
