---
name: kanpur-rush-qa
description: Play-test and verification workflow for KANPUR RUSH. Use after any change to gameplay, physics, police, levels, camera, HUD or 3D assets, before saying a milestone is complete, and whenever the user asks to check, test or play the game, reports a bug, lag or "bike atak gayi", or asks whether a level is too easy or hard. Includes an autoplay script that measures difficulty in seconds.
---

# KANPUR RUSH: play-test

Unit tests passed while police could never arrest the player and a stopped bike showed 99 km/h.
Both faults were in the wiring inside `main.js`, which unit tests do not cover. So run the game.

## 1. Fast checks

Run together: `npx vitest run` and `npx vite build --outDir <temp folder> --emptyOutDir`.

## 2. Autoplay probe

Start the dev server and open `http://localhost:5173/?tier=low&level=N&input=pc` at 640x360. Reload the
page before every run, then execute:

```js
const m = await import('/.claude/skills/kanpur-rush-qa/scripts/autoplay.js');
JSON.stringify(await m.runProbe({ mode: 'hold' }));
```

Locked levels silently fall back to an unlocked one, so check `level` in the result. To test them:
`snapshotSave()`, keep the result, `unlockAll()`, reload, probe, then `restoreSave(snapshot)` and
reload. The probe spends and earns coins in the player's save, so always restore it.

| Result | Meaning |
|---|---|
| `hold` ends in `DELIVERY_DONE` | The level can be won without steering: too easy |
| `stuckSec` high and `speedShownAtEnd` high | A blocked bike still counts as moving: bug |
| Long `chaseSec`, slow bike, `maxArrest` near 0 | Police cannot reach the player: bug |
| `weave` cannot finish | Check for an impassable obstacle |

Traffic timing differs between runs, so one result is an example. Run a level three times before
claiming a rate, and give the numbers.

Baselines after the 2026-12-27 fixes, one run each: Level 5 `hold` was caught at 16.6 s; Level 2 `weave`
delivered in 29.3 s; Level 7 `weave` was caught at 42.2 s.

## 3. Look at it

- Take screenshots at 1366x768, 1024x768, 360x800 and 915x412. Check that no button is covered, Hindi is
  not clipped, and toasts do not sit on result cards.
- `?shot=main_road|market_showcase|material_showcase|road_detail|police_chase|garage&level=N` gives a
  fixed camera for before and after images.
- Go through menu, ride, pause, challan, result and garage, then read console errors.

## 4. Performance

Read `window.__KANPUR_RUSH__.getPerf()` on low or medium. On high, the post-processing chain makes draw
calls read as 1, so ignore them. FPS from headless Chromium, a hidden browser pane or the probe is not
valid. Only a real phone or a visible desktop window counts. Without one, report "not measured".

## Reporting

Say what ran, the numbers, what failed and what was not tested. A milestone is complete when the user
has seen it and approved it, not when the build passes.
