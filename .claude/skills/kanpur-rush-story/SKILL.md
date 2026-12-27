---
name: kanpur-rush-story
description: Story bible and mission-design rules for KANPUR RUSH. Use whenever work touches the game's story, kahani, characters, dialogue, phone calls, chapter cards, mission briefs, endings, level order, a new mission or a mission's special mechanic, even if the user only says "level 3 ko interesting banao" or "game boring lag raha hai". Not for 3D models or visual style (kanpur-rush-3d-art) or for testing (kanpur-rush-qa).
---

# KANPUR RUSH: story and missions

The seven levels used to be the same ride with a different name. The story exists to fix that: each
chapter gives the player a reason to hurry and one new thing to do.

Read `references/story-bible.md` before writing dialogue or changing a mission. It holds the cast,
the seven chapters and each chapter's mechanic.

## What makes a chapter

1. **A person who needs the parcel.** Name who is waiting and what goes wrong if it is late.
2. **One new mechanic, tied to the parcel.** Milk spills, medicine warms up. If the mechanic would
   work unchanged in another chapter, it is not specific enough.
3. **A place the player remembers.** One landmark visible during the ride, not only on a sign.
4. **A turn.** Something said or seen at the drop that makes the next chapter necessary.

## Format on screen

| Beat | When | Limit |
|---|---|---|
| Chapter card | After Ride Now, before the countdown | 3 short lines, skippable with one tap |
| Phone call | Mid-ride, on a straight with no hazard within 40 m | 2 lines, 4 seconds, never covers the road |
| Drop beat | On the result card | 1 or 2 lines |

Players ride for 30 to 90 seconds, so longer text than this gets skipped. On a retry, skip the card
and calls: hearing the same joke while failing is annoying.

## Writing the lines

- Spoken Kanpuriya Hindi, in Devanagari on screen, with an English line below it in the style the
  HUD already uses. Short enough to fit 360 px width without clipping.
- Funny through character, not insult. No jokes about caste, religion, gender or region, and no
  real politicians, brands or officers.
- Police are strict and human, not villains or bribe-takers. The villain is Rocky.
- Keep real place names as they are used in `src/core/levels.js`.

## Where it goes in the code

- Put text in a new pure-data module, `src/core/story.js`, keyed by level id. Keep it free of DOM
  and Three.js imports like `levels.js`, so Vitest can check it.
- `src/ui/hud.js` draws it; `src/systems/gameplay.js` owns mechanic rules and emits events. Do not
  put rules in `main.js`: rules there cannot be unit tested, which is how police stayed unable to
  arrest anyone.
- Level ids, slugs, `routeSeed` and save fields are used by existing saves. Keep them.
- A mechanic needs a unit test for its success and failure, then a probe run (kanpur-rush-qa).

Build one chapter, let the user play it, and continue only after they approve.
