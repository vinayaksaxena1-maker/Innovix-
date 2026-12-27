/**
 * Unified Pointer Events + Keyboard + Touch Button input manager for KANPUR RUSH.
 * Safe in Node tests when DOM objects are omitted or mocked.
 */

export const DEADZONE_PX = 14;
const MAX_DRAG_PX = 90;

const KEY_MAP = Object.freeze({
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  ArrowDown: 'brake',
  KeyS: 'brake',
  Space: 'brake',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  KeyH: 'horn',
  KeyE: 'horn',
  Escape: 'pause',
  KeyP: 'pause',
  Enter: 'confirm',
});

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Space',
]);

function detectInitialTouchMode(win) {
  if (!win) return false;
  try {
    if (typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors
  }
  const nav = win.navigator ?? globalThis.navigator;
  if (nav && typeof nav.maxTouchPoints === 'number' && nav.maxTouchPoints > 0) {
    return true;
  }
  return false;
}

function normalizeTouchAction(action) {
  switch (action) {
    case 'left':
    case 'steerLeft':
    case 'steer_left':
      return 'left';
    case 'right':
    case 'steerRight':
    case 'steer_right':
      return 'right';
    case 'throttle':
    case 'gas':
    case 'accelerate':
      return 'throttle';
    case 'brake':
    case 'reverse':
      return 'brake';
    case 'boost':
    case 'nitro':
      return 'boost';
    case 'horn':
      return 'horn';
    case 'pause':
      return 'pause';
    case 'confirm':
      return 'confirm';
    default:
      return null;
  }
}

export function createInputManager({
  canvas = null,
  touchControlsRoot = null,
  targetWindow = typeof globalThis.window !== 'undefined' ? globalThis.window : null,
} = {}) {
  let explicitMode = 'auto'; // 'auto' | 'touch' | 'pc'
  let autoTouchDetected = detectInitialTouchMode(targetWindow);

  const keyState = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    boost: false,
    horn: false,
    pause: false,
    confirm: false,
  };

  const touchState = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    boost: false,
    horn: false,
    pause: false,
    confirm: false,
  };

  let hornQueued = false;
  let pauseQueued = false;
  let confirmQueued = false;

  let activePointerId = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerDragging = false;
  let pointerSteer = 0;

  function resetPointerState() {
    activePointerId = null;
    pointerStartX = 0;
    pointerStartY = 0;
    pointerDragging = false;
    pointerSteer = 0;
  }

  function reset() {
    for (const k of Object.keys(keyState)) keyState[k] = false;
    for (const k of Object.keys(touchState)) touchState[k] = false;
    hornQueued = false;
    pauseQueued = false;
    confirmQueued = false;
    resetPointerState();
  }

  function onKeyDown(e) {
    const code = e?.code;
    const action = code ? KEY_MAP[code] : null;
    if (!action) return;

    if (PREVENT_DEFAULT_CODES.has(code) && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }

    if (explicitMode === 'auto') {
      autoTouchDetected = false;
    }

    const wasDown = keyState[action];
    keyState[action] = true;

    if (!wasDown && !e.repeat) {
      if (action === 'horn') hornQueued = true;
      if (action === 'pause') pauseQueued = true;
      if (action === 'confirm') confirmQueued = true;
    }
  }

  function onKeyUp(e) {
    const code = e?.code;
    const action = code ? KEY_MAP[code] : null;
    if (!action) return;
    keyState[action] = false;
  }

  function onPointerDown(e) {
    if (!e || activePointerId !== null) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;

    if (explicitMode === 'auto' && e.pointerType === 'touch') {
      autoTouchDetected = true;
    }

    activePointerId = e.pointerId ?? 1;
    pointerStartX = e.clientX ?? 0;
    pointerStartY = e.clientY ?? 0;
    pointerDragging = false;
    pointerSteer = 0;

    if (canvas && typeof canvas.setPointerCapture === 'function' && e.pointerId !== undefined) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events without active pointer
      }
    }
  }

  function onPointerMove(e) {
    if (!e || activePointerId === null) return;
    if (e.pointerId !== undefined && e.pointerId !== activePointerId) return;

    const dx = (e.clientX ?? 0) - pointerStartX;
    const dy = (e.clientY ?? 0) - pointerStartY;
    const dist = Math.hypot(dx, dy);

    if (!pointerDragging && dist < DEADZONE_PX) {
      pointerSteer = 0;
      return;
    }

    pointerDragging = true;
    const absDx = Math.abs(dx);
    if (absDx < DEADZONE_PX * 0.5) {
      pointerSteer = 0;
      return;
    }
    const effective = Math.sign(dx) * Math.max(0, absDx - DEADZONE_PX * 0.5);
    pointerSteer = Math.max(-1, Math.min(1, effective / MAX_DRAG_PX));
  }

  function onPointerEnd(e) {
    if (activePointerId === null) return;
    if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;

    if (
      canvas &&
      typeof canvas.releasePointerCapture === 'function' &&
      e &&
      e.pointerId !== undefined
    ) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
    }

    resetPointerState();
  }

  function onBlur() {
    reset();
  }

  function setTouchAction(action, active) {
    const key = normalizeTouchAction(action);
    if (!key) return;
    const isActive = Boolean(active);
    const prev = touchState[key];
    touchState[key] = isActive;

    if (isActive && !prev) {
      if (key === 'horn') hornQueued = true;
      if (key === 'pause') pauseQueued = true;
      if (key === 'confirm') confirmQueued = true;
    }
  }

  function setInputMode(mode) {
    if (mode === 'touch' || mode === 'pc' || mode === 'auto') {
      explicitMode = mode;
    }
  }

  function isTouchMode() {
    if (explicitMode === 'touch') return true;
    if (explicitMode === 'pc') return false;
    return autoTouchDetected;
  }

  function getState() {
    const left = keyState.left || touchState.left;
    const right = keyState.right || touchState.right;
    let steer = (right ? 1 : 0) - (left ? 1 : 0);
    if (steer === 0 && pointerDragging) {
      steer = pointerSteer;
    }

    return {
      steer: Math.max(-1, Math.min(1, steer)),
      throttle: keyState.throttle || touchState.throttle ? 1 : 0,
      brake: keyState.brake || touchState.brake ? 1 : 0,
      boost: keyState.boost || touchState.boost,
      horn: keyState.horn || touchState.horn,
      pause: keyState.pause || touchState.pause,
      pointerDragging,
    };
  }

  function consumeHorn() {
    if (!hornQueued) return false;
    hornQueued = false;
    return true;
  }

  function consumePause() {
    if (!pauseQueued) return false;
    pauseQueued = false;
    return true;
  }

  function consumeConfirm() {
    if (!confirmQueued) return false;
    confirmQueued = false;
    return true;
  }

  // Optional declarative binding on touchControlsRoot buttons via data-action
  const touchRootListeners = [];
  function bindTouchControlsRoot(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const buttons = root.querySelectorAll('[data-action]');
    for (const btn of buttons) {
      const action = btn.getAttribute('data-action');
      if (!normalizeTouchAction(action)) continue;
      const down = (ev) => {
        if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
        if (explicitMode === 'auto') autoTouchDetected = true;
        setTouchAction(action, true);
      };
      const up = () => setTouchAction(action, false);
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
      touchRootListeners.push({ btn, down, up });
    }
  }

  if (targetWindow && typeof targetWindow.addEventListener === 'function') {
    targetWindow.addEventListener('keydown', onKeyDown, { passive: false });
    targetWindow.addEventListener('keyup', onKeyUp);
    targetWindow.addEventListener('blur', onBlur);
  }

  if (canvas && typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('lostpointercapture', onPointerEnd);
  }

  if (touchControlsRoot) {
    bindTouchControlsRoot(touchControlsRoot);
  }

  function destroy() {
    reset();
    if (targetWindow && typeof targetWindow.removeEventListener === 'function') {
      targetWindow.removeEventListener('keydown', onKeyDown);
      targetWindow.removeEventListener('keyup', onKeyUp);
      targetWindow.removeEventListener('blur', onBlur);
    }
    if (canvas && typeof canvas.removeEventListener === 'function') {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('lostpointercapture', onPointerEnd);
    }
    for (const { btn, down, up } of touchRootListeners) {
      btn.removeEventListener('pointerdown', down);
      btn.removeEventListener('pointerup', up);
      btn.removeEventListener('pointercancel', up);
      btn.removeEventListener('pointerleave', up);
    }
    touchRootListeners.length = 0;
  }

  return {
    getState,
    consumeHorn,
    consumePause,
    consumeConfirm,
    setTouchAction,
    setInputMode,
    isTouchMode,
    reset,
    destroy,
  };
}
