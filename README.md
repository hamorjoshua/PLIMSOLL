# Balance

[<img src="public/icon-192.png" width="96" height="96" alt="Play Balance">](https://hamorjoshua.github.io/PLIMSOLL/)

Sow cargo downhill, collect sets and keep the hold level over 12 rounds. Tap a bay twice to sow its cargo. On level ground, choose the direction.

**PLIMSOLL** is a standalone, installable game for one player. It uses TypeScript, Vite and SVG. It has no backend or runtime libraries. The fonts are bundled with their licenses.

A timber hold, painted cargo and a load-line gauge show the current trim and incoming weights.

## Play locally

Use Node 22.18 or newer. In this repository run the following commands.

```sh
npm ci
npm run dev
```

Open the local URL from Vite. Tap a symbol below the board for a quick action guide, or use the book for the full rules. Settings control the score target, playback speed, previews and experimental rules. The curved arrow undoes a choice or a turn. The circular arrow opens the deal selector. Completed turns save in this browser on this device.

## Install and play offline

```sh
npm run build
npm run preview
```

Deploy the contents of `dist/` to a static HTTPS directory with its own URL. A localhost preview also supports service workers. On the first visit, keep the game open until the browser has cached the assets. Use the browser’s install command or Share → Add to Home Screen in Safari on iPhone. Development mode skips service worker registration.

## Verification

- `npm run check` checks all TypeScript sources.
- `npm test` exercises geometry, game rules and seeded replay.
- `npm run balance` reports bot performance.
- `node scripts/solve.ts` prints a sample winning replay.

The rules live in `src/engine/`, the board and controls in `src/ui/`, and the offline and update code in `src/frame/`. See [engine notes](ENGINE.md) for scoring, calibration, setup choices and experiments.

## Artwork

The board uses a 640 × 640 SVG coordinate system. The illustration in `public/art/` is 1280 × 1280. Keep movable pieces and touch targets aligned with the coordinates in the engine. The scenery is a separate background so it can scale independently from the board. The WebP sprites have matching PNG fallbacks. App icons, maskable artwork and Apple launch screens are in `public/`. The production service worker caches them alongside the game.
