# KANPUR RUSH: Blender mein banane wali cheezein

**Date:** 2026-12-27. Source: 7 levels (`src/core/levels.js`), maujooda object types (`src/world/`), design
sheets aur story bible. Style aur rang: [art bible](../.claude/skills/kanpur-rush-3d-art/references/art-bible.md).

**Haal:** `[ ]` baaki, `[x]` photo approve, `[G]` game mein lag gaya.
**Kism:** N = naya model, V = kisi bane hue model ka variant. **L** = kis level mein chahiye.
Triangles upari had hai.

## Total: 52 (46 naye, 6 variant)

Hero bike [G] ban chuki hai aur is ginti mein nahi hai.

## 1. Log / NPC (12)

| | ID | Kaun | Kism | L | Triangles | Zaroori baat |
|---|---|---|---|---|---|---|
| [x] | `npc_bablu` | Bablu, hero rider | N | sab | 12,000 | Laal helmet, orange jacket, charcoal cargo, cream joote. Bike par baithne ka pose, sir aur haath alag hilne chahiye |
| [G] | `npc_traffic_cop` | Traffic police | N | 2-7 | 11,000 (door: 2,000) | Safed shirt, khaki pant, topi; haath se rokne ka pose |
| [G] | `npc_tiwari` | Inspector Tiwari | V: cop | 1-7 | 11,500 (door: 2,000) | Khaki, moochh, chashma; bike par baitha game mein hai, khada wala model bana hai par abhi kisi level mein nahi |
| [x] | `npc_gupta` | Gupta ji, chaiwale | N | 1, 4 | 10,500 (door: 2,000) | Kurta, gamcha, pet nikla hua |
| [ ] | `npc_shohda` | Shohda rider | N | 2-7 | 4,000 | Bina helmet, chashma, rangeen shirt |
| [ ] | `npc_jhatpat` | JhatPat ka rival rider | V: Bablu | 3, 6, 7 | 4,000 | Bablu jaisi jacket alag rang mein; laal helmet nahi |
| [ ] | `npc_rocky` | Rocky, villain | V: shirt aadmi | 6, 7 | 4,000 | Blazer, sone ki chain; sirf story card |
| [ ] | `npc_pinky` | Pinky, behen | N | sab | 4,000 | Salwar-kurti, phone; sirf call card, sadak par nahi |
| [x] | `npc_man_kurta` | Kurta-pajama aadmi | N | sab | 9,000 (door: 2,000) | 4 rang |
| [x] | `npc_man_shirt` | Shirt-pant aadmi | N | sab | 9,000 (door: 2,000) | 4 rang |
| [x] | `npc_woman_saree` | Saree wali aurat | N | sab | 10,500 (door: 2,000) | 4 rang |
| [x] | `npc_woman_salwar` | Salwar-dupatta ladki | N | sab | 12,000 (door: 2,000) | 4 rang |

Customer (ground staff, dulhan ke chacha, nurse) inhi charon logon se rang badalkar banenge.

## 2. Jaanwar (2)

| | ID | Kya | Kism | L | Triangles | Zaroori baat |
|---|---|---|---|---|---|---|
| [x] | `animal_gaay` | Gaay | N | sab | 7,500 (door: 2,000) | 4 rang; baithi, khadi, chalti |
| [x] | `animal_kutta` | Desi kutta | N | sab | 5,000 (door: 1,200) | 4 rang; daudta hua |

## 3. Gaadiyan (10)

| | ID | Kya | Kism | L | Triangles | Zaroori baat |
|---|---|---|---|---|---|---|
| [G] | `veh_police_jeep` | Police jeep | N | 1-7 | 13,300 | Sheet wali shape, apna grille, koi company badge nahi; siren alag node |
| [G] | `veh_police_bike` | Police bike | V: hero bike | 1-7 | 13,600 | Safed-neeli, siren |
| [x] | `veh_auto` | Auto | N | sab | 8,000 | Hara-peela |
| [x] | `veh_erickshaw` | E-rickshaw | N | sab | 6,000 | 3 rang |
| [ ] | `veh_truck` | Painted truck | N | 3-7 | 8,000 | "Horn Please" art |
| [ ] | `veh_bus` | City bus | N | 4-7 | 8,000 | Bina asli company naam |
| [ ] | `veh_shohda_bike` | Shohda ki bike | V: hero bike | 2-7 | 8,000 | Modified, LED patti |
| [ ] | `veh_jhatpat_bike` | JhatPat delivery bike | V: shohda bike | 3, 6, 7 | 8,000 | Rival rang aur box |
| [ ] | `bike_pulsing` | Pulsing 150, garage | N | garage | 25,000 | Sporty, hero bike wale node naam |
| [ ] | `bike_cruiser` | Ganga Cruiser, garage | N | garage | 25,000 | Bhaari cruiser, hero bike wale node naam |

## 4. Sadak ka saamaan (10)

| | ID | Kya | Kism | L | Triangles |
|---|---|---|---|---|---|
| [x] | `prop_chai_cart` | Chai thela, ketli aur glass ke saath | N | 1, 5, 7 | 3,000 |
| [x] | `prop_sabzi_thela` | Sabzi thela | N | sab | 3,000 |
| [x] | `prop_barricade` | Police barricade | N | sab | 800 |
| [x] | `prop_cone` | Cone | N | sab | 300 |
| [x] | `prop_lamp` | Street light | N | sab | 800 |
| [x] | `prop_bollard` | Khamba aur zanjeer | N | sab | 300 |
| [x] | `prop_crate` | Lakdi ki peti | N | sab | 300 |
| [x] | `prop_coin` | Rupee sikka | N | sab | 300 |
| [x] | `prop_tree` | Neem ka ped, chabutre ke saath, 2 aakaar | N | sab | 2,000 |
| [x] | `prop_power_pole` | Bijli ka khamba, transformer aur taar ke jod | N | sab | 1,000 |

## 5. Dukaan aur makaan (6)

| | ID | Kya | Kism | L | Triangles |
|---|---|---|---|---|---|
| [x] | `bld_shop_1f` | Ek manzil dukaan, sheet wali | N | sab | 3,000 |
| [x] | `bld_shop_2f` | Do manzil, balcony ke saath | N | sab | 3,000 |
| [x] | `bld_shop_3f` | Patli teen manzil | N | sab | 3,000 |
| [x] | `bld_house` | Band shutter aur ghar | N | sab | 3,000 |
| [x] | `kit_shop_fronts` | 12 dukaanon ke counter aur saamaan | N | sab | 850 har ek |
| [x] | `kit_gali` | Tang gali: eent ki deewar, mehrab, darwaze, kapde | N | sab | 3,000 |

12 dukaanein: chai, mithai, kapda, electronics, paan, hardware, bakery, dairy, kirana, dawai, stationery,
cycle repair. Rang 7: cream, mustard, rose, mint, terracotta, brick, sky.
Hindi board game ke code se hi lagenge, taaki naam badalna aasan rahe.

## 6. Map ke tukde (4)

Game ke map 8 tarah ke tukdon se bante hain: start depot, bazaar, tang gali, chauraha, checkpoint, truck jam,
pul aur drop gate. Sadak ki satah code mein rahegi, kyunki physics usi se judi hai. Baaki tukde upar ke
saamaan se banenge; sirf yeh chaar alag se chahiye:

| | ID | Kya | Kism | L | Triangles |
|---|---|---|---|---|---|
| [x] | `map_depot` | Bablu ke papa ki delivery dukaan (har ride ka start) | N | sab | 5,000 |
| [x] | `map_chauraha` | Chauraha: chhatri wala gola aur traffic signal | N | sab | 5,000 |
| [x] | `kit_road` | Sadak ke kinare: footpath, kerb, naali, toote kinare, manhole | N | sab | 1,500 har ek |
| [ ] | `map_bridge` | Ganga barrage pul ka tukda: railing, khambe, light | N | 7 | 5,000 |

Sadak ke **mod (bends)** Blender ka nahi, code ka kaam hai (master plan, milestone 3).

## 7. Har level ki pehchaan (8)

| | ID | Kya | L | Triangles |
|---|---|---|---|---|
| [x] | `lm_green_park` | Green Park stadium gate aur floodlight | 1 | 18,000 |
| [ ] | `lm_parade` | Parade chauraha | 2 | 6,000 |
| [ ] | `lm_gumti_arch` | Gumti gurudwara gali ka gate | 3 | 6,000 |
| [ ] | `lm_hospital` | LLR Hospital gate | 4 | 6,000 |
| [ ] | `lm_civil_lines` | Laal eent ki purani imaarat aur club ki deewar | 5 | 6,000 |
| [ ] | `lm_ghantaghar` | Ghantaghar | 6 | 6,000 |
| [ ] | `lm_central` | Kanpur Central station ka saamna | 6 | 6,000 |
| [ ] | `lm_ghat` | Ganga ghat ki seedhiyan aur chhatri | 5, 7 | 6,000 |

Sab naye. Banane se pehle asli jagah ki photo dekhni hai; andaze se nahi banana.

## Banane ka kram

| Batch | Kya | Kitne |
|---|---|---|
| 1 | Bablu | 1 |
| 2 | Sadak ka saamaan | 10 |
| 3 | Dukaan, gali, depot, chauraha aur sadak ka kit | 9 |
| 4 | Level 1 ke log, jaanwar aur gaadiyan: Gupta ji, 4 raahgir, gaay, kutta, auto, e-rickshaw, Green Park | 10 |
| 5 | Police: jeep, bike, traffic police, Tiwari | 4 |
| 6 | Baaki traffic aur rival: truck, bus, shohda aur bike, JhatPat rider aur bike | 6 |
| 7 | Level 2-7 ki pehchaan aur pul | 8 |
| 8 | Garage ki 2 bikes, Pinky, Rocky | 4 |

Batch 1 se 4 tak bante hi **Level 1 ka lagbhag sab saamaan** taiyar hai.

## Baad mein line up ho sake, iske pakke niyam

1. Naam upar wali ID; script `tools/blender/`, poora model `tools/blender/models/<id>.glb`. Game ki halki copy `python tools/pack_models.py` se `public/models/kanpur/` mein banti hai.
2. Naap metre mein, zameen `y = 0` par, origin beech mein, saamna +Z.
3. Lambai-chaudai game ke abhi wale object jitni, taaki takkar aur mushkil na badle.
4. Hilne wale hisse alag node: `wheel_*`, `steering`, `siren`, `head`, `arm_l`, `arm_r`.
5. Har cheez mein 1-2 material aur chhota texture. 4 se zyada baar aane wali cheez instance hogi.
6. Kisi asli company ka naam, logo ya grille nahi.
7. Har batch ki ek photo; user ki haan ke baad `[x]`.
