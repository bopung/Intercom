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
- Route motif: the paired-endpoint line connects the local rider with their group and preserves the product's original identity.
- Avatars: initials remain honest placeholders until the owner supplies profile imagery.
- Icons: any control glyph is tied directly to microphone or playback meaning and hidden from assistive technology because the visible text carries the accessible name.
- Status: dots and labels reflect real connection state and are paired with text, not color alone.

## Human and riding constraints

- Primary controls remain at least 44px tall, with extra spacing for touch.
- Light theme is deliberate for outdoor readability, not a missing dark-mode feature.
- Focus indicators use high-contrast blue with a 3px outline.
- Text reflows without clipping and long track names wrap anywhere.
- Form controls carry visible labels and scroll margins for mobile keyboard use.
- Safety copy remains visible: set up before departure and never operate the app while the vehicle moves.
