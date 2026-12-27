# KANPUR RUSH Realism Roadmap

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

Status: **in progress**

1. Build the current source before capture so screenshots match the current working tree.
2. Capture `main_road`, `road_detail`, `market_showcase`, `shortcut_gali`, and one dusk/night shot at high quality; capture `main_road` at medium and low too.
3. Inspect road material/texture repetition, bike and auto material response, contact shadows, reflections, bloom, fog, and scene readability.
4. Record concrete visual issues below before making rendering changes.

Progress: current source builds. Updated `mesa-vulkan-icd-swrast` to 26.3.3 and installed Python Playwright/Pillow without the optional Firefox package. A WebGL 2 canvas and a minimal Three.js scene both render in Chromium. The user-provided in-app screenshot confirms the live game renders; only headless game capture loses the context after shader setup. Captured live `main_road` and `road_detail` views in the in-app browser. Added the deterministic `road_detail` inspection shot to frame an actual generated pothole. The source audit confirms that the road already has PBR asphalt maps, localized puddle meshes, and a high-tier planar river reflector, so later phases should tune and review these systems instead of adding duplicates.

Done when: a fresh, reproducible screenshot set exists and the next phase is selected from observed issues.

### Phase 2 — Material and surface detail pass

Status: **in progress**

Progress: toned down metalness on tinted vehicle windows and lowered the clear bike windshield metalness/opacity. Also tuned bike tank/fender/panel paint toward dielectric paint with a softer clearcoat, and reduced metallic response on painted stripes. Production builds succeed. Live browser capture now works with the canvas-to-image overlay; the vehicle close-up review is still pending.

1. Tune asphalt, dust, curb, tire rubber, painted metal, chrome, glass, seat, and facade materials as distinct surfaces.
2. Add or adjust subtle dirt, wear, and roughness variation where it fits Kanpur streets.
3. Check the bike and auto in the same close showcase views.

Done when: materials read differently under the same light, without noisy textures or over-shiny paint.

### Phase 3 — Wet roads and puddles

Status: **in progress**

Progress: live `road_detail` review found the first Level 1 pothole sitting on the center dash and the water showing a regular crosshatched pattern. Pothole placement now stays clear of the center dash and edge lines. The rim silhouette is smoother and less pale; the puddle uses a smooth dielectric surface, a smaller understated wet rim, and no crosshatched normal map. The browser close-up shows the pothole on the lane side, away from the center marking. Production build succeeds; other lighting moods and quality tiers remain to review.

1. Audit the existing localized pothole/puddle meshes and confirm which levels expose them.
2. Keep dry asphalt matte and tune wet patches for selective, restrained highlights.
3. Make puddles avoid obscuring lane markings, hazards, and the player's path.

Done when: dry/wet contrast reads clearly and gameplay remains legible.

### Phase 4 — Reflections by quality tier

1. Review the existing high-tier planar river reflection and identify where puddle/vehicle reflections are actually needed.
2. Tune reflection resolution, update rate, and distance limits; avoid full-scene planar reflection for small puddles.
3. Provide a cheaper or disabled path for low tier and a practical medium-tier path.

Done when: reflections improve the scene without visible instability or an unacceptable frame cost.

### Phase 5 — Contact shading and ambient occlusion

1. Audit existing real-time shadows and contact shadows first.
2. Add ambient occlusion only where it improves grounding: tires, vehicle undersides, props, and building contacts.
3. Scale or disable expensive shading in low tier.

Done when: objects feel grounded and corners retain detail instead of turning muddy.

### Phase 6 — Lighting, bloom, and atmospheric tuning

1. Tune daylight and dusk/night separately.
2. Keep bloom focused on lamps, headlights, and bright signs.
3. Tune fog to support distance depth without hiding traffic, turns, or HUD information.

Done when: lights glow softly, scene contrast stays readable, and day/night moods remain distinct.

### Phase 7 — Foliage and environment polish

1. Improve roadside tree/greenery shape and color variation with locally appropriate assets.
2. Tune foliage lighting and shadows by quality tier.
3. Preserve clear sightlines to the road, hazards, and shortcuts.

Done when: the environment has more depth without looking overgrown or reducing gameplay visibility.

### Phase 8 — Kanpur place identity

Status: **in progress**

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

Progress: added per-level facade palette and shop-sign pools in level data, and connected them to deterministic facade generation. This is the first visual identity slice; landmark silhouettes and route-specific street props are still to do. The Bithoor route should use riverfront and ghat references consistent with [Incredible India’s Brahmavart Ghat guide](https://www.incredibleindia.gov.in/en/uttar-pradesh/kanpur/brahmavart-ghat).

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
