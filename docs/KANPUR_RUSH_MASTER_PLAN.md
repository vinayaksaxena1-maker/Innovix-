# KANPUR RUSH: master plan

**Date:** 2026-12-27. This is the plan to follow. It replaces the order and status in
[the redesign plan](KANPUR_RUSH_REDESIGN_PLAN.md) and [the realism roadmap](REALISM_ROADMAP.md);
both stay as history.

## Where the game stands

It is already a 3D game (Three.js, Rapier physics, 7 levels, 3 bikes, 53 passing unit tests). It looks
and plays weak because the work went into texture and light polish, while the models, roads, challenge
and story stayed basic.

### Found and fixed

| Problem | Cause | Proof |
|---|---|---|
| Police could not arrest during a normal chase | Pursuit bike trailed 6.77 m away; arrest radius is 6.5 m | Before: 88 s chase, 0 arrest. After: challan at 16.6 s on Level 5 |
| Blocked bike still showed 99 km/h | Speed was not corrected after a collision | Shows 7 km/h when blocked |
| Ride Now sat under the mission strip at 1024x768 | Fixed gap was smaller than the strip | 14.7 px clear gap |
| Browser icon 404 | No icon defined | Console clean |

### Still wrong

1. **Every road is a straight line.** The generator has no bends in any level.
2. **Too easy.** Holding the throttle without steering won Levels 1, 2 and 4 in test runs. Level 1 took
   21.7 of 75 seconds and gave three stars. Traffic varies, so it does not win every time.
3. **Basic models.** Rider, people, police, vehicles and shops are built from boxes and cylinders.
4. **Game does not match its own images.** Rider colours, bike and police vehicle all differ.
5. **Camera is far** (6.8 to 7.6 m), so the hero is tiny.
6. **No story,** and all levels use the same rules.
7. **Phone, 360 px:** the bike is cut off at the right edge of the home screen, and the chasing police bike
   is behind the touch buttons.
8. **Result cards:** toasts cover the title, and Total Earned leaves out coins and near-miss money.
9. **Speed on a real phone has never been measured.**
10. `main.js` has about 4,100 lines, with 2,760 in one function. Split a part only when a milestone
    touches it.

### What went wrong in the old plans

- Both plans marked work complete when the build passed and screenshots existed, not when it looked good.
- The redesign plan put gameplay, missions and new models out of scope. Those are the real problems.
- The roadmap polished reflections, puddles and bloom before the models were worth lighting.
- The roadmap's saved performance numbers are unusable: 1 FPS software rendering, and high quality
  always reported 1 draw call. Phase 9, which would have caught this, never started.
- The menu was checked at 1440, 915 and 390 px but not at 1024.

## Decision on the images

**Yes, design the game from them, but as a target, not as game files.** The rider, bike and world sheets
become real 3D models. They are not used as textures or backgrounds. The home image guides composition
and can be a store banner. Where images disagree, the bike sheet and rider sheet win. Details are in
[the art bible](../.claude/skills/kanpur-rush-3d-art/references/art-bible.md).

## Story and format

**"Aakhri Delivery":** Bablu has seven deliveries to save his father's shop from the rival app JhatPat,
while fake challans pile up in his name. Each level is a chapter with its own person, parcel and
mechanic. The full version is in [the story bible](../.claude/skills/kanpur-rush-story/references/story-bible.md).

Chapter card → ride → one phone call → twist or chase → drop → result with a story beat → next chapter.

| # | Chapter | New thing to do |
|---|---|---|
| 1 | Mall Road chai | Learn to ride, no police |
| 2 | Naveen Market sweets | Near-miss combo |
| 3 | Gumti milk | Spill meter |
| 4 | Hospital medicine | Cold timer |
| 5 | Civil Lines blockade | Slow down at checkpoints |
| 6 | Ghanta Ghar parcel | Rival riders |
| 7 | Bithoor finale | Two-part chase, police become allies |

## Milestones

Every model to build is in [the asset list](KANPUR_RUSH_ASSET_LIST.md).

Finish Chapter 1 to final quality before touching the other six. One milestone at a time; the next
starts after the user has played it and approved.

- [ ] **1. Camera and road feel.** Closer, lower camera; stronger speed feel; hero visible on phones.
- [ ] **2. Hero rider and bike.** GLB models from the two sheets. Needs Blender open, or an approved
      free model.
- [ ] **3. Bends in the road.** Prototype on Level 1. Start with a visual bend while physics stays straight;
      if steering feels fake, move to real curves in the generator.
- [ ] **4. Chapter 1 story and challenge.** Card, call and drop beat, plus traffic that makes holding the
      throttle fail.
- [ ] **5. Police.** Jeep model and a pursuit that overtakes and blocks instead of following at a fixed gap.
- [ ] **6. Street kit.** Four shop fronts, tree, chai cart, barricade, lamp and Green Park gate.
- [ ] **7. Ride HUD, pause, challan and result cards.** Includes items 7 and 8 above.
- [ ] **8. Phone check.** Measure on a real phone. Target 30 FPS on low, 60 on a good phone.
- [ ] **9. Chapters 2 to 7.** One at a time, each with its mechanic and landmark.

**Later, only if the seven chapters are fun:** daily delivery, ghost of your best run, monsoon weather,
WhatsApp share card, and more jackets and horns. **Not planned:** open world and online multiplayer;
both would mean building a different game.

## Done means

A probe run with numbers, screenshots at four sizes, a clean console, and the user's approval after
playing. The steps are in [the QA skill](../.claude/skills/kanpur-rush-qa/SKILL.md).
