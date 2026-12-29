# James kiosk UI

The touchscreen app that runs full-screen on the Pi, next to
the bottles. Preact + TypeScript + Vite; talks to `../server` over REST and
Server-Sent Events (see `src/api.ts`, `src/App.tsx`).

```sh
npm install
npm run dev        # http://localhost:5173, server expected on :8000
npm run build      # tsc + vite -> build/ (served by ../server)
npm run lint       # oxlint
```

The panel is 800x480 and hangs on its side: `Stage.tsx` turns the page upright.
A browser window that is taller than wide shows it as it is.

## Screens

| Screen | File | Notes |
| --- | --- | --- |
| Home | `HomeScreen.tsx`, `RecipeCarousel.tsx` | A ring of drinks; only what can be poured now. Surprise me, shot mode, bottles (gear, read only), power. |
| AI drink | `AiDrinkScreen.tsx` | A drink James has just invented: add it to the menu or not. |
| Pouring | `GlassPrompt.tsx`, `PouringScreen.tsx`, `BottleStrip.tsx` | Asks for the glass, then counts down and shows the open optic. Stop closes it. |
| Done | `DoneScreen.tsx` | What to add by hand; goes home by itself. |
| System | `SystemStates.tsx`, `ShutdownPrompt.tsx` | Loading, offline (events down > 4 s), pour stopped, shutting down. |

Touches go through `src/tap.ts`: a finger may slide a little and still press.

## Drink pictures

`src/assets/drinks/*.webp` are 3D renders made by `art/render_drinks.py`
(Blender's Cycles; how to run it is at the top of the file). A drink is one
line in its `DRINKS` table, and the file name is the recipe's `imageUrl`.
Pictures are 320 px: the screen never shows them larger than 260.

The Pi is slow: avoid CSS `filter` and endless animations, they are redrawn on
every frame. The kiosk's browser is WPE WebKit, so try things in Safari too.

## Design tokens

All in `src/index.css` `:root`.

| Token | Value | Use |
| --- | --- | --- |
| `--accent` / `--accent-dark` | `#1b95e0` / `#0a84d0` | brand blue: primary buttons, selected tabs, fills |
| `--purple` | `#6a2c91` | brand purple: AI pill gradient |
| `--bg`, `--surface`, `--surface-2`, `--surface-3` | `#0b0b0e` … `#2d2d38` | page, cards, controls, tracks |
| `--text`, `--text-2`, `--text-muted` | `#f4f3ef`, `#c3c2b8`, `#8f8e85` | ≥ 4.5:1 on the surfaces above |
| `--danger`, `--warn`, `--ok` | `#e04545`, `#f5b324`, `#2fc26a` | always paired with an icon or word |
| `--drink`, `--drink-soft` | per screen | the current drink's colour, set inline |
| `--fs-small … --fs-count` | 16 / 20 / 24 / 28 / 44 / 64 / 160 px | body 20, drink names 28, headlines 44–64, countdown 160 (128 on 600 px tall) |
| `--touch`, `--touch-lg`, `--touch-xl` | 64 / 80 / 96 px | min tap height; primary action per screen uses xl |
| `--gap`, `--gap-lg` | 12 / 24 px | spacing between tap targets ≥ 8 px |
| `--radius`, `--radius-sm` | 16 / 10 px | |
