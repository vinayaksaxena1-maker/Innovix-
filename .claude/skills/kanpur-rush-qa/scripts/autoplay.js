/**
 * Fast-forward autoplay probe for KANPUR RUSH. Dev server + browser only; never import from src/.
 *
 *   const { runProbe } = await import('/.claude/skills/kanpur-rush-qa/scripts/autoplay.js');
 *   JSON.stringify(await runProbe({ mode: 'hold' }));
 *
 * mode 'hold'  : hold the throttle, never steer. A level this wins has no real challenge.
 * mode 'weave' : hold the throttle and steer left/right after being stuck for a second.
 *
 * It feeds the game's own requestAnimationFrame loop with 50 ms fake frames, so real physics and
 * rules run faster than real time. FPS readings taken during a probe are meaningless.
 * Reload the page before every run.
 */
const DONE = new Set(['DELIVERY_DONE', 'SHIFT_OVER', 'CHALLAN_CAUGHT']);
const SAVE_KEY = 'kanpur_rush_save_v1';

export async function runProbe({ mode = 'hold', maxWallMs = 24000 } = {}) {
  const api = window.__KANPUR_RUSH__;
  if (!api?.ready) throw new Error('Game not ready');
  const button = [...document.querySelectorAll('button')].find((b) => /RIDE NOW/i.test(b.textContent));
  if (!button) throw new Error('RIDE NOW not found: load the menu, without ?shot=');

  const nativeRaf = window.requestAnimationFrame;
  let queue = [];
  window.requestAnimationFrame = (cb) => queue.push(cb);
  await new Promise((r) => setTimeout(r, 1200)); // let the pending native frame land in our queue

  const down = new Set();
  const key = (code, on) => {
    if (on) down.add(code);
    else down.delete(code);
    window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code.slice(-1).toLowerCase(), bubbles: true }));
  };

  const cashStart = api.getState().cash;
  button.click();
  const started = performance.now();
  let now = started + 20;
  let frames = 0;
  let playFrames = 0;
  let chaseFrames = 0;
  let maxArrest = 0;
  let maxSpeed = 0;
  let refZ = 0;
  let refFrame = 0;
  let steerUntil = 0;
  let side = 'KeyD';
  const stuckAt = [];
  let s = api.getState();

  while (performance.now() - started < maxWallMs && !DONE.has(s.fsmState)) {
    const batch = queue;
    queue = [];
    now += 50;
    for (const cb of batch) cb(now);
    frames += 1;
    s = api.getState();
    if (s.fsmState === 'PLAYING') {
      playFrames += 1;
      key('KeyW', true);
      if (s.policeChase) chaseFrames += 1;
      maxArrest = Math.max(maxArrest, s.arrestProgress);
      maxSpeed = Math.max(maxSpeed, s.bike.speed);
      if (playFrames - refFrame >= 20) {
        if (playFrames > 40 && Math.abs(s.bike.z - refZ) < 1) {
          stuckAt.push({ x: +s.bike.x.toFixed(1), z: +s.bike.z.toFixed(1), animals: s.nearbyAnimals.filter((a) => Math.abs(a.z - s.bike.z) < 4).map((a) => a.type) });
          if (mode === 'weave') {
            side = side === 'KeyD' ? 'KeyA' : 'KeyD';
            steerUntil = playFrames + 24;
            key(side, true);
          }
        }
        refZ = s.bike.z;
        refFrame = playFrames;
      }
      if (steerUntil && playFrames >= steerUntil) {
        key(side, false);
        steerUntil = 0;
      }
    }
    if (frames % 40 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  const result = {
    level: s.levelId,
    mode,
    end: DONE.has(s.fsmState) ? s.fsmState : `TIMEOUT(${s.fsmState})`,
    elapsedSec: +s.elapsedSec.toFixed(1),
    timerLeftSec: +s.timerSec.toFixed(1),
    distanceM: Math.round(-s.bike.z),
    maxSpeed: +maxSpeed.toFixed(1),
    chaseSec: +(chaseFrames * 0.05).toFixed(1),
    maxArrest: +maxArrest.toFixed(2),
    challans: s.challansThisRun,
    cashGained: s.cash - cashStart,
    speedShownAtEnd: +s.bike.speed.toFixed(1),
    bestStreak: s.bestStreak,
    stuckSec: stuckAt.length,
    firstStuck: stuckAt[0] ?? null,
    errors: s.activeErrors,
  };
  for (const code of [...down]) key(code, false);
  window.requestAnimationFrame = nativeRaf;
  for (const cb of queue) nativeRaf.call(window, cb);
  return result;
}

const kv = (method, ...args) =>
  new Promise((resolve, reject) => {
    const open = indexedDB.open('keyval-store');
    open.onupgradeneeded = () => open.result.createObjectStore('keyval');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('keyval', 'readwrite');
      const req = tx.objectStore('keyval')[method](...args);
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = () => reject(tx.error);
    };
  });

/** Snapshot the save before probing; pass the result to restoreSave afterwards. */
export async function snapshotSave() {
  return { idb: await kv('get', SAVE_KEY), ls: localStorage.getItem(SAVE_KEY) };
}

/** Unlock every level. Reload before probing: the running page would write its old save back. */
export async function unlockAll() {
  const { idb, ls } = await snapshotSave();
  const base = idb ?? (ls ? JSON.parse(ls) : null);
  if (!base) throw new Error('No save yet: finish or start one ride first');
  await kv('put', { ...base, unlockedLevel: 7 }, SAVE_KEY);
}

export async function restoreSave(snapshot) {
  if (snapshot.idb === undefined) await kv('delete', SAVE_KEY);
  else await kv('put', snapshot.idb, SAVE_KEY);
  if (snapshot.ls === null) localStorage.removeItem(SAVE_KEY);
  else localStorage.setItem(SAVE_KEY, snapshot.ls);
}
