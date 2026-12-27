import { describe, it, expect, vi } from 'vitest';
import { DEADZONE_PX, createInputManager } from '../../src/core/input.js';

function createMockTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
    },
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
  };
}

describe('input.js', () => {
  it('tracks keyboard steering, throttle, brake, boost, and edge triggers', () => {
    const win = createMockTarget();
    const canvas = createMockTarget();
    const input = createInputManager({ canvas, targetWindow: win });

    win.dispatch('keydown', { code: 'KeyW', preventDefault: vi.fn() });
    win.dispatch('keydown', { code: 'ArrowLeft', preventDefault: vi.fn() });
    win.dispatch('keydown', { code: 'ShiftLeft' });
    win.dispatch('keydown', { code: 'Space', preventDefault: vi.fn() });

    let st = input.getState();
    expect(st.throttle).toBe(1);
    expect(st.steer).toBe(-1);
    expect(st.boost).toBe(true);
    expect(st.brake).toBe(1);

    // Edge triggers fire once per press and ignore repeat
    win.dispatch('keydown', { code: 'KeyH', repeat: false });
    win.dispatch('keydown', { code: 'KeyH', repeat: true });
    win.dispatch('keydown', { code: 'Escape', repeat: false });
    win.dispatch('keydown', { code: 'Enter', repeat: false });

    expect(input.consumeHorn()).toBe(true);
    expect(input.consumeHorn()).toBe(false);
    expect(input.consumePause()).toBe(true);
    expect(input.consumePause()).toBe(false);
    expect(input.consumeConfirm()).toBe(true);
    expect(input.consumeConfirm()).toBe(false);

    win.dispatch('keyup', { code: 'ArrowLeft' });
    win.dispatch('keydown', { code: 'KeyD' });
    st = input.getState();
    expect(st.steer).toBe(1);

    input.destroy();
  });

  it('ignores pointer drags within DEADZONE_PX and steers beyond it', () => {
    const win = createMockTarget();
    const canvas = createMockTarget();
    const input = createInputManager({ canvas, targetWindow: win });

    canvas.dispatch('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: 200, clientY: 200 });
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(7);
    expect(input.isTouchMode()).toBe(true);

    // Inside deadzone (< 14px)
    canvas.dispatch('pointermove', { pointerId: 7, clientX: 200 + DEADZONE_PX - 4, clientY: 200 });
    expect(input.getState().pointerDragging).toBe(false);
    expect(input.getState().steer).toBe(0);

    // Beyond deadzone
    canvas.dispatch('pointermove', { pointerId: 7, clientX: 200 + 60, clientY: 200 });
    expect(input.getState().pointerDragging).toBe(true);
    expect(input.getState().steer).toBeGreaterThan(0.4);

    // Cleanup on lostpointercapture
    canvas.dispatch('lostpointercapture', { pointerId: 7 });
    expect(input.getState().pointerDragging).toBe(false);
    expect(input.getState().steer).toBe(0);

    input.destroy();
  });

  it('supports touch buttons, mode override, and clears stuck keys on blur/reset', () => {
    const win = createMockTarget();
    const canvas = createMockTarget();
    const input = createInputManager({ canvas, targetWindow: win });

    input.setInputMode('pc');
    expect(input.isTouchMode()).toBe(false);
    input.setInputMode('touch');
    expect(input.isTouchMode()).toBe(true);

    input.setTouchAction('throttle', true);
    input.setTouchAction('left', true);
    input.setTouchAction('horn', true);
    expect(input.getState().throttle).toBe(1);
    expect(input.getState().steer).toBe(-1);
    expect(input.consumeHorn()).toBe(true);

    // Blur should reset stuck states
    win.dispatch('keydown', { code: 'KeyW' });
    win.dispatch('blur');
    const st = input.getState();
    expect(st.throttle).toBe(0);
    expect(st.steer).toBe(0);
    expect(st.boost).toBe(false);
    expect(st.horn).toBe(false);

    input.destroy();
  });
});
