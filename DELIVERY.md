# Delivery Gate

Status: PASS for the Intercom 0.1.7 production rollout and owner-directed priority layout. Physical phone, helmet, Bluetooth, and real riding audio behavior remain unverified and are not claimed as passing. Physical phone, helmet, Bluetooth, and real riding audio behavior remain unverified and are not claimed as passing.

## Evidence

- `npm run typecheck`: passed for client, server, and browser tests.
- `npm test`: 25 tests passed, 0 failed.
- `npm run test:e2e`: 7 tests passed, 1 LiveKit-only test skipped without the optional local server. Coverage includes three-rider presence, legacy audio upload/playback, Maps, two-rider Bitchord create/share/join/control, reconnect, stale-frame rejection, failed-publish rollback, ride conditions, and native update popup behavior.
- `LIVEKIT_E2E=1 npx playwright test e2e/voice.spec.ts`: passed with real two-browser WebRTC audio, microphone controls, removal, and reconnect.
- Production Bitchord probe: create, join, CORS, Android invite scheme, WebSocket origin/auth, current track, play, pause, seek, and next passed. Test members left the party afterward.
- Bitchord preflight from `https://intercom.gravbox.art`: HTTP 204 with the exact allowed origin, methods, and headers.
- `npm audit --omit=dev`: 0 vulnerabilities.
- `npm run build`: passed. The lazy-loaded LiveKit chunk is 568.49 kB and triggers Vite's size warning; no runtime performance score is claimed.
- Android `./gradlew assembleDebug`: passed with Java 21. APK metadata is version `0.1.7`, `versionCode 8`, package `art.gravbox.intercom`.
- Android emulator install: passed with the expected microphone and foreground-service permissions.
- Coolify deployment of commit `e317dbc`: Success. Production health and update metadata returned version `0.1.7`, `versionCode 8`.
- Production smoke test: real LiveKit remote audio, two-rider Bitchord create/share/join, current track, play, pause, next, seek, real Open-Meteo data, Leaflet map, external Google traffic handoff, mobile 390px layout, and zero console errors passed.
- Earlier real update flow: installed APK `0.1.2` displayed the `0.1.3` popup, `Download update` opened the external browser, and installing the newer APK removed the popup.
- APK `0.1.6` native checks: adaptive launcher icon visible in blue, battery optimization prompt accepted, rain alert scheduled and retained after swipe close, and foreground microphone service remained active after swipe close. Leaving the room stopped background audio state.
- Public APK download: HTTP 200 with SHA-256 `9027e9d0e44e93016cada684304e48ae12446577193ff497fc03f6968509f0f8`.
- Ride conditions: location permission, Leaflet/OpenStreetMap, external Google traffic handoff, Open-Meteo refresh, rain notifications, and responsive layouts passed browser regression tests.
- Visual review: 390px mobile and 1440px desktop Bitchord controller screenshots inspected, with no clipping or horizontal overflow.
- Contrast: nine current text/background combinations measured; the lowest ratio is 4.78:1, above the 4.5:1 normal-text requirement.
- Priority layout production proof: Voice, Bitchord, Maps, Link manual, Weather measured in the requested order, with real voice, map, and weather data, no mobile overflow, and zero console errors.

## Hard Gate

- R-02 PASS: source and documentation scan found no em dash character in product copy.
- R-03 PASS: responsive browser checks passed at 320, 390, 640, 900, 1024, and 1440px; narrow controls meet the 44px minimum target check.
- R-17 PASS: displayed numbers describe real configuration, queue, version, or playback state.
- R-18 PASS: no testimonials or invented people are present.
- R-23 PASS: visual assets use the owner-approved brand direction; initials remain honest placeholders.
- R-24 PASS: no dead navigation destinations are shipped.
- R-25 PASS: measured text contrast meets WCAG AA for the checked combinations.
- R-26 PASS: every enabled browser control in the new and existing flows has a real action and browser coverage.
- R-27 PASS: Bitchord, participants, audio, and updates include relevant empty, loading, reconnect, or error states.
- R-28 PASS: no FAQ is shipped.
- R-32 PASS: native controls, visible labels, update-dialog focus trapping, Escape, and visible focus indicators support keyboard use.
- R-33 PASS: features live directly in source; no source-patching utility is included.
- R-34 PASS: one outdoor-readable light theme is shipped and tested.
- R-35 PASS: the production build was run and browser click-through evidence recorded; Android compile and install are separately verified, not treated as physical audio proof.
- R-36 PASS: no compliance, uptime, customer, or unmeasured performance claims were added.
- R-37 PASS: owner direction is recorded in `DESIGN.md` with ENERGY 2 / RHYTHM 2 / MOTION 2.
- R-38 PASS: room, track, party, and status content comes from runtime data or clearly named test fixtures.
- R-39 PASS: controls use native elements, accessible names, pointer cursors, visible labels, and distinct disabled states.
- R-40 PASS: no unsized media, render-blocking third-party script, or unmeasured performance number is shipped.

## Purpose Gate

- R-01 PASS: no decorative gradients or glows were added.
- R-04 PASS: transport, music, speaker, Maps, and link icons have direct functional meanings.
- R-06 PASS: native system typography preserves outdoor readability without a font download.
- R-07 PASS: no background grid or technical texture is used.
- R-08 PASS: no decorative button arrows are used.
- R-09 PASS: status labels represent real connection or background-service state.
- R-10 PASS: glass remains limited to the sticky header.
- R-12 PASS: shadows are limited to primary elevation needs.
- R-13 PASS: no glow is used.
- R-14 PASS: Bitchord is the primary music task; legacy audio is a secondary disclosure, not a repeated feature-card template.
- R-19 PASS: only short tactile transitions are used, matching MOTION 2.
- R-22 PASS: no stock or generated illustration is used.

## Liveliness and Quality Locks

- Dials PASS: ENERGY 2 / RHYTHM 2 / MOTION 2 match `DESIGN.md`.
- Focal point PASS: room actions and current Bitchord track dominate their respective panels.
- Identity PASS: the custom connected-rider mark, restrained blue accent, tactile controls, and route motif remain consistent.
- C-1 to C-5 PASS: decisions have recorded reasons, controls work, sections serve actual tasks, states are resilient, and evidence is not fabricated.
- R-05, R-11, R-15, R-16, R-20, R-21, R-29, R-30, R-31 PASS: layout, radius, specific actions, copy, identity, light-theme rationale, palette, originality, and documented decision reasons remain consistent with the design system.

## Remaining Real-World Checks

- Install the release APK on physical phones and test the actual helmets before relying on it while riding.
- Verify microphone permission, foreground-service continuity, screen lock, app switching, loudspeaker, Bluetooth routing, and simultaneous Bitchord/Maps audio.
- Confirm mixer behavior on each Android device. The mixer changes device streams, not separate internal Bitchord channels.
- Keep the APK marked as a debug/test build until a signed production package and final packaging strategy replace Capacitor `server.url`.
- Set up before departure and never operate the controls while the vehicle moves.
