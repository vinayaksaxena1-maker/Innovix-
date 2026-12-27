---
name: kanpur-rush-3d-art
description: Art direction and 3D asset pipeline for KANPUR RUSH (Three.js, GLB, Blender). Use for any visual work on the game world - rider, bike, police jeep, autos, shops, trees, landmarks, roads, camera, lighting, materials - and for questions about the concept images in docs/design. Trigger on "graphics bekar hai", "3D modern banao", "bike achhi nahi lag rahi", "realistic karo", "image jaisa banao" or a new .glb, even when 3D is not mentioned. Not for menus and HUD panels, or story text (kanpur-rush-story).
---

# KANPUR RUSH: 3D art

**Style: stylised realism.** Real proportions and materials, slightly bold shapes and warm colour.
Not photoreal (too heavy for phones) and not plain box-and-cylinder shapes, which is why the game
looks cheap today: people, police, vehicles and props are almost all built from primitives in code.

Texture, bloom and reflection passes have already been done and did not fix this. When something
looks bad, check in this order: silhouette, proportion, camera distance, light, then material.

## Reference images

`docs/design/*.png` are the target look, not game files. Never put them in `public/`, use them as
textures or backgrounds, or crop sprites from them: they have fixed light and one viewpoint, and
break as soon as the camera moves.

They disagree with each other. Read `references/art-bible.md` for which one wins, the locked colours,
and the model order.

## Making a model

1. Take one asset. Write down its reference image and its on-screen size at gameplay camera.
2. Look for an existing file in `public/models/` first. For downloads, ask the user, and accept
   only CC0 or CC-BY with the source recorded in `THIRD_PARTY_LICENSES.md`.
3. Build custom models with a Python script in `tools/blender/` (`kit.py` has the shared shapes), run by the
   portable Blender in `D:/3d/tools/` with `--background`. No open window or connector is needed. Take the
   next item from `docs/KANPUR_RUSH_ASSET_LIST.md`. Do not fall back to primitives in game code.
4. Export GLB: metres, Y up, transforms applied, origin on the ground at the centre, no cameras or
   lights inside.
5. Load it with `assets.loadGLB`, keeping the current procedural version as the fallback, as
   `src/world/bike.js` does. Dispose replaced geometry and materials.
6. Keep collider sizes the same unless the change is intended. A new shape must not change difficulty.

### Limits per asset

| Asset | Triangles | Materials | Texture |
|---|---|---|---|
| Rider | 12k | 3 | 1K |
| Hero bike | 25k | 5 | 1K |
| Police jeep, auto, truck | 8k | 3 | 1K shared |
| Shop front module | 3k | 2 | 1K shared atlas |
| Tree | 2k | 2 | 512 |
| Small prop | 800 | 1 | shared atlas |

Instance anything that appears more than four times. Baseline on 2026-12-27: Level 1 on medium used
413 draw calls and 204k triangles. A change that raises draw calls needs a saving elsewhere.

### Bike contract

`bike.js` looks up these node names, so a new bike GLB must contain them:
`motorcycle_wheel_front`, `motorcycle_wheel_rear`, `motorcycle_steering`. The model faces +Z (the game
turns it to face -Z) with a 1.42 m wheelbase. Materials are replaced by name (`paint_mint`,
`metal_white`, `engine_cream`, `seat_walnut`, `frame_charcoal`, `lamp_butter`, `mirror_glass`, `tire`);
extend that mapping if the new model uses other names.

## Is it finished?

Compare before and after from the **gameplay camera**, not only a close-up, at high and low quality,
on desktop and 360x800. Show the user both images beside the reference. "Build passes" says nothing
about how it looks. Finish one asset and get approval before starting the next.
