# Third-Party Licenses & Attribution — KANPUR RUSH

All runtime libraries, fonts, development tools, and vendored 3D assets used in `kanpur-rush` are documented below.

## 1. Runtime npm Packages

| Package | Installed Version | License | Purpose |
|---|---|---|---|
| `three` | `0.188.0` | MIT | WebGL2 3D rendering engine (`MeshStandardMaterial`, `ACESFilmicToneMapping`, `GLTFLoader`) |
| `@dimforge/rapier3d-compat` | `0.21.0` | Apache-2.0 | Physics engine with embedded base64 WASM (`EventQueue`, collision groups) |
| `idb-keyval` | `6.3.0` | Apache-2.0 | Lightweight IndexedDB persistence wrapper (primary save store) |
| `@fontsource/noto-sans-devanagari` | `6.0.0` | SIL OFL 1.1 | Self-hosted Devanagari + Latin webfont (weights 400, 600, 700) |

## 2. Development & Test Packages

| Package | Installed Version | License | Purpose |
|---|---|---|---|
| `vite` | `8.4.6` | MIT | Bundler & dev server (`base: './'` for WebView packaging) |
| `vitest` | `5.1.2` | MIT | Unit test runner (Node environment) |

*(Planned for M6 Android / Google Play Games on PC packaging, not yet installed: `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/app`, `@capacitor/screen-orientation`, `@capacitor/status-bar` — all MIT, pinned to `8.x`.)*

## 3. Vendored CC0 3D Assets (Kenney)

- **Creator:** Kenney (`https://kenney.nl`)
- **Mirror Source:** `https://github.com/shorepine/kenney` (`main` branch)
- **License:** CC0 1.0 Universal (Public Domain Dedication)

| Kit | File Path (under `public/models/kenney/`) | Source URL | Texture Dependency |
|---|---|---|---|
| `city-roads` | `city-roads/construction-cone.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/city-roads/construction-cone.glb` | `Textures/colormap.png` |
| `city-roads` | `city-roads/construction-barrier.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/city-roads/construction-barrier.glb` | `Textures/colormap.png` |
| `city-roads` | `city-roads/light-curved.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/city-roads/light-curved.glb` | `Textures/colormap.png` |
| `city-roads` | `city-roads/Textures/colormap.png` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/city-roads/Textures/colormap.png` | — |
| `prototype` | `prototype/crate.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/prototype/crate.glb` | `Textures/colormap.png` |
| `prototype` | `prototype/coin.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/prototype/coin.glb` | `Textures/colormap.png` |
| `prototype` | `prototype/Textures/colormap.png` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/prototype/Textures/colormap.png` | — |
| `racing` | `racing/barrierRed.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/racing/barrierRed.glb` | Embedded PBR baseColor |
| `racing` | `racing/barrierWhite.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/racing/barrierWhite.glb` | Embedded PBR baseColor |
| `nature` | `nature/tree_default.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/nature/tree_default.glb` | Embedded PBR baseColor |
| `nature` | `nature/tree_detailed.glb` | `https://raw.githubusercontent.com/shorepine/kenney/main/3d/nature/tree_detailed.glb` | Embedded PBR baseColor |

## 4. Original Procedural Assets

All custom Kanpur Rush procedural 3D meshes, the hero delivery bike (`public/models/kanpur/hero_bike.glb`, built by `tools/blender/hero_bike.py`), `CanvasTexture` generators (cracked asphalt, Devanagari Hindi shop boards, Indian truck art panels, weathered building facades), mission definitions, and Web Audio synthesis are original work created for this project.

## 4. Vendored CC0 Photo-Scanned PBR Textures (Poly Haven)

- **Creator:** Poly Haven (`https://polyhaven.com`)
- **License:** CC0 1.0 Universal (Public Domain Dedication)

| Texture Set | Local Path (under `public/textures/polyhaven/`) | Maps Included | Purpose |
|---|---|---|---|
| `asphalt_02` | `asphalt_02/` | `diff_1k.jpg`, `nor_gl_1k.jpg`, `rough_1k.jpg` | Real cracked asphalt road surface |
| `plastered_wall_02` | `plastered_wall_02/` | `nor_gl_1k.jpg`, `rough_1k.jpg` | Real weathered plaster normal/roughness on building facades |
| `red_brick_pavers` | `red_brick_pavers/` | `diff_1k.jpg`, `nor_gl_1k.jpg`, `rough_1k.jpg` | Real brick pavers on Kanpur footpaths & tang gali shortcut lanes |

## 5. Vendored CC0 Sculpted Motorcycle Model (Grab3D)

- **Creator:** Grab3D (`https://grab3d.com/models/vehicles/motorcycle/`)
- **License:** CC0 1.0 Universal (Public Domain Dedication)

| File Path (under `public/models/grab3d/`) | Source URL | Size | Notes |
|---|---|---|---|
| `motorcycle.glb` | `https://grab3d.com/dl/motorcycle/motorcycle.glb` | `1.9 MB` | Sculpted café-racer chassis, steering, spoked front/rear wheels (materials upgraded to chrome/clearcoat PBR in `src/world/bike.js`) |

## Bablu rider (`public/models/kanpur/npc_bablu.glb`)

Face, body proportions and skeleton are adapted from Quaternius "Universal Base Characters" (CC0 1.0). Clothes,
helmet, shoes and riding pose are our own, built by `tools/blender/npc_bablu.py`.

## Street people (`npc_gupta`, `npc_man_kurta`, `npc_man_shirt`, `npc_woman_saree`, `npc_woman_salwar` in `public/models/kanpur/`)

- Body, head, hands, feet and base hair are adapted from **Quaternius Universal Base Characters** (CC0 1.0), the same pack as Bablu.
- Clothes, added hair, jewellery, props and textures are our own, built by `tools/blender/npc_people.py`.
