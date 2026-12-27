/**
 * KANPUR RUSH — Crisp, responsive, Kenney-style game UI & adaptive HUD.
 * Manages all 8 FSM screens, exit-confirm modal, non-blocking toasts,
 * adaptive PC/touch controls, GPS mini-map, e-Challan ticket & Garage.
 */

import {
  BIKE_SPECS,
  CHALLAN_FINE,
  LEVELS,
  UPGRADE_SPECS,
  getLevelById,
  getUpgradeCost,
} from '../core/levels.js';
import { STATES } from '../core/fsm.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const QUALITY_TIERS = Object.freeze(['low', 'medium', 'high']);
const QUALITY_LABELS = Object.freeze({ low: 'Low', medium: 'Medium', high: 'High' });
const BIKE_ORDER = Object.freeze(['splendor_desi', 'pulsing_150', 'ganga_cruiser']);
const UPGRADE_ORDER = Object.freeze(['engine', 'nitro', 'brakes', 'horn']);
const MAX_TOASTS = 3;
const TOAST_MS = 2800;

const ICON_PATHS = Object.freeze({
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>',
  pause: '<rect x="6" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/>',
  soundOn: '<path d="M4 9.5h4l5-4.5v14l-5-4.5H4z" fill="currentColor"/><path d="M16.2 8.2a5.2 5.2 0 0 1 0 7.6M18.8 5.6a8.8 8.8 0 0 1 0 12.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  soundOff: '<path d="M4 9.5h4l5-4.5v14l-5-4.5H4z" fill="currentColor"/><path d="M16.5 9l5 6m0-6l-5 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  clock: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7.5v4.8l3.2 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  garage: '<path d="M14.7 6.3a4.5 4.5 0 0 0-5.8 5.8L4 17l3 3 4.9-4.9a4.5 4.5 0 0 0 5.8-5.8l-2.6 2.6-2.4-.6-.6-2.4z" fill="currentColor"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.2" fill="currentColor"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  star: '<path d="M12 2.8l2.8 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2-4.6-4.4 6.3-.9z" fill="currentColor"/>',
  siren: '<path d="M6 17h12v2.5H6zM7.5 16l1-6a3.5 3.5 0 0 1 7 0l1 6z" fill="currentColor"/><path d="M12 2.5v2.2M5.2 6l1.6 1.6M18.8 6l-1.6 1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  shortcut: '<path d="M13 2L4.5 13h6l-1 9L19.5 11h-6z" fill="currentColor"/>',
  close: '<path d="M6.5 6.5l11 11m0-11l-11 11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  left: '<path d="M14.5 5.5L8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  right: '<path d="M9.5 5.5L16 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  gas: '<path d="M12 4l6 8h-4v8h-4v-8H6z" fill="currentColor"/>',
  brake: '<rect x="5" y="5" width="14" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M9 9h6v6H9z" fill="currentColor"/>',
  boost: '<path d="M12.5 2.5c2.2 3.2 5.5 6 5.5 10a6 6 0 1 1-12 0c0-2.7 1.4-5 3.1-6.7-.1 1.8.8 2.8 1.6 3.1-.3-2.4.6-4.7 1.8-6.4z" fill="currentColor"/>',
  horn: '<path d="M4 10h3.5l8-4v12l-8-4H4z" fill="currentColor"/><path d="M18.2 9.2a3.8 3.8 0 0 1 0 5.6M20.4 7a6.8 6.8 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  flag: '<path d="M5 4v16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6 5h12l-2.8 4L18 13H6z" fill="currentColor"/>',
  restart: '<path d="M20 12a8 8 0 1 1-2.3-5.7" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><path d="M20 4.5V9h-4.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8.5 20h7" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>',
  bike: '<circle cx="6.5" cy="15.5" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.5" cy="15.5" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 15.5l2.5-5h3.5l2 5M12 10.5l-1.8-3H8M15.5 10.5l1-2.8h2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
});

function createEl(tag, className = '', attrs = null) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') {
        el.textContent = String(v);
      } else {
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }
  return el;
}

function createIcon(name, className = 'kr-icon') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', className);
  svg.innerHTML = ICON_PATHS[name] || '';
  return svg;
}

function formatINR(amount) {
  const n = Number.isFinite(Number(amount)) ? Math.max(0, Math.floor(Number(amount))) : 0;
  return `₹${n.toLocaleString('en-IN')}`;
}

function formatClock(seconds) {
  const s = Number.isFinite(Number(seconds)) ? Math.max(0, Math.ceil(Number(seconds))) : 0;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatSecondsShort(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return '--';
  return `${n.toFixed(1)}s`;
}

function clamp01(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function normalizeSave(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const unlockedLevel = Number.isFinite(Number(s.unlockedLevel))
    ? Math.max(1, Math.min(LEVELS.length, Math.floor(Number(s.unlockedLevel))))
    : 1;
  const selectedLevel = Number.isFinite(Number(s.selectedLevel))
    ? Math.max(1, Math.min(LEVELS.length, Math.floor(Number(s.selectedLevel))))
    : 1;
  const unlockedBikes = Array.isArray(s.unlockedBikes) && s.unlockedBikes.length > 0
    ? [...new Set(['splendor_desi', ...s.unlockedBikes.filter((id) => Boolean(BIKE_SPECS[id]))])]
    : ['splendor_desi'];
  const selectedBike = BIKE_SPECS[s.selectedBike] && unlockedBikes.includes(s.selectedBike)
    ? s.selectedBike
    : 'splendor_desi';
  const rawUpgrades = s.upgrades && typeof s.upgrades === 'object' ? s.upgrades : {};
  const upgrades = {};
  for (const id of UPGRADE_ORDER) {
    const v = Number(rawUpgrades[id]);
    upgrades[id] = Number.isFinite(v) ? Math.max(0, Math.min(3, Math.floor(v))) : 0;
  }
  const graphicsTier = QUALITY_TIERS.includes(s.graphicsTier) ? s.graphicsTier : 'medium';
  return {
    coins: Number.isFinite(Number(s.coins)) ? Math.max(0, Math.floor(Number(s.coins))) : 0,
    highScore: Number.isFinite(Number(s.highScore)) ? Math.max(0, Math.floor(Number(s.highScore))) : 0,
    unlockedLevel,
    selectedLevel,
    levelResults: s.levelResults && typeof s.levelResults === 'object' ? s.levelResults : {},
    unlockedBikes,
    selectedBike,
    upgrades,
    soundEnabled: typeof s.soundEnabled === 'boolean' ? s.soundEnabled : true,
    graphicsTier,
    bestStreak: Number.isFinite(Number(s.bestStreak)) ? Math.max(0, Math.floor(Number(s.bestStreak))) : 0,
    totalDeliveries: Number.isFinite(Number(s.totalDeliveries))
      ? Math.max(0, Math.floor(Number(s.totalDeliveries)))
      : 0,
    totalChallans: Number.isFinite(Number(s.totalChallans))
      ? Math.max(0, Math.floor(Number(s.totalChallans)))
      : 0,
  };
}

function getBikePrice(spec, save) {
  const clearedDiscountLevel =
    spec.discountAfterLevel &&
    Boolean(save.levelResults?.[String(spec.discountAfterLevel)]?.completed);
  return {
    price: clearedDiscountLevel ? spec.discountPrice : spec.price,
    discounted: clearedDiscountLevel && spec.discountPrice < spec.price,
    originalPrice: spec.price,
  };
}

function computeBikeStats(bikeId, upgrades) {
  const spec = BIKE_SPECS[bikeId] || BIKE_SPECS.splendor_desi;
  const eng = upgrades.engine || 0;
  const nit = upgrades.nitro || 0;
  const brk = upgrades.brakes || 0;
  const hrn = upgrades.horn || 0;

  const speedVal = spec.maxSpeed + eng * UPGRADE_SPECS.engine.perLevelBonus.maxSpeed;
  const accelVal = spec.accel + eng * UPGRADE_SPECS.engine.perLevelBonus.accel + nit * 1.1;
  const handlingVal = spec.handling + brk * UPGRADE_SPECS.brakes.perLevelBonus.handling;
  const hornVal = 12 + hrn * UPGRADE_SPECS.horn.perLevelBonus.hornRadius;

  return {
    speed: clamp01((speedVal - 16) / 28),
    accel: clamp01((accelVal - 8) / 24),
    handling: clamp01((handlingVal - 0.6) / 0.95),
    horn: clamp01(hornVal / 28),
  };
}

function makeStarsRow(count, size = 'sm') {
  const row = createEl('span', `kr-stars kr-stars--${size}`, {
    role: 'img',
    'aria-label': `${count} of 3 stars`,
  });
  for (let i = 1; i <= 3; i += 1) {
    const star = createIcon('star', i <= count ? 'kr-star is-filled' : 'kr-star is-empty');
    star.style.setProperty('--star-idx', String(i));
    row.appendChild(star);
  }
  return row;
}

export function createHUD(rootEl, callbacks = {}) {
  if (!rootEl) {
    throw new Error('createHUD requires a valid rootEl container');
  }

  let destroyed = false;
  let currentState = STATES.MENU;
  let currentPayload = {};
  let isTouchMode = false;
  let currentSave = normalizeSave(null);
  let lastSnapshot = {};
  let selectedLevelId = 1;
  let exitConfirmVisible = false;
  let toastSeq = 0;

  const activeToastTimers = new Map();
  const touchButtonReleases = [];
  const cleanupFns = [];
  const cache = new Map();

  function invoke(name, ...args) {
    const fn = callbacks?.[name];
    if (typeof fn === 'function') {
      fn(...args);
    }
  }

  function setCachedText(key, el, value) {
    const next = String(value);
    if (cache.get(key) === next) return;
    cache.set(key, next);
    el.textContent = next;
  }

  function setCachedStyle(key, el, prop, value) {
    const next = String(value);
    if (cache.get(key) === next) return;
    cache.set(key, next);
    el.style[prop] = next;
  }

  function setCachedClass(key, el, cls, on) {
    const flag = Boolean(on);
    if (cache.get(key) === flag) return;
    cache.set(key, flag);
    el.classList.toggle(cls, flag);
  }

  function setCachedAttr(key, el, attr, value) {
    const next = value === null || value === undefined ? null : String(value);
    if (cache.get(key) === next) return;
    cache.set(key, next);
    if (next === null) el.removeAttribute(attr);
    else el.setAttribute(attr, next);
  }

  function clearRoot() {
    rootEl.textContent = '';
  }

  function addListener(el, event, handler, options) {
    el.addEventListener(event, handler, options);
    cleanupFns.push(() => el.removeEventListener(event, handler, options));
  }

  function makeIconToggleButton(iconName, label, testId, onClick) {
    const btn = createEl('button', 'kr-icon-btn', {
      type: 'button',
      'aria-label': label,
      title: label,
      'data-testid': testId,
    });
    const icon = createIcon(iconName);
    btn.appendChild(icon);
    addListener(btn, 'click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return { btn, icon };
  }

  function setButtonIcon(el, iconName) {
    const svg = el.querySelector('svg');
    if (svg) svg.innerHTML = ICON_PATHS[iconName] || '';
  }

  function makeQualityPicker(prefix) {
    const group = createEl('div', 'kr-quality-group', {
      role: 'group',
      'aria-label': 'Graphics Quality',
      'data-testid': `${prefix}-quality`,
    });
    const buttons = {};
    for (const tier of QUALITY_TIERS) {
      const btn = createEl('button', 'kr-seg-btn', {
        type: 'button',
        text: QUALITY_LABELS[tier],
        'data-tier': tier,
        'data-testid': `${prefix}-quality-${tier}`,
        'aria-pressed': 'false',
      });
      addListener(btn, 'click', () => invoke('onSetQuality', tier));
      buttons[tier] = btn;
      group.appendChild(btn);
    }
    return { group, buttons };
  }

  function syncQualityPicker(picker, tier) {
    for (const t of QUALITY_TIERS) {
      const active = t === tier;
      picker.buttons[t].classList.toggle('is-active', active);
      picker.buttons[t].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function releaseAllTouchActions() {
    for (const release of touchButtonReleases) {
      release();
    }
  }

  function bindTouchButton(btn, action) {
    const activePointers = new Set();

    function syncVisual(active) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    function releaseAll() {
      if (activePointers.size === 0) return;
      activePointers.clear();
      syncVisual(false);
      invoke('onTouchAction', action, false);
    }

    function onDown(e) {
      e.preventDefault();
      e.stopPropagation();
      const pid = e.pointerId ?? 'mouse';
      const wasActive = activePointers.size > 0;
      activePointers.add(pid);
      if (typeof btn.setPointerCapture === 'function' && e.pointerId !== undefined) {
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointers that cannot be captured
        }
      }
      if (!wasActive) {
        syncVisual(true);
        invoke('onTouchAction', action, true);
      }
    }

    function onUpOrCancel(e) {
      const pid = e.pointerId ?? 'mouse';
      if (!activePointers.delete(pid)) return;
      if (activePointers.size === 0) {
        syncVisual(false);
        invoke('onTouchAction', action, false);
      }
    }

    addListener(btn, 'pointerdown', onDown);
    addListener(btn, 'pointerup', onUpOrCancel);
    addListener(btn, 'pointercancel', onUpOrCancel);
    addListener(btn, 'lostpointercapture', onUpOrCancel);
    addListener(btn, 'contextmenu', (e) => e.preventDefault());

    touchButtonReleases.push(releaseAll);
  }

  // Root shell
  clearRoot();
  const shell = createEl('div', 'kr-hud', {
    'data-screen': currentState,
    'data-input-mode': 'pc',
  });
  rootEl.appendChild(shell);

  // =========================================================================
  // 1. MENU SCREEN
  // =========================================================================
  const menuScreen = createEl('section', 'kr-screen kr-menu', {
    'aria-label': 'Main Menu',
    'data-testid': 'screen-menu',
  });

  const menuTopBar = createEl('div', 'kr-menu-topbar');
  const brand = createEl('div', 'kr-brand');
  const brandBadge = createEl('span', 'kr-brand-tag', { text: 'DELIVERY · DODGE · ESCAPE' });
  const brandTitle = createEl('h1', 'kr-brand-title', { text: 'KANPUR RUSH' });
  const brandSub = createEl('div', 'kr-brand-sub', { text: 'कानपुर रश' });
  brand.append(brandBadge, brandTitle, brandSub);

  const menuTopControls = createEl('div', 'kr-menu-controls');
  const menuCashPill = createEl('div', 'kr-pill kr-pill--cash', {
    'data-testid': 'menu-cash',
    text: formatINR(currentSave.coins),
  });
  const menuQuality = makeQualityPicker('menu');
  const menuSoundBtn = makeIconToggleButton('soundOn', 'Mute Sound', 'menu-sound', () =>
    invoke('onToggleSound')
  );
  menuTopControls.append(menuCashPill, menuQuality.group, menuSoundBtn.btn);
  menuTopBar.append(brand, menuTopControls);

  const menuHeroActions = createEl('div', 'kr-menu-actions');
  const menuMissionPreview = createEl('div', 'kr-selected-summary');
  const menuSelectedTitle = createEl('div', 'kr-selected-title');
  const menuSelectedMeta = createEl('div', 'kr-selected-meta');
  menuMissionPreview.append(menuSelectedTitle, menuSelectedMeta);

  const menuBtnRow = createEl('div', 'kr-btn-row');
  const playBtn = createEl('button', 'kr-btn kr-btn--primary kr-btn--hero', {
    type: 'button',
    'data-testid': 'btn-play',
  });
  playBtn.append(createIcon('play'), createEl('span', '', { text: 'RIDE NOW' }));
  addListener(playBtn, 'click', () => invoke('onPlay', selectedLevelId));

  const garageBtn = createEl('button', 'kr-btn kr-btn--teal', {
    type: 'button',
    'data-testid': 'btn-garage',
  });
  garageBtn.append(createIcon('garage'), createEl('span', '', { text: 'Garage' }));
  addListener(garageBtn, 'click', () => invoke('onOpenGarage'));

  menuBtnRow.append(playBtn, garageBtn);
  menuHeroActions.append(menuMissionPreview, menuBtnRow);

  const menuDock = createEl('div', 'kr-mission-dock', {
    'aria-label': 'Mission Selection',
    'data-testid': 'mission-select',
  });
  const menuDockHeader = createEl('div', 'kr-dock-header');
  const menuDockTitle = createEl('span', 'kr-dock-title', { text: 'Fixed Missions · मिशन चुनें' });
  const menuDockHint = createEl('span', 'kr-dock-hint', { text: 'Click a mission to select' });
  menuDockHeader.append(menuDockTitle, menuDockHint);

  const missionGrid = createEl('div', 'kr-mission-strip');
  const missionCards = new Map();

  for (const level of LEVELS) {
    const card = createEl('button', 'kr-mission-card', {
      type: 'button',
      'data-level-id': level.id,
      'data-testid': `mission-card-${level.id}`,
    });

    const cardTop = createEl('div', 'kr-mission-card-top');
    const numBadge = createEl('span', 'kr-mission-num', { text: String(level.id) });
    const lockWrap = createEl('span', 'kr-mission-lock');
    const starsMount = createEl('span', 'kr-mission-stars-mount');
    cardTop.append(numBadge, lockWrap, starsMount);

    const titleEn = createEl('div', 'kr-mission-en', { text: level.titleEn });
    const titleHi = createEl('div', 'kr-mission-hi', { text: level.titleHi });

    const cardMeta = createEl('div', 'kr-mission-meta');
    const timeEl = createEl('span', 'kr-mission-time', { text: '--' });
    const rewardEl = createEl('span', 'kr-mission-reward', { text: formatINR(level.baseReward) });
    cardMeta.append(timeEl, rewardEl);

    card.append(cardTop, titleEn, titleHi, cardMeta);

    addListener(card, 'click', () => {
      if (level.id > currentSave.unlockedLevel) {
        showToast(`Complete Mission ${level.id - 1} to unlock!`, 'warning');
        return;
      }
      selectedLevelId = level.id;
      syncMenu();
      invoke('onSelectLevel', level.id);
    });

    missionCards.set(level.id, { card, lockWrap, starsMount, timeEl, rewardEl, level });
    missionGrid.appendChild(card);
  }

  menuDock.append(menuDockHeader, missionGrid);
  menuScreen.append(menuTopBar, menuHeroActions, menuDock);

  // =========================================================================
  // 2. COUNTDOWN SCREEN
  // =========================================================================
  const countdownScreen = createEl('section', 'kr-screen kr-countdown', {
    'aria-label': 'Countdown',
    'data-testid': 'screen-countdown',
  });
  const countdownBanner = createEl('div', 'kr-countdown-banner');
  const countdownMissionTitle = createEl('div', 'kr-countdown-mission');
  const countdownRoute = createEl('div', 'kr-countdown-route');
  countdownBanner.append(countdownMissionTitle, countdownRoute);

  const countdownBurst = createEl('div', 'kr-countdown-burst');
  const countdownNum = createEl('div', 'kr-countdown-num', {
    'data-testid': 'countdown-value',
    text: '3',
  });
  const countdownSub = createEl('div', 'kr-countdown-sub', { text: 'तैयार!' });
  countdownBurst.append(countdownNum, countdownSub);
  countdownScreen.append(countdownBanner, countdownBurst);

  // =========================================================================
  // 3. PLAYING HUD (Compact edge-anchored, <= 20% screen area on PC)
  // =========================================================================
  const playHud = createEl('section', 'kr-screen kr-play-hud', {
    'aria-label': 'Game HUD',
    'data-testid': 'screen-playing',
  });

  // Top-left cluster
  const hudTL = createEl('div', 'kr-hud-corner kr-hud-tl', { 'data-hud': 'true' });
  const hudTLRow = createEl('div', 'kr-hud-row');
  const timerPill = createEl('div', 'kr-pill kr-pill--timer', { 'data-testid': 'hud-timer' });
  timerPill.appendChild(createIcon('clock'));
  const timerText = createEl('span', 'kr-mono', { text: '01:15' });
  timerPill.appendChild(timerText);

  const cashPill = createEl('div', 'kr-pill kr-pill--cash', { 'data-testid': 'hud-cash' });
  const cashText = createEl('span', 'kr-mono', { text: '₹500' });
  cashPill.appendChild(cashText);

  hudTLRow.append(timerPill, cashPill);
  const missionTag = createEl('div', 'kr-mission-tag', {
    'data-testid': 'hud-mission',
    text: 'L1 · Mall Road Morning Chai',
  });
  hudTL.append(hudTLRow, missionTag);

  // Top-right cluster
  const hudTR = createEl('div', 'kr-hud-corner kr-hud-tr', { 'data-hud': 'true' });
  const hudTRTop = createEl('div', 'kr-hud-row kr-hud-row--end');

  // Compact GPS linear mini-map
  const miniMap = createEl('div', 'kr-minimap', {
    'data-testid': 'hud-minimap',
    'aria-label': 'Route Mini-Map',
  });
  const miniTrack = createEl('div', 'kr-minimap-track');
  const miniShortcutsLayer = createEl('div', 'kr-minimap-shortcuts');
  const miniStartDot = createEl('span', 'kr-minimap-start', { title: 'Pickup' });
  const miniDropPin = createEl('span', 'kr-minimap-drop', { title: 'Drop' });
  const miniBikeMarker = createEl('span', 'kr-minimap-bike', { title: 'You' });
  miniTrack.append(miniShortcutsLayer, miniStartDot, miniDropPin, miniBikeMarker);
  const miniDistText = createEl('span', 'kr-minimap-dist kr-mono', { text: '600m' });
  miniMap.append(miniTrack, miniDistText);

  const hudSoundBtn = makeIconToggleButton('soundOn', 'Mute Sound', 'btn-sound', () =>
    invoke('onToggleSound')
  );
  const pauseBtn = makeIconToggleButton('pause', 'Pause', 'btn-pause', () => invoke('onPause'));
  hudSoundBtn.btn.classList.add('kr-icon-btn--compact');
  pauseBtn.btn.classList.add('kr-icon-btn--compact');
  hudTRTop.append(miniMap, hudSoundBtn.btn, pauseBtn.btn);

  // Wanted / Police Alert badge
  const wantedBadge = createEl('div', 'kr-wanted-badge is-hidden', {
    'data-testid': 'hud-wanted',
    role: 'status',
    'aria-live': 'polite',
  });
  const wantedHead = createEl('div', 'kr-wanted-head');
  wantedHead.appendChild(createIcon('siren', 'kr-icon kr-siren-icon'));
  const wantedLabel = createEl('span', 'kr-wanted-label', { text: 'POLICE!' });
  const wantedTimer = createEl('span', 'kr-wanted-timer kr-mono', { text: '' });
  wantedHead.append(wantedLabel, wantedTimer);
  const arrestTrack = createEl('div', 'kr-arrest-track');
  const arrestFill = createEl('div', 'kr-arrest-fill');
  arrestTrack.appendChild(arrestFill);
  wantedBadge.append(wantedHead, arrestTrack);

  // Post-challan immunity badge
  const immunityBadge = createEl('div', 'kr-immunity-badge is-hidden', {
    'data-testid': 'hud-immunity',
    text: 'IMMUNE 4s',
  });

  hudTR.append(hudTRTop, wantedBadge, immunityBadge);

  // Bottom-left corner (Streak / Shortcut status + Touch Steer)
  const hudBL = createEl('div', 'kr-hud-corner kr-hud-bl', { 'data-hud': 'true' });
  const blBadges = createEl('div', 'kr-status-stack');
  const shortcutBadge = createEl('div', 'kr-shortcut-badge is-hidden', {
    'data-testid': 'hud-shortcut',
  });
  shortcutBadge.append(createIcon('shortcut'), createEl('span', '', { text: 'SHORTCUT' }));

  const streakBadge = createEl('div', 'kr-streak-badge is-hidden', {
    'data-testid': 'hud-streak',
  });
  const streakMult = createEl('span', 'kr-streak-mult kr-mono', { text: 'x1' });
  const streakLabel = createEl('span', 'kr-streak-lbl', { text: 'STREAK' });
  streakBadge.append(streakMult, streakLabel);

  blBadges.append(shortcutBadge, streakBadge);
  hudBL.appendChild(blBadges);

  // Bottom-right corner (Speedometer + Nitro gauge)
  const hudBR = createEl('div', 'kr-hud-corner kr-hud-br', { 'data-hud': 'true' });
  const speedBox = createEl('div', 'kr-speed-pill', { 'data-testid': 'hud-speed' });
  const speedMain = createEl('div', 'kr-speed-main');
  const speedNum = createEl('span', 'kr-speed-num kr-mono', { text: '0' });
  const speedUnit = createEl('span', 'kr-speed-unit', { text: 'km/h' });
  speedMain.append(speedNum, speedUnit);
  const nitroRow = createEl('div', 'kr-nitro-row');
  const nitroTag = createEl('span', 'kr-nitro-tag', { text: 'NITRO' });
  const nitroTrack = createEl('div', 'kr-nitro-track');
  const nitroFill = createEl('div', 'kr-nitro-fill');
  nitroTrack.appendChild(nitroFill);
  nitroRow.append(nitroTag, nitroTrack);
  speedBox.append(speedMain, nitroRow);
  hudBR.appendChild(speedBox);

  // PC key hints bar (shown ONLY in PC mode)
  const pcHints = createEl('div', 'kr-pc-hints', {
    'data-hud': 'true',
    'data-testid': 'pc-hints',
    'aria-label': 'Keyboard controls',
  });
  const hintsData = [
    ['WASD / Arrows', 'Ride'],
    ['Shift', 'Boost'],
    ['Space', 'Brake'],
    ['H', 'Horn'],
    ['Esc', 'Pause'],
  ];
  for (const [k, label] of hintsData) {
    const item = createEl('span', 'kr-hint-item');
    item.append(createEl('kbd', 'kr-kbd', { text: k }), createEl('span', '', { text: label }));
    pcHints.appendChild(item);
  }

  // Touch controls overlay (shown ONLY in Touch mode)
  const touchControls = createEl('div', 'kr-touch-controls', {
    'data-testid': 'touch-controls',
    'aria-label': 'Touch controls',
  });

  const touchLeftPad = createEl('div', 'kr-touch-pad kr-touch-pad--left');
  const btnLeft = createEl('button', 'kr-touch-btn kr-touch-btn--steer', {
    type: 'button',
    'aria-label': 'Steer Left',
    'data-action': 'left',
    'data-testid': 'touch-left',
    'aria-pressed': 'false',
  });
  btnLeft.appendChild(createIcon('left', 'kr-touch-icon'));
  const btnRight = createEl('button', 'kr-touch-btn kr-touch-btn--steer', {
    type: 'button',
    'aria-label': 'Steer Right',
    'data-action': 'right',
    'data-testid': 'touch-right',
    'aria-pressed': 'false',
  });
  btnRight.appendChild(createIcon('right', 'kr-touch-icon'));
  bindTouchButton(btnLeft, 'left');
  bindTouchButton(btnRight, 'right');
  touchLeftPad.append(btnLeft, btnRight);

  const touchRightPad = createEl('div', 'kr-touch-pad kr-touch-pad--right');
  const touchTopRow = createEl('div', 'kr-touch-row');
  const btnHorn = createEl('button', 'kr-touch-btn kr-touch-btn--horn', {
    type: 'button',
    'aria-label': 'Horn',
    'data-action': 'horn',
    'data-testid': 'touch-horn',
    'aria-pressed': 'false',
  });
  btnHorn.append(createIcon('horn', 'kr-touch-icon-sm'), createEl('span', 'kr-touch-lbl', { text: 'HORN' }));
  const btnBoost = createEl('button', 'kr-touch-btn kr-touch-btn--boost', {
    type: 'button',
    'aria-label': 'Boost',
    'data-action': 'boost',
    'data-testid': 'touch-boost',
    'aria-pressed': 'false',
  });
  btnBoost.append(createIcon('boost', 'kr-touch-icon-sm'), createEl('span', 'kr-touch-lbl', { text: 'BOOST' }));
  touchTopRow.append(btnHorn, btnBoost);

  const touchBotRow = createEl('div', 'kr-touch-row');
  const btnBrake = createEl('button', 'kr-touch-btn kr-touch-btn--brake', {
    type: 'button',
    'aria-label': 'Brake',
    'data-action': 'brake',
    'data-testid': 'touch-brake',
    'aria-pressed': 'false',
  });
  btnBrake.append(createIcon('brake', 'kr-touch-icon-sm'), createEl('span', 'kr-touch-lbl', { text: 'BRAKE' }));
  const btnGas = createEl('button', 'kr-touch-btn kr-touch-btn--gas', {
    type: 'button',
    'aria-label': 'Gas',
    'data-action': 'gas',
    'data-testid': 'touch-gas',
    'aria-pressed': 'false',
  });
  btnGas.append(createIcon('gas', 'kr-touch-icon'), createEl('span', 'kr-touch-lbl', { text: 'GAS' }));
  touchBotRow.append(btnBrake, btnGas);

  bindTouchButton(btnHorn, 'horn');
  bindTouchButton(btnBoost, 'boost');
  bindTouchButton(btnBrake, 'brake');
  bindTouchButton(btnGas, 'gas');
  touchRightPad.append(touchTopRow, touchBotRow);
  touchControls.append(touchLeftPad, touchRightPad);

  playHud.append(hudTL, hudTR, hudBL, hudBR, pcHints, touchControls);

  // =========================================================================
  // 4. PAUSED MODAL
  // =========================================================================
  const pausedScreen = createEl('section', 'kr-screen kr-overlay', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Paused',
    'data-testid': 'screen-paused',
  });
  const pauseCard = createEl('div', 'kr-card kr-card--pause');
  const pauseHeader = createEl('div', 'kr-card-header');
  const pauseTitleWrap = createEl('div');
  pauseTitleWrap.append(
    createEl('h2', 'kr-card-title', { text: 'PAUSED' }),
    createEl('div', 'kr-card-sub-hi', { text: 'रुका हुआ' })
  );
  const pauseCloseBtn = makeIconToggleButton('close', 'Close', 'btn-pause-close', () =>
    invoke('onResume')
  );
  pauseHeader.append(pauseTitleWrap, pauseCloseBtn.btn);

  const pauseMissionPill = createEl('div', 'kr-info-strip');
  const pauseSettings = createEl('div', 'kr-settings-box');
  const pauseQualRow = createEl('div', 'kr-setting-row');
  pauseQualRow.appendChild(createEl('span', 'kr-setting-label', { text: 'Graphics' }));
  const pauseQuality = makeQualityPicker('pause');
  pauseQualRow.appendChild(pauseQuality.group);

  const pauseSoundRow = createEl('div', 'kr-setting-row');
  pauseSoundRow.appendChild(createEl('span', 'kr-setting-label', { text: 'Sound' }));
  const pauseSoundBtn = createEl('button', 'kr-btn kr-btn--sm kr-btn--slate', {
    type: 'button',
    'data-testid': 'pause-sound-toggle',
  });
  addListener(pauseSoundBtn, 'click', () => invoke('onToggleSound'));
  pauseSoundRow.appendChild(pauseSoundBtn);
  pauseSettings.append(pauseQualRow, pauseSoundRow);

  const pauseActions = createEl('div', 'kr-modal-actions kr-modal-actions--col');
  const resumeBtn = createEl('button', 'kr-btn kr-btn--primary', {
    type: 'button',
    'data-testid': 'btn-resume',
  });
  resumeBtn.append(createIcon('play'), createEl('span', '', { text: 'Resume' }));
  addListener(resumeBtn, 'click', () => invoke('onResume'));

  const pauseRestartRow = createEl('div', 'kr-btn-row');
  const pauseRestartBtn = createEl('button', 'kr-btn kr-btn--teal', {
    type: 'button',
    'data-testid': 'btn-pause-restart',
  });
  pauseRestartBtn.append(createIcon('restart'), createEl('span', '', { text: 'Restart' }));
  addListener(pauseRestartBtn, 'click', () => invoke('onRestart'));

  const pauseMenuBtn = createEl('button', 'kr-btn kr-btn--slate', {
    type: 'button',
    'data-testid': 'btn-pause-menu',
  });
  pauseMenuBtn.append(createIcon('menu'), createEl('span', '', { text: 'Missions / Menu' }));
  addListener(pauseMenuBtn, 'click', () => invoke('onBackToMenu'));

  pauseRestartRow.append(pauseRestartBtn, pauseMenuBtn);
  pauseActions.append(resumeBtn, pauseRestartRow);
  pauseCard.append(pauseHeader, pauseMissionPill, pauseSettings, pauseActions);
  pausedScreen.appendChild(pauseCard);

  // =========================================================================
  // 5. CHALLAN_CAUGHT — Iconic Indian Traffic Police E-Challan Ticket
  // =========================================================================
  const challanScreen = createEl('section', 'kr-screen kr-overlay kr-overlay--danger', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Challan Caught',
    'data-testid': 'screen-challan',
  });
  const ticket = createEl('div', 'kr-ticket');
  const ticketTopBand = createEl('div', 'kr-ticket-band');
  ticketTopBand.append(
    createIcon('siren', 'kr-icon'),
    createEl('span', 'kr-ticket-dept', { text: 'KANPUR TRAFFIC POLICE · E-CHALLAN' })
  );
  const ticketStamp = createEl('div', 'kr-ticket-stamp', { text: 'CHALLAN\nPAID' });

  const ticketHeadline = createEl('h2', 'kr-ticket-title', {
    'data-testid': 'challan-title',
    text: `CHALLAN KATA: ₹${CHALLAN_FINE}!`,
  });
  const ticketHi = createEl('div', 'kr-ticket-hi', {
    text: `चालान कटा: ₹${CHALLAN_FINE}!`,
  });

  const ticketRows = createEl('div', 'kr-ticket-rows');
  const challanReasonVal = createEl('span', 'kr-ticket-val', { text: 'Pursuit / Violation' });
  const challanFineVal = createEl('span', 'kr-ticket-val kr-ticket-val--fine kr-mono', {
    text: `-₹${CHALLAN_FINE}`,
  });
  const challanCashVal = createEl('span', 'kr-ticket-val kr-mono', { text: '₹0' });
  const challanCountVal = createEl('span', 'kr-ticket-val kr-mono', { text: '1' });

  function addTicketRow(label, valEl) {
    const row = createEl('div', 'kr-ticket-row');
    row.append(createEl('span', 'kr-ticket-key', { text: label }), valEl);
    ticketRows.appendChild(row);
  }
  addTicketRow('Violation', challanReasonVal);
  addTicketRow('Fine Deducted', challanFineVal);
  addTicketRow('Remaining Balance', challanCashVal);
  addTicketRow('Total Challans', challanCountVal);

  const ticketGrace = createEl('div', 'kr-ticket-grace', {
    text: '4s Immunity Grace active after resuming · 4 सेकंड सुरक्षा',
  });
  const challanBtn = createEl('button', 'kr-btn kr-btn--primary kr-ticket-btn', {
    type: 'button',
    'data-testid': 'btn-continue-challan',
  });
  challanBtn.append(createIcon('play'), createEl('span', '', { text: 'Continue Ride' }));
  addListener(challanBtn, 'click', () => invoke('onDismissChallan'));

  ticket.append(ticketTopBand, ticketStamp, ticketHeadline, ticketHi, ticketRows, ticketGrace, challanBtn);
  challanScreen.appendChild(ticket);

  // =========================================================================
  // 6. DELIVERY_DONE — Celebratory Mission Complete Card
  // =========================================================================
  const deliveryScreen = createEl('section', 'kr-screen kr-overlay kr-overlay--celebrate', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Delivery Complete',
    'data-testid': 'screen-delivery-done',
  });
  const doneCard = createEl('div', 'kr-card kr-card--done');
  const confettiLayer = createEl('div', 'kr-confetti', { 'aria-hidden': 'true' });
  for (let i = 0; i < 10; i += 1) {
    const piece = createEl('span', 'kr-confetti-piece');
    piece.style.setProperty('--i', String(i));
    confettiLayer.appendChild(piece);
  }

  const doneHeader = createEl('div', 'kr-done-header');
  doneHeader.append(
    createEl('div', 'kr-done-badge', { text: 'MISSION COMPLETE' }),
    createEl('h2', 'kr-card-title kr-done-title', { text: 'DELIVERY DONE!' }),
    createEl('div', 'kr-card-sub-hi', { text: 'डिलीवरी पूरी!' })
  );
  const doneStarsMount = createEl('div', 'kr-done-stars', { 'data-testid': 'delivery-stars' });
  const doneTimeRow = createEl('div', 'kr-done-time-row');
  const doneElapsed = createEl('span', 'kr-mono kr-done-chip', { text: 'Time: --' });
  const doneStreak = createEl('span', 'kr-mono kr-done-chip kr-done-chip--gold', { text: 'Streak: 0' });
  doneTimeRow.append(doneElapsed, doneStreak);

  const doneBreakdown = createEl('div', 'kr-breakdown');
  const bdBase = createEl('span', 'kr-mono', { text: '₹0' });
  const bdTime = createEl('span', 'kr-mono', { text: '+₹0' });
  const bdShortcut = createEl('span', 'kr-mono', { text: '+₹0' });
  const bdTotal = createEl('span', 'kr-mono kr-bd-total-val', { text: '₹0' });

  function addBdRow(label, valEl, extraCls = '') {
    const row = createEl('div', `kr-bd-row ${extraCls}`.trim());
    row.append(createEl('span', 'kr-bd-label', { text: label }), valEl);
    doneBreakdown.appendChild(row);
  }
  addBdRow('Base Reward', bdBase);
  addBdRow('Time Bonus', bdTime);
  addBdRow('Shortcut Bonus', bdShortcut);
  addBdRow('Total Earned', bdTotal, 'kr-bd-row--total');

  const doneActions = createEl('div', 'kr-modal-actions');
  const nextLevelBtn = createEl('button', 'kr-btn kr-btn--primary', {
    type: 'button',
    'data-testid': 'btn-next-level',
  });
  nextLevelBtn.append(createEl('span', '', { text: 'Next Mission' }), createIcon('right'));
  addListener(nextLevelBtn, 'click', () => invoke('onNextLevel'));

  const doneSubActions = createEl('div', 'kr-btn-row');
  const doneRetryBtn = createEl('button', 'kr-btn kr-btn--teal kr-btn--sm', {
    type: 'button',
    'data-testid': 'btn-delivery-retry',
  });
  doneRetryBtn.append(createIcon('restart'), createEl('span', '', { text: 'Retry' }));
  addListener(doneRetryBtn, 'click', () => invoke('onRestart'));

  const doneGarageBtn = createEl('button', 'kr-btn kr-btn--slate kr-btn--sm', {
    type: 'button',
    'data-testid': 'btn-delivery-garage',
  });
  doneGarageBtn.append(createIcon('garage'), createEl('span', '', { text: 'Garage' }));
  addListener(doneGarageBtn, 'click', () => invoke('onOpenGarage'));

  const doneMenuBtn = createEl('button', 'kr-btn kr-btn--slate kr-btn--sm', {
    type: 'button',
    'data-testid': 'btn-delivery-menu',
  });
  doneMenuBtn.append(createIcon('menu'), createEl('span', '', { text: 'Menu' }));
  addListener(doneMenuBtn, 'click', () => invoke('onBackToMenu'));

  doneSubActions.append(doneRetryBtn, doneGarageBtn, doneMenuBtn);
  doneActions.append(nextLevelBtn, doneSubActions);
  doneCard.append(confettiLayer, doneHeader, doneStarsMount, doneTimeRow, doneBreakdown, doneActions);
  deliveryScreen.appendChild(doneCard);

  // =========================================================================
  // 7. SHIFT_OVER — Time Up Card
  // =========================================================================
  const shiftOverScreen = createEl('section', 'kr-screen kr-overlay kr-overlay--danger', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Shift Over',
    'data-testid': 'screen-shift-over',
  });
  const shiftCard = createEl('div', 'kr-card kr-card--shift');
  shiftCard.append(
    createEl('h2', 'kr-card-title kr-shift-title', { text: 'SHIFT OVER' }),
    createEl('div', 'kr-card-sub-hi', { text: 'समय समाप्त!' })
  );
  const shiftMissionLabel = createEl('div', 'kr-info-strip', { text: 'Mission Timed Out' });
  const shiftProgressWrap = createEl('div', 'kr-shift-progress');
  const shiftProgressMeta = createEl('div', 'kr-shift-progress-meta');
  const shiftDistText = createEl('span', 'kr-mono', { text: '0m / 600m' });
  const shiftPctText = createEl('span', 'kr-mono', { text: '0%' });
  shiftProgressMeta.append(shiftDistText, shiftPctText);
  const shiftTrack = createEl('div', 'kr-shift-track');
  const shiftFill = createEl('div', 'kr-shift-fill');
  shiftTrack.appendChild(shiftFill);
  shiftProgressWrap.append(shiftProgressMeta, shiftTrack);

  const shiftActions = createEl('div', 'kr-btn-row');
  const shiftRetryBtn = createEl('button', 'kr-btn kr-btn--primary', {
    type: 'button',
    'data-testid': 'btn-shift-retry',
  });
  shiftRetryBtn.append(createIcon('restart'), createEl('span', '', { text: 'Retry Mission' }));
  addListener(shiftRetryBtn, 'click', () => invoke('onRestart'));

  const shiftMenuBtn = createEl('button', 'kr-btn kr-btn--slate', {
    type: 'button',
    'data-testid': 'btn-shift-menu',
  });
  shiftMenuBtn.append(createIcon('menu'), createEl('span', '', { text: 'Menu' }));
  addListener(shiftMenuBtn, 'click', () => invoke('onBackToMenu'));

  shiftActions.append(shiftRetryBtn, shiftMenuBtn);
  shiftCard.append(shiftMissionLabel, shiftProgressWrap, shiftActions);
  shiftOverScreen.appendChild(shiftCard);

  // =========================================================================
  // 8. GARAGE SCREEN — Live 3D Bike Left + Right-Hand Upgrade Panel
  // =========================================================================
  const garageScreen = createEl('section', 'kr-screen kr-garage-screen', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Garage',
    'data-testid': 'screen-garage',
  });

  // Compact top header bar spanning edges (leaves center/left view wide open)
  const garageHeader = createEl('div', 'kr-garage-header kr-garage-topbar');
  const garageTitleBox = createEl('div', 'kr-garage-titlebox');
  garageTitleBox.append(
    createEl('h2', 'kr-card-title', { text: 'GARAGE' }),
    createEl('span', 'kr-garage-hi', { text: 'अपनी सवारी चुनें' })
  );
  const garageHeaderRight = createEl('div', 'kr-hud-row');
  const garageCash = createEl('div', 'kr-pill kr-pill--cash', {
    'data-testid': 'garage-cash',
    text: formatINR(currentSave.coins),
  });
  const garageCloseBtn = createEl('button', 'kr-btn kr-btn--slate kr-btn--sm', {
    type: 'button',
    'aria-label': 'Close Garage',
    'data-testid': 'btn-close-garage',
  });
  garageCloseBtn.append(createIcon('back'), createEl('span', '', { text: 'Back' }));
  addListener(garageCloseBtn, 'click', () => invoke('onCloseGarage'));
  garageHeaderRight.append(garageCash, garageCloseBtn);
  garageHeader.append(garageTitleBox, garageHeaderRight);

  // Right-hand translucent panel (leaves left 52-58% sharp for live 3D rotating bike)
  const garagePanel = createEl('div', 'kr-garage-panel');
  const garageBody = createEl('div', 'kr-garage-body');

  // Compact active bike badge + stats bars (live 3D bike is the hero on the left!)
  const garageShowcase = createEl('div', 'kr-garage-showcase');
  const bikeHero = createEl('div', 'kr-bike-hero');
  const bikeSwatch = createEl('div', 'kr-bike-swatch', { 'aria-hidden': 'true' });
  const bikeHeroInfo = createEl('div', 'kr-bike-hero-info');
  const bikeHeroName = createEl('div', 'kr-bike-hero-name', { text: 'Splendor Desi' });
  const bikeHeroHi = createEl('div', 'kr-bike-hero-hi', { text: 'स्प्लेंडर देसी' });
  bikeHeroInfo.append(bikeHeroName, bikeHeroHi);
  const bikeLiveTag = createEl('span', 'kr-bike-live-tag', { text: '3D VIEW' });
  bikeHero.append(bikeSwatch, bikeHeroInfo, bikeLiveTag);

  const statsList = createEl('div', 'kr-stats-list');
  const statBars = {};
  for (const [key, label] of [
    ['speed', 'Speed'],
    ['accel', 'Accel'],
    ['handling', 'Handling'],
    ['horn', 'Horn'],
  ]) {
    const row = createEl('div', 'kr-stat-row');
    row.appendChild(createEl('span', 'kr-stat-lbl', { text: label }));
    const track = createEl('div', 'kr-stat-track');
    const fill = createEl('div', 'kr-stat-fill');
    track.appendChild(fill);
    const pct = createEl('span', 'kr-stat-val kr-mono', { text: '0' });
    row.append(track, pct);
    statsList.appendChild(row);
    statBars[key] = { fill, pct };
  }
  garageShowcase.append(bikeHero, statsList);

  // Bikes & Upgrades Grids
  const garageRight = createEl('div', 'kr-garage-right');

  garageRight.appendChild(createEl('div', 'kr-section-label', { text: 'Bikes · मोटरसाइकिल' }));
  const bikesGrid = createEl('div', 'kr-bikes-grid');
  const bikeCards = new Map();

  for (const bikeId of BIKE_ORDER) {
    const spec = BIKE_SPECS[bikeId];
    const card = createEl('div', 'kr-shop-card kr-bike-card', {
      'data-testid': `bike-card-${bikeId}`,
    });
    const top = createEl('div', 'kr-shop-top');
    const dot = createEl('span', 'kr-color-dot');
    dot.style.background = spec.colors.body;
    dot.style.borderColor = spec.colors.accent;
    const names = createEl('div', 'kr-shop-names');
    names.append(
      createEl('div', 'kr-shop-name', { text: spec.nameEn }),
      createEl('div', 'kr-shop-hi', { text: spec.nameHi })
    );
    const badge = createEl('span', 'kr-shop-badge is-hidden');
    top.append(dot, names, badge);

    const bikeMeta = createEl('div', 'kr-bike-card-actions');
    const priceLine = createEl('div', 'kr-shop-price');
    const btn = createEl('button', 'kr-btn kr-btn--xs', {
      type: 'button',
      'data-testid': `bike-btn-${bikeId}`,
    });
    addListener(btn, 'click', () => {
      const owned = currentSave.unlockedBikes.includes(bikeId);
      if (owned) {
        if (currentSave.selectedBike !== bikeId) {
          invoke('onSelectBike', bikeId);
        }
      } else {
        const { price } = getBikePrice(spec, currentSave);
        if (currentSave.coins >= price) {
          invoke('onBuyBike', bikeId);
        } else {
          showToast(`Need ${formatINR(price - currentSave.coins)} more!`, 'warning');
        }
      }
    });
    bikeMeta.append(priceLine, btn);
    card.append(top, bikeMeta);
    bikeCards.set(bikeId, { card, badge, priceLine, btn, spec });
    bikesGrid.appendChild(card);
  }
  garageRight.appendChild(bikesGrid);

  garageRight.appendChild(createEl('div', 'kr-section-label', { text: 'Upgrades · अपग्रेड' }));
  const upgradesGrid = createEl('div', 'kr-upgrades-grid');
  const upgradeCards = new Map();

  for (const upId of UPGRADE_ORDER) {
    const spec = UPGRADE_SPECS[upId];
    const card = createEl('div', 'kr-shop-card kr-upgrade-card', {
      'data-testid': `upgrade-card-${upId}`,
    });
    const names = createEl('div', 'kr-shop-names');
    names.append(
      createEl('div', 'kr-shop-name', { text: spec.labelEn }),
      createEl('div', 'kr-shop-hi', { text: spec.labelHi })
    );
    const pips = createEl('div', 'kr-pips', { 'aria-label': `${spec.labelEn} level` });
    const pipEls = [];
    for (let i = 0; i < spec.maxLevel; i += 1) {
      const pip = createEl('span', 'kr-pip');
      pipEls.push(pip);
      pips.appendChild(pip);
    }
    const btn = createEl('button', 'kr-btn kr-btn--xs', {
      type: 'button',
      'data-testid': `upgrade-btn-${upId}`,
    });
    addListener(btn, 'click', () => {
      const lv = currentSave.upgrades[upId] || 0;
      const cost = getUpgradeCost(lv);
      if (cost === null) return;
      if (currentSave.coins >= cost) {
        invoke('onBuyUpgrade', upId);
      } else {
        showToast(`Need ${formatINR(cost - currentSave.coins)} more!`, 'warning');
      }
    });
    card.append(names, pips, btn);
    upgradeCards.set(upId, { card, pipEls, btn, spec });
    upgradesGrid.appendChild(card);
  }
  garageRight.appendChild(upgradesGrid);

  garageBody.append(garageShowcase, garageRight);
  garagePanel.appendChild(garageBody);
  garageScreen.append(garageHeader, garagePanel);

  // =========================================================================
  // 9. EXIT CONFIRM MODAL
  // =========================================================================
  const exitModal = createEl('div', 'kr-modal-backdrop is-hidden', {
    role: 'alertdialog',
    'aria-modal': 'true',
    'aria-label': 'Exit confirmation',
    'data-testid': 'modal-exit-confirm',
  });
  const exitCard = createEl('div', 'kr-card kr-card--exit');
  exitCard.append(
    createEl('h2', 'kr-card-title', { text: 'Exit KANPUR RUSH?' }),
    createEl('div', 'kr-card-sub-hi', { text: 'क्या आप खेल से बाहर निकलना चाहते हैं?' })
  );
  const exitBtnRow = createEl('div', 'kr-btn-row');
  const exitCancelBtn = createEl('button', 'kr-btn kr-btn--slate', {
    type: 'button',
    'data-testid': 'btn-exit-cancel',
    text: 'Cancel',
  });
  addListener(exitCancelBtn, 'click', () => {
    showExitConfirm(false);
    invoke('onCancelExit');
  });
  const exitConfirmBtn = createEl('button', 'kr-btn kr-btn--danger', {
    type: 'button',
    'data-testid': 'btn-exit-confirm',
    text: 'Exit',
  });
  addListener(exitConfirmBtn, 'click', () => {
    showExitConfirm(false);
    invoke('onConfirmExit');
  });
  exitBtnRow.append(exitCancelBtn, exitConfirmBtn);
  exitCard.appendChild(exitBtnRow);
  exitModal.appendChild(exitCard);

  // =========================================================================
  // 10. TOAST STACK
  // =========================================================================
  const toastStack = createEl('div', 'kr-toast-stack', {
    role: 'status',
    'aria-live': 'polite',
    'aria-atomic': 'false',
    'data-testid': 'toast-stack',
  });

  // Mount all layers
  shell.append(
    menuScreen,
    countdownScreen,
    playHud,
    pausedScreen,
    challanScreen,
    deliveryScreen,
    shiftOverScreen,
    garageScreen,
    exitModal,
    toastStack
  );

  // =========================================================================
  // SYNC HELPERS
  // =========================================================================
  function syncSoundControls(enabled) {
    const iconName = enabled ? 'soundOn' : 'soundOff';
    const label = enabled ? 'Mute Sound' : 'Unmute Sound';
    setButtonIcon(menuSoundBtn.btn, iconName);
    menuSoundBtn.btn.setAttribute('aria-label', label);
    menuSoundBtn.btn.setAttribute('title', label);
    menuSoundBtn.btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    menuSoundBtn.btn.classList.toggle('is-muted', !enabled);

    setButtonIcon(hudSoundBtn.btn, iconName);
    hudSoundBtn.btn.setAttribute('aria-label', label);
    hudSoundBtn.btn.setAttribute('title', label);
    hudSoundBtn.btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    hudSoundBtn.btn.classList.toggle('is-muted', !enabled);

    pauseSoundBtn.textContent = enabled ? 'Sound: ON' : 'Sound: OFF';
    pauseSoundBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    pauseSoundBtn.classList.toggle('is-muted', !enabled);
  }

  function syncMenu() {
    if (selectedLevelId > currentSave.unlockedLevel) {
      selectedLevelId = currentSave.unlockedLevel;
    }
    const activeLvl = getLevelById(selectedLevelId) || LEVELS[0];
    menuCashPill.textContent = formatINR(currentSave.coins);
    syncQualityPicker(menuQuality, currentSave.graphicsTier);
    syncSoundControls(currentSave.soundEnabled);

    menuSelectedTitle.textContent = `L${activeLvl.id} · ${activeLvl.titleEn} — ${activeLvl.titleHi}`;
    menuSelectedMeta.textContent = `${activeLvl.pickupLabel} → ${activeLvl.dropLabel} · ${activeLvl.lengthM}m · Reward ${formatINR(activeLvl.baseReward)}`;
    menuDockHint.textContent = isTouchMode ? 'Tap a mission to select' : 'Click a mission to select';

    for (const [id, entry] of missionCards.entries()) {
      const unlocked = id <= currentSave.unlockedLevel;
      const selected = id === selectedLevelId;
      const result = currentSave.levelResults[String(id)];
      const stars = result?.stars || 0;

      entry.card.classList.toggle('is-locked', !unlocked);
      entry.card.classList.toggle('is-selected', selected);
      entry.card.classList.toggle('is-completed', Boolean(result?.completed));
      entry.card.setAttribute('aria-disabled', unlocked ? 'false' : 'true');
      entry.card.setAttribute('aria-pressed', selected ? 'true' : 'false');
      entry.card.setAttribute(
        'aria-label',
        `Mission ${id}: ${entry.level.titleEn} ${entry.level.titleHi}${unlocked ? `, ${stars} of 3 stars` : ', Locked'}`
      );

      entry.lockWrap.textContent = '';
      if (!unlocked) {
        entry.lockWrap.appendChild(createIcon('lock', 'kr-lock-icon'));
      }
      entry.starsMount.textContent = '';
      if (unlocked) {
        entry.starsMount.appendChild(makeStarsRow(stars, 'xs'));
      }

      entry.timeEl.textContent = result?.bestTimeSec ? formatSecondsShort(result.bestTimeSec) : `${entry.level.parTimeSec}s`;
    }
  }

  function syncGarage() {
    garageCash.textContent = formatINR(currentSave.coins);
    const activeSpec = BIKE_SPECS[currentSave.selectedBike] || BIKE_SPECS.splendor_desi;
    bikeSwatch.style.background = `linear-gradient(135deg, ${activeSpec.colors.body}, ${activeSpec.colors.accent})`;
    bikeHeroName.textContent = activeSpec.nameEn;
    bikeHeroHi.textContent = activeSpec.nameHi;

    const stats = computeBikeStats(currentSave.selectedBike, currentSave.upgrades);
    for (const key of ['speed', 'accel', 'handling', 'horn']) {
      const pct = Math.round(stats[key] * 100);
      statBars[key].fill.style.width = `${pct}%`;
      statBars[key].pct.textContent = `${pct}`;
    }

    for (const [bikeId, entry] of bikeCards.entries()) {
      const owned = currentSave.unlockedBikes.includes(bikeId);
      const selected = currentSave.selectedBike === bikeId;
      const pricing = getBikePrice(entry.spec, currentSave);
      const canAfford = currentSave.coins >= pricing.price;

      entry.card.classList.toggle('is-owned', owned);
      entry.card.classList.toggle('is-selected', selected);
      entry.priceLine.textContent = '';
      entry.badge.classList.add('is-hidden');

      if (selected) {
        entry.badge.textContent = 'EQUIPPED';
        entry.badge.classList.remove('is-hidden');
        entry.priceLine.textContent = 'Ready to ride';
        entry.btn.textContent = 'Selected';
        entry.btn.disabled = true;
        entry.btn.className = 'kr-btn kr-btn--xs kr-btn--teal';
      } else if (owned) {
        entry.badge.textContent = 'OWNED';
        entry.badge.classList.remove('is-hidden');
        entry.priceLine.textContent = 'Owned';
        entry.btn.textContent = 'Select';
        entry.btn.disabled = false;
        entry.btn.className = 'kr-btn kr-btn--xs kr-btn--teal';
      } else {
        if (pricing.discounted) {
          entry.badge.textContent = 'L7 DEAL';
          entry.badge.classList.remove('is-hidden');
          const oldEl = createEl('s', 'kr-old-price', { text: formatINR(pricing.originalPrice) });
          const newEl = createEl('span', 'kr-deal-price', { text: ` ${formatINR(pricing.price)}` });
          entry.priceLine.append(oldEl, newEl);
        } else {
          entry.priceLine.textContent = formatINR(pricing.price);
        }
        entry.btn.textContent = `Buy ${formatINR(pricing.price)}`;
        entry.btn.disabled = !canAfford;
        entry.btn.className = canAfford
          ? 'kr-btn kr-btn--xs kr-btn--primary'
          : 'kr-btn kr-btn--xs kr-btn--slate';
      }
    }

    for (const [upId, entry] of upgradeCards.entries()) {
      const lv = currentSave.upgrades[upId] || 0;
      const cost = getUpgradeCost(lv);
      entry.pipEls.forEach((pip, idx) => {
        pip.classList.toggle('is-filled', idx < lv);
      });
      if (cost === null) {
        entry.btn.textContent = 'MAX';
        entry.btn.disabled = true;
        entry.btn.className = 'kr-btn kr-btn--xs kr-btn--teal';
      } else {
        const canAfford = currentSave.coins >= cost;
        entry.btn.textContent = `Buy ${formatINR(cost)}`;
        entry.btn.disabled = !canAfford;
        entry.btn.className = canAfford
          ? 'kr-btn kr-btn--xs kr-btn--primary'
          : 'kr-btn kr-btn--xs kr-btn--slate';
      }
    }
  }

  function syncPause(payload = {}) {
    const lvl = getLevelById(payload.levelId ?? lastSnapshot.missionId ?? selectedLevelId) || LEVELS[0];
    pauseMissionPill.textContent = `Mission ${lvl.id}: ${lvl.titleEn} · ${lvl.titleHi}`;
    syncQualityPicker(pauseQuality, currentSave.graphicsTier);
    syncSoundControls(currentSave.soundEnabled);
  }

  function syncChallan(payload = {}) {
    const fine = Number.isFinite(Number(payload.fine)) ? Math.max(0, Math.floor(Number(payload.fine))) : CHALLAN_FINE;
    const cash = Number.isFinite(Number(payload.remainingCash ?? payload.cash ?? payload.coins))
      ? Math.max(0, Math.floor(Number(payload.remainingCash ?? payload.cash ?? payload.coins)))
      : currentSave.coins;
    const totalChallans = Number.isFinite(Number(payload.totalChallans ?? payload.challanCount))
      ? Math.max(0, Math.floor(Number(payload.totalChallans ?? payload.challanCount)))
      : currentSave.totalChallans;
    const immunity = Number.isFinite(Number(payload.immunitySec)) ? Math.max(0, Number(payload.immunitySec)) : 4;

    ticketHeadline.textContent = `CHALLAN KATA: ${formatINR(fine)}!`;
    ticketHi.textContent = `चालान कटा: ${formatINR(fine)}!`;
    challanReasonVal.textContent = payload.reason || 'Traffic Violation / Police Pursuit';
    challanFineVal.textContent = `-${formatINR(fine)}`;
    challanCashVal.textContent = formatINR(cash);
    challanCountVal.textContent = String(totalChallans);
    ticketGrace.textContent = `${Math.round(immunity)}s Immunity Grace active after resuming · ${Math.round(immunity)} सेकंड सुरक्षा`;
  }

  function syncDeliveryDone(payload = {}) {
    const lvl = getLevelById(payload.levelId ?? lastSnapshot.missionId ?? selectedLevelId) || LEVELS[0];
    const stars = Number.isFinite(Number(payload.stars))
      ? Math.max(0, Math.min(3, Math.floor(Number(payload.stars))))
      : 1;
    const elapsed = Number(payload.timeSec ?? payload.elapsedSec ?? 0);
    const baseReward = Number(payload.baseReward ?? lvl.baseReward);
    const timeBonus = Number(payload.timeBonus ?? 0);
    const shortcutBonus = Number(payload.shortcutBonus ?? 0);
    const total = Number(
      payload.totalReward ?? payload.rewardCoins ?? (baseReward + timeBonus + shortcutBonus)
    );
    const streak = Number(payload.bestStreak ?? payload.streak ?? lastSnapshot.streak ?? 0);

    doneStarsMount.textContent = '';
    doneStarsMount.appendChild(makeStarsRow(stars, 'lg'));
    doneElapsed.textContent = `Time: ${elapsed > 0 ? `${elapsed.toFixed(1)}s` : '--'} / ${lvl.parTimeSec}s`;
    doneStreak.textContent = `Streak: x${Math.max(0, Math.floor(streak))}`;

    bdBase.textContent = formatINR(baseReward);
    bdTime.textContent = `+${formatINR(timeBonus)}`;
    bdShortcut.textContent = `+${formatINR(shortcutBonus)}`;
    bdTotal.textContent = formatINR(total);

    const hasNext = lvl.id < LEVELS.length;
    nextLevelBtn.classList.toggle('is-hidden', !hasNext);
    if (hasNext) {
      const nextLvl = getLevelById(lvl.id + 1);
      nextLevelBtn.disabled = false;
      nextLevelBtn.querySelector('span').textContent = nextLvl
        ? `Next: L${nextLvl.id}`
        : 'Next Mission';
    }
  }

  function syncShiftOver(payload = {}) {
    const lvl = getLevelById(payload.levelId ?? lastSnapshot.missionId ?? selectedLevelId) || LEVELS[0];
    const lengthM = Number(payload.lengthM ?? payload.totalLengthM ?? lvl.lengthM) || 1;
    const progress = clamp01(
      payload.progress !== undefined
        ? payload.progress
        : Number(payload.distanceM ?? 0) / lengthM
    );
    const distanceM = Math.round(Number(payload.distanceM ?? progress * lengthM));
    const pct = Math.round(progress * 100);

    shiftMissionLabel.textContent = `L${lvl.id} · ${lvl.titleEn} — ${lvl.titleHi}`;
    shiftDistText.textContent = `${distanceM}m / ${Math.round(lengthM)}m`;
    shiftPctText.textContent = `${pct}%`;
    shiftFill.style.width = `${pct}%`;
  }

  function syncMiniMapShortcuts(level) {
    const key = `map_lvl_${level?.id ?? 0}`;
    if (cache.get('map_lvl_key') === key) return;
    cache.set('map_lvl_key', key);
    miniShortcutsLayer.textContent = '';
    if (!level || !Array.isArray(level.shortcuts)) return;
    const totalChunks = Math.max(1, level.chunkSequence?.length || 10);
    for (const sc of level.shortcuts) {
      const pct = clamp01(sc.chunkIndex / totalChunks) * 100;
      const lane = createEl('span', `kr-minimap-cut kr-minimap-cut--${sc.side === 'left' ? 'left' : 'right'}`);
      lane.style.left = `${pct}%`;
      miniShortcutsLayer.appendChild(lane);
    }
  }

  function syncCountdown(payload = {}) {
    const lvl = getLevelById(payload.levelId ?? lastSnapshot.missionId ?? selectedLevelId) || LEVELS[0];
    countdownMissionTitle.textContent = `L${lvl.id} · ${lvl.titleEn} — ${lvl.titleHi}`;
    countdownRoute.textContent = `${lvl.pickupLabel} → ${lvl.dropLabel}`;
    const rawVal = payload.countdown ?? payload.countdownValue ?? payload.value ?? 3;
    const label = rawVal === 0 || String(rawVal).toUpperCase() === 'GO' ? 'GO!' : String(rawVal);
    if (cache.get('cd_label') !== label) {
      cache.set('cd_label', label);
      countdownNum.textContent = label;
      countdownNum.classList.toggle('is-go', label === 'GO!');
      countdownSub.textContent = label === 'GO!' ? 'चलो!' : 'तैयार!';
      countdownBurst.classList.remove('is-pop');
      void countdownBurst.offsetWidth;
      countdownBurst.classList.add('is-pop');
    }
  }

  function syncActiveScreen() {
    shell.setAttribute('data-screen', currentState);
    if (currentState !== STATES.PLAYING) {
      releaseAllTouchActions();
    }
    menuScreen.classList.toggle('is-visible', currentState === STATES.MENU);
    countdownScreen.classList.toggle('is-visible', currentState === STATES.COUNTDOWN);
    playHud.classList.toggle('is-visible', currentState === STATES.PLAYING);
    pausedScreen.classList.toggle('is-visible', currentState === STATES.PAUSED);
    challanScreen.classList.toggle('is-visible', currentState === STATES.CHALLAN_CAUGHT);
    deliveryScreen.classList.toggle('is-visible', currentState === STATES.DELIVERY_DONE);
    shiftOverScreen.classList.toggle('is-visible', currentState === STATES.SHIFT_OVER);
    garageScreen.classList.toggle('is-visible', currentState === STATES.GARAGE);
  }

  // =========================================================================
  // PUBLIC API
  // =========================================================================
  function render(snapshot = {}) {
    if (destroyed || !snapshot || typeof snapshot !== 'object') return;
    lastSnapshot = snapshot;

    if (typeof snapshot.soundEnabled === 'boolean' && snapshot.soundEnabled !== currentSave.soundEnabled) {
      currentSave.soundEnabled = snapshot.soundEnabled;
      syncSoundControls(currentSave.soundEnabled);
    }
    if (QUALITY_TIERS.includes(snapshot.graphicsTier) && snapshot.graphicsTier !== currentSave.graphicsTier) {
      currentSave.graphicsTier = snapshot.graphicsTier;
      syncQualityPicker(menuQuality, currentSave.graphicsTier);
      syncQualityPicker(pauseQuality, currentSave.graphicsTier);
    }

    if (currentState === STATES.COUNTDOWN) {
      syncCountdown({ ...currentPayload, ...snapshot });
      return;
    }

    if (currentState !== STATES.PLAYING) {
      return;
    }

    const lvl = getLevelById(snapshot.missionId ?? snapshot.levelId ?? selectedLevelId) || LEVELS[0];
    const timerSec = snapshot.timerSec ?? snapshot.timeLeft ?? snapshot.timeRemaining ?? lvl.parTimeSec;
    const cash = snapshot.cash ?? snapshot.coins ?? currentSave.coins;
    const rawSpeed = Number(snapshot.speedKmh ?? snapshot.speed ?? 0);
    const speedKmh = Number.isFinite(snapshot.speedKmh)
      ? Math.max(0, Math.round(rawSpeed))
      : Math.max(0, Math.round(rawSpeed <= 65 ? rawSpeed * 3.6 : rawSpeed));
    const nitro = clamp01(snapshot.nitro ?? snapshot.boostCharge ?? snapshot.boostEnergy ?? 1);
    const progress = clamp01(
      snapshot.progress !== undefined
        ? snapshot.progress
        : Number(snapshot.distanceM ?? 0) / (Number(snapshot.lengthM ?? lvl.lengthM) || 1)
    );
    const remM = Math.max(0, Math.round((1 - progress) * (snapshot.lengthM ?? lvl.lengthM)));
    const streak = Math.max(0, Math.floor(Number(snapshot.streak ?? snapshot.combo ?? 0)));
    const inShortcut = Boolean(snapshot.inShortcut);
    const policeChase = Boolean(snapshot.policeChase || Number(snapshot.wantedLevel ?? 0) > 0);
    const arrestProgress = clamp01(snapshot.arrestProgress ?? 0);
    const wantedSec = Number(snapshot.wantedTimer ?? snapshot.wantedRemainingSec ?? 0);
    const immunitySec = Number(snapshot.immunitySec ?? snapshot.challanImmunitySec ?? 0);

    setCachedText('timer_txt', timerText, formatClock(timerSec));
    setCachedClass('timer_warn', timerPill, 'is-warn', timerSec <= 25 && timerSec > 15);
    setCachedClass('timer_urgent', timerPill, 'is-urgent', timerSec <= 15);

    setCachedText('cash_txt', cashText, formatINR(cash));
    setCachedText('mission_tag', missionTag, `L${lvl.id} · ${lvl.titleEn}`);

    syncMiniMapShortcuts(lvl);
    setCachedStyle('bike_pos', miniBikeMarker, 'left', `${(progress * 100).toFixed(1)}%`);
    setCachedText('rem_dist', miniDistText, `${remM}m`);

    setCachedClass('wanted_vis', wantedBadge, 'is-hidden', !policeChase);
    if (policeChase) {
      setCachedText('wanted_t', wantedTimer, wantedSec > 0 ? `${Math.ceil(wantedSec)}s` : '');
      setCachedStyle('arrest_w', arrestFill, 'width', `${Math.round(arrestProgress * 100)}%`);
      setCachedClass('wanted_crit', wantedBadge, 'is-critical', arrestProgress > 0.65);
    }

    setCachedClass('imm_vis', immunityBadge, 'is-hidden', immunitySec <= 0.1);
    if (immunitySec > 0.1) {
      setCachedText('imm_txt', immunityBadge, `IMMUNE ${Math.ceil(immunitySec)}s`);
    }

    setCachedClass('cut_vis', shortcutBadge, 'is-hidden', !inShortcut);
    setCachedClass('streak_vis', streakBadge, 'is-hidden', streak < 1);
    if (streak >= 1) {
      setCachedText('streak_txt', streakMult, `x${streak}`);
    }

    setCachedText('speed_txt', speedNum, String(speedKmh));
    setCachedClass('speed_fast', speedBox, 'is-fast', speedKmh >= 95);
    setCachedStyle('nitro_w', nitroFill, 'width', `${Math.round(nitro * 100)}%`);
    setCachedClass('nitro_low', nitroFill, 'is-low', nitro < 0.2);

    if (isTouchMode) {
      setCachedAttr('boost_dis', btnBoost, 'aria-disabled', nitro < 0.05 ? 'true' : 'false');
    }
  }

  function setMode(isTouch) {
    if (destroyed) return;
    isTouchMode = Boolean(isTouch);
    if (!isTouchMode) {
      releaseAllTouchActions();
    }
    shell.setAttribute('data-input-mode', isTouchMode ? 'touch' : 'pc');
    menuDockHint.textContent = isTouchMode ? 'Tap a mission to select' : 'Click a mission to select';
  }

  function setState(fsmState, payload = {}) {
    if (destroyed) return;
    if (fsmState && Object.values(STATES).includes(fsmState)) {
      currentState = fsmState;
    }
    currentPayload = payload && typeof payload === 'object' ? payload : {};
    if (currentPayload.levelId && getLevelById(currentPayload.levelId)) {
      selectedLevelId = Number(currentPayload.levelId);
    }

    syncActiveScreen();

    switch (currentState) {
      case STATES.MENU:
        syncMenu();
        break;
      case STATES.COUNTDOWN:
        cache.delete('cd_label');
        syncCountdown(currentPayload);
        break;
      case STATES.PLAYING:
        syncSoundControls(currentSave.soundEnabled);
        render({ ...lastSnapshot, ...currentPayload });
        break;
      case STATES.PAUSED:
        syncPause(currentPayload);
        break;
      case STATES.CHALLAN_CAUGHT:
        syncChallan(currentPayload);
        break;
      case STATES.DELIVERY_DONE:
        syncDeliveryDone(currentPayload);
        break;
      case STATES.SHIFT_OVER:
        syncShiftOver(currentPayload);
        break;
      case STATES.GARAGE:
        syncGarage();
        break;
      default:
        break;
    }
  }

  function setSave(save) {
    if (destroyed) return;
    currentSave = normalizeSave(save);
    if (currentSave.selectedLevel <= currentSave.unlockedLevel) {
      selectedLevelId = currentSave.selectedLevel;
    } else {
      selectedLevelId = currentSave.unlockedLevel;
    }
    syncSoundControls(currentSave.soundEnabled);
    syncQualityPicker(menuQuality, currentSave.graphicsTier);
    syncQualityPicker(pauseQuality, currentSave.graphicsTier);
    if (currentState === STATES.MENU) syncMenu();
    if (currentState === STATES.GARAGE) syncGarage();
    if (currentState === STATES.PAUSED) syncPause(currentPayload);
  }

  function showToast(text, kind = 'info') {
    if (destroyed || !text) return;
    const safeKind = ['info', 'success', 'warning', 'danger', 'bonus'].includes(kind)
      ? kind
      : 'info';

    while (toastStack.children.length >= MAX_TOASTS) {
      const oldest = toastStack.firstElementChild;
      if (!oldest) break;
      const oldId = oldest.getAttribute('data-toast-id');
      if (oldId && activeToastTimers.has(oldId)) {
        clearTimeout(activeToastTimers.get(oldId));
        activeToastTimers.delete(oldId);
      }
      oldest.remove();
    }

    toastSeq += 1;
    const tid = String(toastSeq);
    const toast = createEl('div', `kr-toast kr-toast--${safeKind}`, {
      'data-toast-id': tid,
      'data-testid': 'toast-item',
      text: String(text),
    });
    toastStack.appendChild(toast);

    const timer = setTimeout(() => {
      toast.classList.add('is-leaving');
      const removeTimer = setTimeout(() => {
        activeToastTimers.delete(tid);
        toast.remove();
      }, 240);
      activeToastTimers.set(tid, removeTimer);
    }, TOAST_MS);
    activeToastTimers.set(tid, timer);
  }

  function showExitConfirm(show) {
    if (destroyed) return;
    exitConfirmVisible = Boolean(show);
    exitModal.classList.toggle('is-hidden', !exitConfirmVisible);
    if (exitConfirmVisible) {
      releaseAllTouchActions();
      exitCancelBtn.focus?.();
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    releaseAllTouchActions();
    for (const timer of activeToastTimers.values()) {
      clearTimeout(timer);
    }
    activeToastTimers.clear();
    for (const fn of cleanupFns) {
      fn();
    }
    cleanupFns.length = 0;
    cache.clear();
    shell.remove();
  }

  // Initial sync
  syncActiveScreen();
  syncMenu();

  return {
    render,
    setMode,
    setState,
    setSave,
    showToast,
    showExitConfirm,
    destroy,
  };
}
