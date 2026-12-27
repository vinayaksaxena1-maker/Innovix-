# KANPUR RUSH Realism Roadmap

> **Replaced on 2026-12-27 by [the master plan](KANPUR_RUSH_MASTER_PLAN.md).** Kept as history.
> Correction: "complete" below means the rendering pass was made, not that the visual goal was met. The
> saved performance figures are not usable, and Phase 9 was never started.

## Goal

Move KANPUR RUSH toward the grounded, detailed look shown in the two reference videos while keeping its Kanpur street identity, readable arcade gameplay, and mobile performance.

The mountain video is a reference for rendering techniques (foliage, soft shadows, reflections, fog, and bloom), not for the game's setting. The auto video is a reference for vehicle materials, roughness, contact with the road, and wet-surface reflections.


## Kanpur identity requirement

The game should read as Kanpur even when the HUD and mission title are hidden. The source already names Mall Road, Naveen Market, Gumti No. 5, Swaroop Nagar, Civil Lines, Ghantaghar, Bithoor, and the Ganga Barrage. It also has Hindi/English dukaan boards, chai and paan shops, sabzi thelas, autos/e-rickshaws, UP Police barricades, cows, dogs, overhead wires, bunting, and a UP-78 bike plate.

Current gap: many areas still share the same procedural bazaar language. Give each route a distinct street profile, storefront mix, signage, and one or two recognizable place anchors. Keep local clutter and wear believable, and preserve gameplay sightlines and mobile performance. Reuse the existing Kanpur details where they fit instead of scattering the same props uniformly across every route.

## Current baseline from source review

- Three.js uses ACES filmic tone mapping, outdoor environment lighting, fog, shadows, and a high-tier bloom pipeline.
- Low, medium, and high quality tiers already exist.
- Road, bike, building, and vehicle materials already use roughness/metalness values; improvement should focus on consistent tuning and surface detail.
- The project has deterministic `?shot=` views and `scripts/capture_shots.py` for repeatable visual/performance captures. Python Playwright and Pillow are now installed from Termux packages. Chromium CLI creates WebGL 2 with SwiftShader, and `scripts/capture_shots.py` now prefers the installed system Chromium with the Termux SwiftShader flags. A minimal Three.js scene renders in SwiftShader, but the game loses its WebGL context in headless capture. The user-provided in-app browser screenshot (garage view, 2026-12-27) confirms that the live game browser renders the 3D bazaar and bike. The browser-tool native screenshot omits the WebGL surface. A working in-app inspection method copies `#game-canvas.toDataURL()` into an image element below the HUD before taking the browser screenshot. This shows the live 3D scene and HUD; the user-provided device screenshot and this canvas-image capture are visual references. Headless Chromium can still lose the game context.

## Work order

### Phase 1 — Capture and inspect the visual baseline

Status: **complete**

1. Build the current source before capture so screenshots match the current working tree.
2. Capture `main_road`, `road_detail`, `market_showcase`, `shortcut_gali`, and one dusk/night shot at high quality; capture `main_road` at medium and low too.
3. Inspect road material/texture repetition, bike and auto material response, contact shadows, reflections, bloom, fog, and scene readability.
4. Record concrete visual issues below before making rendering changes.

Progress: production build passes. Added deterministic `road_detail` and Level 7 dusk shots to `scripts/capture_shots.py`. Captured and inspected `main_road` at high/medium/low plus `road_detail`, `market_showcase`, `shortcut_gali`, and Level 7 dusk under `artifacts/screenshots/round2/`. The source audit confirms that the road already has PBR asphalt maps, localized puddle meshes, and a high-tier planar river reflector, so later phases should tune and review these systems instead of adding duplicates.

Baseline findings (2026-12-27):
- Main-road lane markings and traffic remain readable across all three quality tiers; low tier drops much of the foliage and surface detail, as expected.
- Asphalt cracks and texture detail are visible without an obvious repeating tile in the captured road views. The pothole stays clear of the center marking, though its dark inner edge still reads angular at close range.
- Market storefronts and props establish a Kanpur bazaar, but the repeated two-storey shop rhythm still makes route areas look similar.
- The shortcut capture reads mostly as the main street edge; the shortcut entrance is not clear in the frame.
- Level 7 dusk lighting reads distinctly from daylight, and the HUD remains legible.
- Capture summary reports three transient resource-load errors and high-tier draw-call counts of 1 despite complete rendered screenshots. Treat those performance counters as unreliable; no active game errors or page exceptions were recorded.

Done when: a fresh, reproducible screenshot set exists and the next phase is selected from observed issues.

### Phase 2 — Material and surface detail pass

Status: **complete**

Progress: added a deterministic `material_showcase` close-up with the bike and auto under the same light. Tuned the live motorcycle GLB paint override and procedural bike paint toward dielectric paint with softer clearcoat; made bike seat and windshield more matte. Reduced auto paint/pinstripes metalness. Corrected the shared vehicle PBR palette so painted bodywork uses a dielectric paint row and low-roughness glass uses a non-metal glass row. Existing asphalt, dust, curb, tire, chrome, and facade settings already use distinct roughness/metalness and surface maps; kept those values and avoided extra wear layers because the road already has clear cracks/dust detail. Captured before/after close-ups; the final view remains readable with no noisy surface treatment. Production build passes. The final capture logged one 404 resource request, with no page exception or active game error.

1. Tune asphalt, dust, curb, tire rubber, painted metal, chrome, glass, seat, and facade materials as distinct surfaces.
2. Add or adjust subtle dirt, wear, and roughness variation where it fits Kanpur streets.
3. Check the bike and auto in the same close showcase views.

Done when: materials read differently under the same light, without noisy textures or over-shiny paint.

### Phase 3 — Wet roads and puddles

Status: **complete**

Progress: source audit confirms all seven levels configure localized potholes (2, 3, 4, 3, 4, 6, and 5). The existing generator keeps them off center/edge markings and shortcuts; the road renderer batches each pit, wet rim, and puddle into instanced meshes. Captured and reviewed `road_detail` at high, medium, and low plus Level 7 dusk under `artifacts/screenshots/round2/`. Dry asphalt remains matte; the water patch and restrained rim stay distinct and readable at every tier/mood. No extra road material changes were needed. Production build passes. High-tier capture logged transient resource-load errors, with no page exceptions or active game errors.

1. Audit the existing localized pothole/puddle meshes and confirm which levels expose them.
2. Keep dry asphalt matte and tune wet patches for selective, restrained highlights.
3. Make puddles avoid obscuring lane markings, hazards, and the player's path.

Done when: dry/wet contrast reads clearly and gameplay remains legible.

### Phase 4 — Reflections by quality tier

Status: **complete**

Progress: kept planar reflection confined to Ganga bridge-span water; puddles and vehicles still use their local materials without scene reflectors. High tier now uses a 384×192 target with no MSAA, refreshed every 100 ms nearby and 400 ms beyond 120 m. Medium uses a 192×96 target with no MSAA, refreshed every 150 ms nearby and 600 ms beyond 120 m. Low disables planar reflection and retains its cheaper animated water. Added a reflection-camera side guard so underside reflection passes do not consume the normal camera's update interval. Captured and inspected `river_reflection_high`, `river_reflection_medium`, and `river_reflection_low` under Level 7. All tiers render without reflection recursion or page exceptions; high-tier renderer counters remain unreliable, so no FPS/frame-cost claim is recorded. Production build passes.

1. Review the existing high-tier planar river reflection and identify where puddle/vehicle reflections are actually needed.
2. Tune reflection resolution, update rate, and distance limits; avoid full-scene planar reflection for small puddles.
3. Provide a cheaper or disabled path for low tier and a practical medium-tier path.

Done when: reflections improve the scene without visible instability or an unacceptable frame cost.

### Phase 5 — Contact shading and ambient occlusion

Status: **complete**

Progress: audited existing shading before adding AO. Low tier already disables directional shadow maps; medium/high use 1024/2048 shadow maps. The bike has one soft radial contact quad that softens while airborne; every vehicle uses one shared-texture contact quad without casting or receiving extra shadows. Road shoulders and shop recess textures already carry localized contact/AO shading. Captured the same bike/auto showcase at high, medium, and low. All tiers keep wheels and vehicle undersides grounded, while shop recesses retain visible detail. Existing contact layers are small and static; no screen-space AO or extra shadow passes were needed.

1. Audit existing real-time shadows and contact shadows first.
2. Add ambient occlusion only where it improves grounding: tires, vehicle undersides, props, and building contacts.
3. Scale or disable expensive shading in low tier.

Done when: objects feel grounded and corners retain detail instead of turning muddy.

### Phase 6 — Lighting, bloom, and atmospheric tuning

Status: **complete**

Progress: compared daylight and Level 7 dusk at high quality, then captured Level 7 dusk at low quality. Daylight road markings and shop signs stay crisp; dusk lamps glow softly while traffic, turns, and HUD remain readable. Low tier keeps the dusk mood and visibility without the high-tier bloom pipeline. Existing mood-specific exposure, fog, and bloom settings meet the readability target, so no runtime lighting changes were needed.

1. Tune daylight and dusk/night separately.
2. Keep bloom focused on lamps, headlights, and bright signs.
3. Tune fog to support distance depth without hiding traffic, turns, or HUD information.

Done when: lights glow softly, scene contrast stays readable, and day/night moods remain distinct.

### Phase 7 — Foliage and environment polish

Status: **complete**

Progress: audited the existing neem/peepal canopy system and compared the high/low `main_road` captures. Roadside trees already use curved branches, three foliage shade buckets, seeded per-cluster color variation, and reduced branch/card counts on low tier. The low-tier view keeps the road, hazards, and turns clear; the high-tier view adds canopy depth without blocking the route. Existing foliage and tier settings meet the sightline target, so no extra geometry or shader work was needed.

1. Improve roadside tree/greenery shape and color variation with locally appropriate assets.
2. Tune foliage lighting and shadows by quality tier.
3. Preserve clear sightlines to the road, hazards, and shortcuts.

Done when: the environment has more depth without looking overgrown or reducing gameplay visibility.

### Phase 8 — Kanpur place identity

Status: **complete**

1. Map each mission to a distinct street character using its existing route names and pickup/drop labels.
2. Give each area its own storefront/signboard mix and a small number of recognizable visual anchors; keep Hindi and English text readable from gameplay distance.
3. Reuse local street life—chai/paan stalls, sabzi carts, autos, e-rickshaws, UP Police, and neighborhood traffic—where it fits the route.
4. Review the routes without the HUD to confirm they do not all read as the same generic bazaar.

Initial route identity map:

| Level | Existing route identity | First-pass street direction |
| --- | --- | --- |
| 1 | Mall Road → Green Park Gate | Broader, shaded commercial street; tea and mixed retail signs; lighter civic storefront palette. |
| 2 | Naveen Market → Parade Chauraha | Dense shopfront rhythm; cloth, sweets, electronics, and busy crossing cues. |
| 3 | Gumti No. 5 → Ashok Nagar | Neighborhood market; dairy, kirana, paan, and sabzi cues with compact frontage. |
| 4 | Swaroop Nagar → Moti Jheel → LLR Hospital Gate | Medical and park wayfinding, pharmacy boards, and greener frontage. |
| 5 | Civil Lines → Kanpur Club → Sirsaiya Ghat | Existing heritage palette, club frontage, wider setbacks, and civic street dressing. |
| 6 | Kanpur Central → Ghantaghar → General Ganj | Transport and wholesale-market cues, hardware/cloth/electronics boards, and a clock-tower silhouette. |
| 7 | Bithoor / Ganga Barrage → Atal Ghat → Brahmavart Ghat | Bridge approach, open Ganga views, ghat steps, and small riverside activity. |

Progress: per-level facade palettes and shop-sign pools feed deterministic facade generation. Added a procedural Ghantaghar clock-tower silhouette beside the Level 6 road. Captured all seven routes without the HUD in `artifacts/screenshots/round2/route_identity_l1.png` through `route_identity_l7.png`: the profiles show their own storefront/sign mixes, Level 3 sabzi carts, Level 5 heritage frontage, Level 6 tower, and Level 7 bridge/river section. Route hazards and the roadway remain visible. The Bithoor route's riverfront treatment follows [Incredible India’s Brahmavart Ghat guide](https://www.incredibleindia.gov.in/en/uttar-pradesh/kanpur/brahmavart-ghat).

Done when: players can tell the route areas apart from their street shapes, storefronts, signage, and landmarks while hazards remain easy to read.

### Phase 9 — Cross-tier and device review

1. Re-capture the same canonical views at low, medium, and high tiers.
2. Compare visual quality, frame timing, draw calls, and GPU resource use against Phase 1.
3. Tune tier defaults and document any effect limits.

Done when: high quality gains detail while low/medium remain playable and readable on target devices.

## Visual review checklist

- [ ] Asphalt has believable color and roughness variation.
- [ ] Bike and auto materials differ across paint, rubber, metal, glass, and fabric.
- [ ] Tires, vehicles, and props sit convincingly on the ground.
- [ ] Wet patches reflect selectively; dry road does not look glossy.
- [ ] Bloom does not wash out road detail, signs, or HUD.
- [ ] Fog and foliage preserve traffic and route visibility.
- [ ] Low/medium/high tiers have intentional visual and performance differences.

## Baseline findings

To be filled after fresh screenshots are captured. Keep findings tied to a shot name and quality tier.

| Shot / tier | Finding | Planned response |
| --- | --- | --- |
| In-app browser / garage | User device screenshot and a canvas-to-image capture show the live bazaar, bike, road, and HUD. Native browser-tool screenshot omits the WebGL surface; canvas-to-image overlay makes it visible. | Use the overlay method for road and material reviews. |
| Headless Chromium / WebGL 2 | Simple WebGL and minimal Three.js renders work; game capture loses its context after shader setup. | Keep separate from live browser inspection; do not use it to judge the game’s appearance. |
| Source audit | Asphalt PBR maps, puddle meshes, and high-tier river planar reflection already exist. | Tune existing systems instead of duplicating them. |
| Vehicle materials / source pass | Tinted windows are dielectric; bike paint has a softer clearcoat and less metallic response. | Review in a real gameplay capture and tune paint highlights/tint if needed. |
| Main road / high, in-app browser | Dry asphalt shows strong long cracks. The first gameplay frame has no puddle in the near foreground. | Review crack scale and color after the surface close-up pass. |
| Road detail / high, in-app browser | Close view exposed a pothole overlapping the center dash and a visibly gridded water surface. The current close-up shows a smoother, darker puddle placed clear of the dash. | Check the same surface at medium/low and in dusk light; adjust crack scale after those captures. |
| Puddle material / source pass | Puddle water has zero metalness, lower reflection strength, a smooth shape, and no water normal map; the wet rim is subtler. | Inspect wet/dry contrast and highlight response in other lighting moods. |
