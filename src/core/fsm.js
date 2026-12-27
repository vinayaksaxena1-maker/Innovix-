/**
 * Validated Finite State Machine for KANPUR RUSH.
 * Pure JS, zero DOM or Three.js dependencies.
 */

export const STATES = Object.freeze({
  MENU: 'MENU',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  CHALLAN_CAUGHT: 'CHALLAN_CAUGHT',
  DELIVERY_DONE: 'DELIVERY_DONE',
  SHIFT_OVER: 'SHIFT_OVER',
  GARAGE: 'GARAGE',
});

const VALID_STATE_SET = new Set(Object.values(STATES));

export const ALLOWED_TRANSITIONS = Object.freeze({
  [STATES.MENU]: Object.freeze([STATES.COUNTDOWN, STATES.GARAGE]),
  [STATES.GARAGE]: Object.freeze([STATES.MENU, STATES.COUNTDOWN]),
  [STATES.COUNTDOWN]: Object.freeze([STATES.PLAYING, STATES.PAUSED, STATES.MENU]),
  [STATES.PLAYING]: Object.freeze([
    STATES.PAUSED,
    STATES.CHALLAN_CAUGHT,
    STATES.DELIVERY_DONE,
    STATES.SHIFT_OVER,
    STATES.COUNTDOWN,
    STATES.MENU,
  ]),
  [STATES.PAUSED]: Object.freeze([STATES.PLAYING, STATES.COUNTDOWN, STATES.MENU, STATES.GARAGE]),
  [STATES.CHALLAN_CAUGHT]: Object.freeze([
    STATES.PLAYING,
    STATES.SHIFT_OVER,
    STATES.COUNTDOWN,
    STATES.MENU,
  ]),
  [STATES.DELIVERY_DONE]: Object.freeze([STATES.MENU, STATES.COUNTDOWN, STATES.GARAGE]),
  [STATES.SHIFT_OVER]: Object.freeze([STATES.MENU, STATES.COUNTDOWN, STATES.GARAGE]),
});

export function createGameFSM(initialState = STATES.MENU) {
  if (!VALID_STATE_SET.has(initialState)) {
    throw new Error(`Invalid initial FSM state: ${String(initialState)}`);
  }

  let current = initialState;
  const enterListeners = new Map();
  const leaveListeners = new Map();
  const changeListeners = new Set();

  function addStateListener(map, state, cb) {
    if (!VALID_STATE_SET.has(state)) {
      throw new Error(`Invalid FSM state listener target: ${String(state)}`);
    }
    if (!map.has(state)) {
      map.set(state, new Set());
    }
    const set = map.get(state);
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }

  function getState() {
    return current;
  }

  function canTransition(to) {
    if (!VALID_STATE_SET.has(to)) return false;
    const allowed = ALLOWED_TRANSITIONS[current];
    return Array.isArray(allowed) && allowed.includes(to);
  }

  function emitTransition(from, to, payload) {
    const leaveSet = leaveListeners.get(from);
    if (leaveSet) {
      for (const cb of [...leaveSet]) {
        cb(to, payload, from);
      }
    }

    current = to;

    const enterSet = enterListeners.get(to);
    if (enterSet) {
      for (const cb of [...enterSet]) {
        cb(from, payload, to);
      }
    }

    for (const cb of [...changeListeners]) {
      cb(to, from, payload);
    }
  }

  function transition(to, payload = undefined) {
    if (!canTransition(to)) {
      console.warn(`[FSM] Illegal transition rejected: ${current} -> ${String(to)}`);
      return false;
    }
    emitTransition(current, to, payload);
    return true;
  }

  function onEnter(state, cb) {
    return addStateListener(enterListeners, state, cb);
  }

  function onLeave(state, cb) {
    return addStateListener(leaveListeners, state, cb);
  }

  function onChange(cb) {
    changeListeners.add(cb);
    return () => {
      changeListeners.delete(cb);
    };
  }

  function reset(nextState = initialState) {
    if (!VALID_STATE_SET.has(nextState)) {
      throw new Error(`Invalid FSM reset state: ${String(nextState)}`);
    }
    if (current === nextState) {
      return true;
    }
    emitTransition(current, nextState, { reset: true });
    return true;
  }

  return {
    getState,
    canTransition,
    transition,
    onEnter,
    onLeave,
    onChange,
    reset,
  };
}
