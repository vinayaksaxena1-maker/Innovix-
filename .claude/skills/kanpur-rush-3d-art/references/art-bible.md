# Art bible

## Which image decides what

| Image in `docs/design/` | Use it for | Ignore in it |
|---|---|---|
| `kanpur-rush-rider-character-sheet.png` | Rider: face, red helmet, orange jacket, charcoal cargo trousers, cream shoes | The backpack: the bike already carries the box |
| `kanpur-rush-delivery-bike-sheet.png` | Hero bike: orange tank with cream and teal stripes, rear rack and box | - |
| `kanpur-rush-world-assets-sheet.png` | Police jeep, chai cart, barricade, cone, lamp, shop, tree, chhatri | The jeep's badge and grille, which resemble a real maker's |
| `kanpur-rush-home-concept.png` | Home composition, low camera, warm evening light, dust, sense of speed | Its bike: a black sport bike that contradicts the bike sheet |

The home concept can also be cropped for a store banner or share card. Label it as artwork there,
because it does not show gameplay.

## Locked colours

| Name | Hex | Use |
|---|---|---|
| Rush orange | `#F97316` | Jacket, tank, box, main button |
| Charcoal | `#1E1F24` | Bike frame, trousers, panels |
| Cream | `#FFF1D6` | Stripes, walls, text |
| Teal | `#0F9D8A` | Stripes, shop shutters, second button |
| Helmet red | `#C81E1E` | Helmet only, so the player is easy to find |

Shops may use other faded colours. Keep saturated orange and helmet red for the player.

## Current mismatches (seen in game, 2026-12-27)

- Rider: black helmet with a red crest, yellow and teal vest, sphere-and-cylinder body.
- Bike: dark retro body, chrome wheels; not the orange commuter from the sheet.
- Police: a bike only. The concept's jeep does not exist.
- Shops: flat fronts repeating the same two-storey rhythm on every route.
- Trees: large leaf cards that look like cut paper up close.
- Camera: 6.8 to 7.6 m behind the bike, so the hero is a small shape in the middle of the road.

## Model order

Ordered by how much of the screen each one fixes:
1. Rider, 2. hero bike with box, 3. police jeep, 4. shop front kit (4 modules), 5. tree,
6. chai cart, barricade, lamp, 7. one landmark per chapter.

## Landmark per chapter

1 Green Park gate and floodlights, 2 Parade crossing, 3 Gumti gurudwara lane arch,
4 Moti Jheel and hospital gate, 5 red-brick church-style facade and club wall, 6 Ghantaghar
(exists as boxes in `src/world/landmarks.js`), 7 Ganga Barrage and ghat steps.
Check a photo of the real place before modelling. Do not guess architecture.
