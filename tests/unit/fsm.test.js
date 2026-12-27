import { describe, it, expect, vi } from 'vitest';
import { STATES, createGameFSM } from '../../src/core/fsm.js';

describe('fsm.js', () => {
  it('starts in MENU by default and validates initial state', () => {
    const fsm = createGameFSM();
    expect(fsm.getState()).toBe(STATES.MENU);
    expect(() => createGameFSM('INVALID')).toThrow();
  });

  it('executes allowed transitions and rejects illegal ones without changing state', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fsm = createGameFSM(STATES.MENU);

    expect(fsm.canTransition(STATES.DELIVERY_DONE)).toBe(false);
    expect(fsm.transition(STATES.DELIVERY_DONE)).toBe(false);
    expect(fsm.getState()).toBe(STATES.MENU);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    expect(fsm.transition(STATES.COUNTDOWN, { levelId: 1 })).toBe(true);
    expect(fsm.transition(STATES.PLAYING)).toBe(true);
    expect(fsm.transition(STATES.PAUSED)).toBe(true);
    expect(fsm.transition(STATES.PLAYING)).toBe(true);
    expect(fsm.transition(STATES.CHALLAN_CAUGHT, { fine: 500 })).toBe(true);
    expect(fsm.transition(STATES.PLAYING)).toBe(true);
    expect(fsm.transition(STATES.DELIVERY_DONE, { stars: 3 })).toBe(true);
    expect(fsm.transition(STATES.GARAGE)).toBe(true);
    expect(fsm.transition(STATES.MENU)).toBe(true);

    warnSpy.mockRestore();
  });

  it('fires onLeave, onEnter, and onChange callbacks in exact order', () => {
    const fsm = createGameFSM(STATES.MENU);
    const events = [];

    const offLeave = fsm.onLeave(STATES.MENU, (to, payload, from) => {
      events.push(`leave:${from}->${to}:${payload?.tag}`);
    });
    const offEnter = fsm.onEnter(STATES.COUNTDOWN, (from, payload, to) => {
      events.push(`enter:${from}->${to}:${payload?.tag}`);
    });
    const offChange = fsm.onChange((to, from, payload) => {
      events.push(`change:${from}->${to}:${payload?.tag}`);
    });

    fsm.transition(STATES.COUNTDOWN, { tag: 'go' });
    expect(events).toEqual([
      'leave:MENU->COUNTDOWN:go',
      'enter:MENU->COUNTDOWN:go',
      'change:MENU->COUNTDOWN:go',
    ]);

    offLeave();
    offEnter();
    offChange();
    fsm.transition(STATES.PLAYING, { tag: 'start' });
    expect(events).toHaveLength(3);
  });

  it('resets back to initial or specified valid state', () => {
    const fsm = createGameFSM(STATES.MENU);
    const changed = vi.fn();
    fsm.onChange(changed);

    fsm.transition(STATES.COUNTDOWN);
    fsm.transition(STATES.PLAYING);
    changed.mockClear();

    expect(fsm.reset()).toBe(true);
    expect(fsm.getState()).toBe(STATES.MENU);
    expect(changed).toHaveBeenCalledWith(STATES.MENU, STATES.PLAYING, { reset: true });
    expect(() => fsm.reset('BOGUS')).toThrow();
  });
});
