# KANPUR RUSH — Full Game Redesign Plan

> **Replaced on 2026-12-27 by [the master plan](KANPUR_RUSH_MASTER_PLAN.md).** Kept as history.
> Correction: Home and Garage have their layout done, but not their art. The rider and bike do not match
> the reference sheets, and Ride Now overlapped the mission strip at 1024x768 (now fixed).

**Status:** Home/menu and Garage layouts done, art pending; remaining milestones moved to the master plan
**Visual north star:** [Home screen concept](design/kanpur-rush-home-concept.png)

## Progress

- [x] **1. Menu/home** — live Kanpur scene, large title, Ride Now/Garage actions, mission preview, compact mission rail, responsive layout.
- [x] **2. Garage** — live 3D bike showroom, clearer bike/upgrade cards, orange-charcoal visual treatment, responsive shop panel.
- [ ] 3. Gameplay HUD
- [ ] 4. Pause and challan
- [ ] 5. Delivery done and shift over
- [ ] 6. World art pass
- [ ] 7. Polish and verification

**Milestone 1 evidence:** `pnpm build` passed. Previewed at 1440×900, 915×412, and 390×844; Ride Now reached the existing `PLAYING` state. The page reported one missing `/favicon.ico` request (404); no other browser errors were reported.

**Milestone 2 evidence:** `pnpm build` passed. Previewed the Garage at 1440×900, 915×412, and 390×844; the mobile panel scrolls and its upgrade actions retain 44px touch targets. Back returned to `MENU`. No purchases were made during the UI check. The only browser error remains the missing `/favicon.ico` request (404).

## Generated visual references

These images define the intended art direction and should guide the redesign. They are concept sheets, not production-ready runtime models or textures.

- [Rider character sheet](design/kanpur-rush-rider-character-sheet.png) — outfit, helmet, delivery pack, and front/side/back silhouette consistency.
- [Delivery bike sheet](design/kanpur-rush-delivery-bike-sheet.png) — orange/charcoal bike proportions, delivery rack, and view references for the Garage.
- [Kanpur world assets sheet](design/kanpur-rush-world-assets-sheet.png) — police SUV, chai cart, barricade, cone, streetlight, shop, tree, and landmark direction.

## Product brief

Redesign the existing 3D arcade bike delivery and police escape game as one cohesive, readable Kanpur street experience. The home screen should follow the attached concept: cinematic rider and police chase as the backdrop, a bold KANPUR RUSH title, one obvious **RIDE NOW** action, and compact coin/settings controls. Carry the same orange, charcoal, cream, and teal visual language through every game screen.

**Players:** casual arcade players on desktop and touch devices.
**Goals:** make starting a ride obvious, make delivery/chase status legible in motion, and make levels, garage upgrades, and results feel like parts of the same game.
**Constraints observed:** existing Vite + Three.js renderer, Rapier physics, procedural Kanpur world, Web Audio, save persistence, and eight FSM states (`MENU`, `COUNTDOWN`, `PLAYING`, `PAUSED`, `CHALLAN_CAUGHT`, `DELIVERY_DONE`, `SHIFT_OVER`, `GARAGE`). Keep these systems and their current data contracts unless implementation proves a specific UI need. No server or new dependency is proposed.

## 1. Product requirements (PRD)

### Scope

- **Home/menu:** cinematic animated 3D backdrop; game logo/title and short delivery/dodge/escape line; primary Ride Now button; selected mission preview; coins and settings; compact keyboard/touch hints.
- **Garage:** prominent 3D bike preview, bike selection/unlock state, upgrade cards, costs, and clear buy/equip feedback.
- **Ride:** maintain a quiet HUD with delivery objective/progress, timer, score/coins, boost, and police pursuit/wanted feedback. Controls must remain usable on desktop and touch.
- **Pause and outcomes:** clear resume/retry/menu actions; delivery success and shift-over show rewards, stars or score, and next step; challan state explains the consequence and recovery.
- **Shared visual system:** consistent typography, button hierarchy, icon treatment, spacing, motion, responsive layout, and accessible focus/contrast.

### Out of scope

- Changing driving physics, mission rules, level generation, economy balance, save format, or adding online services.
- New missions or bikes unless the current content cannot support the screen design.

### Acceptance measures

- A first-time player can identify how to start and what controls to use from the menu.
- Main action and mission context remain visible at common desktop and touch aspect ratios.
- During a ride, critical objective and hazard feedback do not compete with the road.
- Existing menu → ride → outcome → menu/garage transitions and save-backed values continue to work.
- Each screen has designed default, loading, empty, error, and fallback behavior where applicable.

## 2. Technical requirements (TRD)

- Keep the current Three.js canvas as the shared world/backdrop and `src/ui/hud.js` as the DOM UI owner. Keep `src/styles.css` as the shared token and responsive styling layer.
- Keep `src/core/fsm.js` state transitions and existing HUD callbacks as the screen contract. Avoid gameplay or save changes for visual-only work.
- Use existing save values for coins, selected/unlocked bikes, level selection/results, graphics tier, and sound. Show sensible defaults if stored data is absent or malformed; show clear feedback if a purchase/action fails.
- Use the generated rider, bike, and world sheets as visual targets while auditing current assets. Reuse or adapt existing project models first; only create/replace runtime assets where a specific visible gap remains. The PNG sheets themselves are design references, not substitutes for game-ready 3D models or textures.
- Tune camera framing, scene mood, layering, and UI before introducing new packages.
- Target stable rendering on existing quality tiers. Reduce background animation/effects on lower tiers and small screens. Keep buttons keyboard-focusable, labels understandable, and text readable over the 3D scene.
- **Technical risks:** a 3D hero composition can obscure controls at narrow ratios; heavy blur/bloom/animation can reduce low-tier performance; a visual pass can accidentally alter callback/state behavior. Address with responsive layout checks, tier-aware effects, and state/callback regression checks at each screen milestone.

## 3. App flow

```mermaid
flowchart TD
  M[Menu: cinematic Kanpur chase] -->|Ride Now| C[Countdown]
  M -->|Garage| G[Garage: bike and upgrades]
  G -->|Back| M
  G -->|Ride| C
  C --> P[Playing: delivery and pursuit HUD]
  P -->|Pause| Q[Paused]
  Q -->|Resume| P
  Q -->|Garage or Menu| G
  P -->|Caught| H[Challan caught]
  H -->|Continue/retry| P
  H -->|Shift ends| O[Shift over]
  P -->|Delivery complete| D[Delivery done]
  P -->|Time/shift ends| O
  D -->|Next ride| C
  D -->|Garage/Menu| G
  O -->|Retry| C
  O -->|Garage/Menu| G
```

Show a brief in-screen loading/transition treatment only when assets or physics are genuinely initializing. If no mission/bike data exists, fall back to the first available option. If save reads/writes fail, keep the ride usable, show a non-blocking message, and avoid presenting an uncommitted purchase as successful. Respect reduced motion and provide a static menu backdrop fallback.

## 4. UI/UX design brief

- **Menu:** match the concept composition and hierarchy. Keep the rider/police chase as the hero, put title and primary action in a high-contrast panel, and reserve a small corner for currency/settings. The supplied image is a visual reference, not a runtime background asset requirement.
- **Garage:** same palette and typography; large bike model with clear selected/equipped status; upgrades grouped by effect and cost; disable unavailable actions with a reason.
- **Gameplay:** edge-aligned HUD, compact objective/progress, high-contrast numeric readouts, restrained alerts for police, challan, boost, and delivery. Keep the center and road view clear.
- **Pause/outcomes:** focused cards over a dimmed world; one primary action per state; reward details and retry/continue paths clearly separated.
- **Responsive/accessibility:** desktop gets keyboard hints; touch gets visible thumb-safe controls where relevant. Reflow panels for portrait/narrow screens, preserve safe areas, use visible focus rings, avoid color-only status, and support reduced motion.
- **Content tone:** energetic, concise arcade language; keep existing Kanpur/Hindi flavor where it improves local identity and remains readable.

## 5. Data and persistence

No backend schema or API is needed for this redesign. The current local save is the source of truth. Continue using existing fields: `coins`, `highScore`, `unlockedLevel`, `selectedLevel`, `levelResults`, `unlockedBikes`, `selectedBike`, `upgrades`, `soundEnabled`, `graphicsTier`, `bestStreak`, `totalDeliveries`, and `totalChallans`. Do not migrate or rename fields for a visual redesign. Treat absent values as the current defaults and surface persistence failures without blocking play.

## 6. Implementation plan

Do one screen per milestone and review it before moving to the next.

1. **[Complete] Menu/home:** established the cinematic live-street composition, large title, Ride Now hierarchy, compact mission preview/rail, and responsive layouts using existing callbacks. Checked desktop and narrow/touch ratios.
2. **[Complete] Garage:** restyled the live 3D bike showroom, title area, selected-bike summary, bike cards, and upgrade cards around the delivery bike reference; retained existing purchase/selection callbacks and save-backed values. Checked desktop, landscape, and mobile layouts.
3. **Gameplay HUD:** tune hierarchy and placement for objective, timer, score, boost, and pursuit; check road visibility and desktop/touch controls.
4. **Pause and challan:** unify overlays and recovery actions; verify each current FSM transition.
5. **Delivery done and shift over:** align reward/result cards and next-step actions; verify existing result data and save updates.
6. **World art pass:** compare current police, street props, shopfronts, trees, and landmarks against the world assets sheet; prioritize mismatched silhouettes/materials and adapt existing procedural/model assets where feasible. Preserve road readability and quality-tier budgets.
7. **Polish and verification:** check all screens at supported aspect ratios and quality tiers; inspect console/runtime errors and confirm state navigation, keyboard/touch input, and persistence. Record any visual or behavior regressions before closing the redesign.

**Definition of done:** all eight existing game states use one coherent visual system; the menu follows the supplied concept’s composition; responsive controls and fallback/error states are covered; existing gameplay and persistence behavior still works; no unrelated files or systems were changed.

## Assumptions / open decisions

- The generated concept defines the home screen direction; exact assets, logo treatment, and whether the backdrop is live 3D remain implementation choices.
- Character, bike, and world sheets are visual references; their details may be adapted to fit existing models, rigging, and performance limits.
- The current controls, currencies, levels, bikes, and save fields remain authoritative.
- No additional product decision blocks this plan. Before implementation, review the home-screen milestone first, then proceed screen by screen.
