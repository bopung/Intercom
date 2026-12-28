# Design direction

Status: direction supplied by the product owner on 27 December 2026: modern, polished, easy to use, with Apple-like iOS controls. This is not a clone of a specific Apple product.

Design read: a multi-rider utility for mobile users in a clean, tactile iOS visual language. Dials: ENERGY 2 / RHYTHM 2 / MOTION 2.

## System

- Palette: cloud gray canvas, white surfaces, near-black ink, and a restrained iOS blue accent for primary actions.
- Typography: the native system font stack keeps text familiar on iOS/Android and avoids a render-blocking font download.
- Layout: join uses an editorial headline beside one focused form; the room keeps voice and music as two large task panels that stack on mobile.
- Radii: 28px panels, 14px inputs/buttons, 20px header. Pills are reserved for live status and avatars, not applied indiscriminately.
- Glass: only the sticky header uses translucency so persistent connection state remains legible over scrolling content.
- Shadow: selective elevation for the join form and primary voice task; secondary areas remain grounded with borders.
- Motion: short hover/pressed transitions provide tactile feedback. No perpetual motion, parallax, or decorative entrance animation.
- Brand mark: two endpoints and two directional paths represent connected riders. The same custom SVG is used on web, favicon, web icons, and Android launcher/splash assets.
- Avatars: initials remain honest placeholders until the owner supplies profile imagery.
- Icons: the small custom SVG set uses direct microphone, music, map, link, edit, and location meanings. No external icon library or decorative emoji is used.
- Status: dots and labels reflect real connection state and are paired with text, not color alone.

## Human and riding constraints

- Primary controls remain at least 44px tall, with extra spacing for touch.
- Light theme is deliberate for outdoor readability, not a missing dark-mode feature.
- Focus indicators use high-contrast blue with a 3px outline.
- Text reflows without clipping and long track names wrap anywhere.
- Form controls carry visible labels and scroll margins for mobile keyboard use.
- Safety copy remains visible: set up before departure and never operate the app while the vehicle moves.

## Ride conditions

- The owner-directed card order is Voice Intercom, Bitchord, Maps, manual links, Weather, then device audio. Voice and music are full-width primary tasks instead of a secondary two-column grid.
- Maps and weather are separate cards so location/traffic can be checked before manual-link fallback and forecast details. Both remain lazy-loaded.
- Leaflet and OpenStreetMap provide the interactive map without an API key. Google Maps traffic opens externally with its real traffic layer because the full traffic page blocks iframe embedding. Traffic alerts are not claimed without a real traffic-data provider and destination.
- Open-Meteo supplies current conditions and a twelve-hour precipitation forecast. Rain alerts use the actual first hour with probability at least 50 percent, never fabricated weather values.
- Native local notifications preserve the selected rain alert on Android. Browser notifications are explicitly described as limited to an open app.
- Map and weather remain secondary to voice and Bitchord controls. Empty, loading, error, and permission states use the existing surface and muted palette.
