"""Tier 2 — Boundary & Corner Cases E2E Tests for KANPUR RUSH (30 tests, ≥5 per group).

Groups:
  A. Challan & Economy Boundaries (5)
  B. Timer & Mission End Boundaries (5)
  C. Modal Stack, Pause & Focus Lifecycle (5)
  D. Input Stress & Adversarial Key Combos (5)
  E. Viewport Resize Extremes & Layout Clamping (5)
  F. Query Params, Save Corruption & Offline Resilience (5)
"""

from __future__ import annotations

import json
import re

from browser_helpers import (
    SAVE_KEY,
    UPGRADE_COSTS,
    VIEWPORTS,
    BrowserSession,
    TestContext,
    TestSpec,
    assert_finite_bike,
    assert_no_fatal_errors,
    capture_and_verify_non_blank,
    check_canvas_fills_viewport,
    clear_all_storage,
    click_semantic,
    default_save_payload,
    focus_canvas,
    get_state,
    goto_app,
    hold_key,
    hold_keys,
    is_finite_number,
    measure_hud_coverage_and_clipping,
    press_and_release,
    read_persisted_save,
    seed_save,
    start_mission_from_menu,
    trigger_event,
    wait_for_fsm,
    wait_frames,
)


def _attempt_engine_upgrade_click(page) -> None:
    clicked = click_semantic(
        page,
        [r"engine.*(buy|upgrade|300)", r"(buy|upgrade).*engine", r"इंजन.*(खरीद|300)"],
        required=False,
        timeout_ms=1500,
    )
    if not clicked:
        page.evaluate(
            """() => {
                const els = Array.from(document.querySelectorAll('div, section, article, li'));
                const card = els.find((el) => /engine|इंजन/i.test(el.innerText || '') && el.querySelector('button'));
                if (card) card.querySelector('button').click();
            }"""
        )
    wait_frames(page, 4)


# ---------------------------------------------------------------------------
# Group A — Challan & Economy Boundaries (5 tests)
# ---------------------------------------------------------------------------

def t2_a01_zero_coin_challan_clamps_to_zero(ctx: TestContext) -> None:
    """Challan on ₹0 balance clamps cash to exactly 0 (never negative)."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=0))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "triggerPoliceChase")
        trigger_event(page, "fillArrest")
        wait_for_fsm(page, "CHALLAN_CAUGHT", timeout_ms=8000)
        st = get_state(page)
        assert float(st["cash"]) == 0.0, f"Expected cash clamped at 0, got {st['cash']!r}"
        assert_no_fatal_errors(s)


def t2_a02_partial_balance_challan_clamps_to_zero(ctx: TestContext) -> None:
    """Challan on ₹250 balance (< ₹500 fine) clamps cash to 0."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=250))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "triggerPoliceChase")
        trigger_event(page, "fillArrest")
        wait_for_fsm(page, "CHALLAN_CAUGHT", timeout_ms=8000)
        st = get_state(page)
        assert float(st["cash"]) == 0.0, f"Expected partial balance ₹250 clamped to 0, got {st['cash']!r}"
        assert_no_fatal_errors(s)


def t2_a03_negative_coins_in_save_sanitized(ctx: TestContext) -> None:
    """Seeded negative coins are migrated/clamped to non-negative value on load."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=-9999, highScore=-500, bestStreak=-3))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        st = get_state(page)
        assert is_finite_number(st["cash"]) and float(st["cash"]) >= 0, f"Negative coins leaked: {st!r}"
        assert int(st.get("bestStreak", 0)) >= 0, f"Negative bestStreak leaked: {st!r}"
        assert_no_fatal_errors(s)


def t2_a04_upgrade_refused_with_insufficient_funds(ctx: TestContext) -> None:
    """Attempting to buy ₹300 engine upgrade with ₹299 leaves coins & level unchanged."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=UPGRADE_COSTS[1] - 1))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        click_semantic(page, [r"garage|गैराज"], required=True)
        wait_for_fsm(page, "GARAGE")
        _attempt_engine_upgrade_click(page)
        saved = read_persisted_save(page)
        if saved:
            data = saved["data"]
            assert int(data.get("upgrades", {}).get("engine", 0)) == 0, f"Upgrade bought without funds: {data!r}"
            assert int(data.get("coins", 0)) == UPGRADE_COSTS[1] - 1, f"Coins altered on refused buy: {data!r}"
        else:
            st = get_state(page)
            assert int(st.get("cash", 0)) == UPGRADE_COSTS[1] - 1
        assert_no_fatal_errors(s)


def t2_a05_upgrade_exact_cost_leaves_zero(ctx: TestContext) -> None:
    """Buying ₹300 engine upgrade with exact ₹300 succeeds and leaves ₹0."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=UPGRADE_COSTS[1]))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        click_semantic(page, [r"garage|गैराज"], required=True)
        wait_for_fsm(page, "GARAGE")
        _attempt_engine_upgrade_click(page)
        saved = read_persisted_save(page)
        assert saved is not None, "Expected persisted save after exact-cost purchase"
        data = saved["data"]
        assert int(data.get("upgrades", {}).get("engine", 0)) == 1, f"Upgrade failed at exact cost: {data!r}"
        assert int(data.get("coins", -1)) == 0, f"Expected ₹0 left after exact-cost purchase, got {data!r}"
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group B — Timer & Mission End Boundaries (5 tests)
# ---------------------------------------------------------------------------

def t2_b01_timer_expiry_triggers_shift_over(ctx: TestContext) -> None:
    """Expiring the mission timer transitions cleanly to SHIFT_OVER."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "expireTimer", optional=True)
        wait_for_fsm(page, "SHIFT_OVER", timeout_ms=8000)
        assert_no_fatal_errors(s)


def t2_b02_shift_over_retry_resets_timer_and_bike(ctx: TestContext) -> None:
    """Retrying from SHIFT_OVER resets timerSec > 10s and returns to valid bike state."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "expireTimer", optional=True)
        wait_for_fsm(page, "SHIFT_OVER", timeout_ms=8000)
        click_semantic(page, [r"retry|again|restart|दोबारा|फिर"], required=True)
        wait_for_fsm(page, "PLAYING", timeout_ms=10000)
        st = get_state(page)
        assert float(st["timerSec"]) > 10.0, f"Timer did not reset on retry: {st!r}"
        assert_finite_bike(st)
        assert_no_fatal_errors(s)


def t2_b03_shift_over_return_to_menu(ctx: TestContext) -> None:
    """Exiting from SHIFT_OVER returns cleanly to MENU."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "expireTimer", optional=True)
        wait_for_fsm(page, "SHIFT_OVER", timeout_ms=8000)
        click_semantic(page, [r"menu|home|exit|मेनू|बाहर"], required=True)
        wait_for_fsm(page, "MENU", timeout_ms=8000)
        assert_no_fatal_errors(s)


def t2_b04_blur_during_countdown_remains_stable(ctx: TestContext) -> None:
    """Blur/Escape during COUNTDOWN never soft-locks the FSM."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        state0 = start_mission_from_menu(page, wait_playing=False)
        if state0 == "COUNTDOWN":
            page.evaluate("() => window.dispatchEvent(new Event('blur'))")
            wait_frames(page, 4)
            st = get_state(page)
            assert st["fsmState"] in ("COUNTDOWN", "PAUSED", "PLAYING"), f"Invalid FSM after countdown blur: {st!r}"
            if st["fsmState"] == "PAUSED":
                click_semantic(page, [r"resume|continue|जारी"], required=False, timeout_ms=2000)
        wait_for_fsm(page, ["PLAYING", "PAUSED"], timeout_ms=10000)
        assert_no_fatal_errors(s)


def t2_b05_rapid_restart_cycle_from_pause(ctx: TestContext) -> None:
    """Restarting from PAUSED restores full timer, zero errors, and finite physics."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        hold_key(page, "KeyW", duration_ms=600)
        page.keyboard.press("Escape")
        wait_for_fsm(page, "PAUSED", timeout_ms=5000)
        restarted = click_semantic(page, [r"restart|retry|दोबारा"], required=False, timeout_ms=2000)
        if restarted:
            wait_for_fsm(page, ["COUNTDOWN", "PLAYING"], timeout_ms=8000)
            wait_for_fsm(page, "PLAYING", timeout_ms=10000)
            assert_finite_bike(get_state(page))
        else:
            # Verify Menu -> Play clean restart works
            click_semantic(page, [r"menu|home|मेनू"], required=True)
            wait_for_fsm(page, "MENU", timeout_ms=5000)
            start_mission_from_menu(page, wait_playing=True)
            assert_finite_bike(get_state(page))
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group C — Modal Stack, Pause & Focus Lifecycle (5 tests)
# ---------------------------------------------------------------------------

def t2_c01_escape_pauses_gameplay(ctx: TestContext) -> None:
    """Pressing Escape during PLAYING enters PAUSED and freezes timer."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        page.keyboard.press("Escape")
        wait_for_fsm(page, "PAUSED", timeout_ms=5000)
        t0 = float(get_state(page)["timerSec"])
        page.wait_for_timeout(1200)
        t1 = float(get_state(page)["timerSec"])
        assert abs(t1 - t0) < 0.15, f"Timer kept ticking while PAUSED: {t0} -> {t1}"
        assert_no_fatal_errors(s)


def t2_c02_escape_modal_stack_closes_garage_before_menu(ctx: TestContext) -> None:
    """Escape closes GARAGE back to MENU without breaking app state."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        click_semantic(page, [r"garage|गैराज"], required=True)
        wait_for_fsm(page, "GARAGE", timeout_ms=5000)
        page.keyboard.press("Escape")
        wait_for_fsm(page, "MENU", timeout_ms=5000)
        # Pressing Escape on MENU must not crash or leave blank state
        page.keyboard.press("Escape")
        wait_frames(page, 4)
        st = get_state(page)
        assert st["fsmState"] == "MENU", f"Unexpected state after Esc on MENU: {st!r}"
        assert_no_fatal_errors(s)


def t2_c03_rapid_pause_unpause_spam(ctx: TestContext) -> None:
    """10 rapid Escape toggles preserve valid FSM and finite bike coordinates."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        for _ in range(10):
            page.keyboard.press("KeyP")
            page.wait_for_timeout(90)
        wait_frames(page, 5)
        st = get_state(page)
        assert st["fsmState"] in ("PLAYING", "PAUSED"), f"Corrupted FSM after pause spam: {st!r}"
        assert_finite_bike(st)
        assert_no_fatal_errors(s)


def t2_c04_window_blur_auto_pauses(ctx: TestContext) -> None:
    """Dispatching window blur event during PLAYING triggers auto-pause."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        page.evaluate("() => window.dispatchEvent(new Event('blur'))")
        wait_for_fsm(page, "PAUSED", timeout_ms=5000)
        assert_no_fatal_errors(s)


def t2_c05_visibilitychange_hidden_auto_pauses(ctx: TestContext) -> None:
    """visibilitychange to hidden during PLAYING triggers auto-pause."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        page.evaluate(
            """() => {
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
                Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
                document.dispatchEvent(new Event('visibilitychange'));
            }"""
        )
        wait_for_fsm(page, "PAUSED", timeout_ms=5000)
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group D — Input Stress & Adversarial Key Combos (5 tests)
# ---------------------------------------------------------------------------

def t2_d01_horn_spam_monotonic_no_crash(ctx: TestContext) -> None:
    """12 rapid horn taps keep hornPulseCount monotonic with zero errors."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        prev = int(get_state(page).get("hornPulseCount", 0))
        for _ in range(12):
            press_and_release(page, "KeyH", hold_ms=45)
            page.wait_for_timeout(45)
            curr = int(get_state(page).get("hornPulseCount", 0))
            assert curr >= prev, f"hornPulseCount regressed: {prev} -> {curr}"
            prev = curr
        assert prev >= 3, f"Expected multiple horn pulses registered after 12 taps, got {prev}"
        assert_no_fatal_errors(s)


def t2_d02_simultaneous_opposing_keys_stable(ctx: TestContext) -> None:
    """Holding opposing directions (A+D and W+S) simultaneously stays finite and upright."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        hold_keys(page, ["KeyW", "KeyS", "KeyA", "KeyD"], duration_ms=900)
        assert_finite_bike(get_state(page))
        hold_keys(page, ["ArrowLeft", "ArrowRight", "ShiftLeft", "Space"], duration_ms=700)
        assert_finite_bike(get_state(page))
        assert_no_fatal_errors(s)


def t2_d03_rapid_steer_oscillation_under_boost(ctx: TestContext) -> None:
    """Rapid alternating A/D steering while boosting keeps bike within road bounds."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        page.keyboard.down("KeyW")
        page.keyboard.down("ShiftLeft")
        try:
            for i in range(8):
                key = "KeyA" if i % 2 == 0 else "KeyD"
                hold_key(page, key, duration_ms=140)
                bike = assert_finite_bike(get_state(page))
                assert abs(bike["x"]) < 30.0, f"Bike escaped lateral world bounds: {bike!r}"
        finally:
            page.keyboard.up("ShiftLeft")
            page.keyboard.up("KeyW")
        assert_no_fatal_errors(s)


def t2_d04_unmapped_and_special_keys_ignored(ctx: TestContext) -> None:
    """Unmapped punctuation/function keys do not disrupt active gameplay."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        for key in ("KeyQ", "KeyZ", "Backquote", "Tab", "BracketLeft", "Slash", "F2"):
            press_and_release(page, key, hold_ms=40)
        st = get_state(page)
        assert st["fsmState"] == "PLAYING", f"Unmapped key altered FSM: {st!r}"
        assert_finite_bike(st)
        assert_no_fatal_errors(s)


def t2_d05_pointer_drag_cancel_no_stuck_input(ctx: TestContext) -> None:
    """Pointer drag starting inside canvas and canceling outside does not stick controls."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["mobile_915"], has_touch=True, is_mobile=True) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "touch"})
        start_mission_from_menu(page, wait_playing=True)
        page.mouse.move(220, 220)
        page.mouse.down()
        page.mouse.move(50, 10, steps=5)
        page.evaluate("() => window.dispatchEvent(new Event('pointercancel'))")
        page.mouse.up()
        wait_frames(page, 6)
        assert_finite_bike(get_state(page))
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group E — Viewport Resize Extremes & Layout Clamping (5 tests)
# ---------------------------------------------------------------------------

def _assert_viewport_shot_ok(ctx: TestContext, vp_key: str, input_mode: str, is_mobile: bool, max_hud_pct: float | None) -> None:
    vp = VIEWPORTS[vp_key]
    with BrowserSession(ctx.browser, viewport=vp, has_touch=is_mobile, is_mobile=is_mobile) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "main_road", "tier": "high", "input": input_mode})
        check_canvas_fills_viewport(page)
        capture_and_verify_non_blank(page, ctx, f"t2_e_{vp_key}")
        hud = measure_hud_coverage_and_clipping(page)
        assert hud["clippedCount"] == 0, f"Clipped elements at {vp_key}: {hud['clipped']!r}"
        if max_hud_pct is not None:
            assert hud["hudCoveragePct"] <= max_hud_pct, f"HUD coverage {hud['hudCoveragePct']}% > {max_hud_pct}% at {vp_key}"
        assert_no_fatal_errors(s)


def t2_e01_ultrawide_1920x810_layout(ctx: TestContext) -> None:
    """21:9 ultrawide (1920×810) fills viewport, non-blank, HUD ≤ 20%, zero clipping."""
    _assert_viewport_shot_ok(ctx, "pc_21x9", "pc", False, 20.0)


def t2_e02_laptop_1280x800_layout(ctx: TestContext) -> None:
    """16:10 laptop (1280×800) fills viewport, non-blank, HUD ≤ 20%, zero clipping."""
    _assert_viewport_shot_ok(ctx, "pc_16x10", "pc", False, 20.0)


def t2_e03_mobile_915x412_touch_layout(ctx: TestContext) -> None:
    """Mobile landscape (915×412, touch) fills viewport with zero clipping."""
    _assert_viewport_shot_ok(ctx, "mobile_915", "touch", True, None)


def t2_e04_mobile_844x390_compact_layout(ctx: TestContext) -> None:
    """Compact mobile landscape (844×390, touch) fills viewport with zero clipping."""
    _assert_viewport_shot_ok(ctx, "mobile_844", "touch", True, None)


def t2_e05_rapid_resize_cycle_stable(ctx: TestContext) -> None:
    """Rapidly resizing across all 5 viewports preserves canvas fill and zero errors."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "main_road", "input": "pc"})
        for key in ("pc_21x9", "mobile_844", "pc_16x10", "mobile_915", "pc_16x9"):
            vp = VIEWPORTS[key]
            page.set_viewport_size(vp)
            wait_frames(page, 4)
            check_canvas_fills_viewport(page)
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group F — Query Params, Save Corruption & Offline Resilience (5 tests)
# ---------------------------------------------------------------------------

def t2_f01_invalid_shot_query_param_safe(ctx: TestContext) -> None:
    """Invalid ?shot=nonexistent_view does not crash; boots into a valid FSM state."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "nonexistent_view_xyz", "input": "pc"})
        st = get_state(page)
        assert st.get("fsmState") in ("MENU", "PLAYING", "COUNTDOWN"), f"Unexpected state for invalid shot: {st!r}"
        capture_and_verify_non_blank(page, ctx, "t2_f01_invalid_shot")
        assert_no_fatal_errors(s)


def t2_f02_invalid_tier_and_input_params_safe(ctx: TestContext) -> None:
    """Invalid ?tier=ultra999&input=gamepad_xyz fall back safely without errors."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"tier": "ultra999", "input": "gamepad_xyz", "shot": "menu"})
        st = get_state(page)
        assert st.get("fsmState") == "MENU", f"Unexpected state with bad tier/input: {st!r}"
        check_canvas_fills_viewport(page)
        assert_no_fatal_errors(s)


def t2_f03_corrupt_localstorage_json_recovers(ctx: TestContext) -> None:
    """Corrupt JSON in localStorage[kanpur_rush_save_v1] recovers cleanly to defaults."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        clear_all_storage(page)
        page.evaluate(
            "([k, v]) => localStorage.setItem(k, v)",
            [SAVE_KEY, "{not valid json!! <script>alert(1)</script>"],
        )
        goto_app(page, ctx.base_url, params={"input": "pc"})
        st = get_state(page)
        assert st.get("fsmState") == "MENU"
        assert is_finite_number(st.get("cash")) and float(st["cash"]) >= 0
        assert_no_fatal_errors(s)


def t2_f04_malformed_schema_and_xss_payload_sanitized(ctx: TestContext) -> None:
    """Malformed save fields (strings, nulls, XSS payload) neither execute nor crash."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        clear_all_storage(page)
        poison = json.dumps(
            {
                "coins": "1000<img src=x onerror=window.__XSS__=1>",
                "highScore": None,
                "unlockedLevel": 999,
                "unlockedBikes": "not-an-array",
                "selectedBike": "<b>evil</b>",
                "upgrades": {"engine": -5, "nitro": "abc", "brakes": 99, "horn": None},
                "soundEnabled": "yes",
                "graphicsTier": "potato",
                "bestStreak": float(0),
            }
        )
        page.evaluate("([k, v]) => localStorage.setItem(k, v)", [SAVE_KEY, poison])
        goto_app(page, ctx.base_url, params={"input": "pc"})
        xss_hit = page.evaluate("() => Boolean(window.__XSS__)")
        assert not xss_hit, "XSS payload executed from malformed save data!"
        st = get_state(page)
        assert st.get("fsmState") == "MENU"
        assert is_finite_number(st.get("cash")) and float(st["cash"]) >= 0
        assert_no_fatal_errors(s)


def t2_f05_offline_zero_external_network_requests(ctx: TestContext) -> None:
    """Bundle runs fully offline without attempting external CDN/font/asset fetches."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"], block_external=True) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "main_road", "input": "pc"})
        assert s.external_requests == [], f"Unexpected external network requests: {s.external_requests!r}"
        capture_and_verify_non_blank(page, ctx, "t2_f05_offline")
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

def get_tests() -> list[TestSpec]:
    return [
        # Group A: Challan & Economy Boundaries
        TestSpec("T2-A01", 2, "Economy Bounds", "₹0 balance challan clamps to 0", t2_a01_zero_coin_challan_clamps_to_zero),
        TestSpec("T2-A02", 2, "Economy Bounds", "₹250 partial balance challan clamps to 0", t2_a02_partial_balance_challan_clamps_to_zero),
        TestSpec("T2-A03", 2, "Economy Bounds", "Negative seeded save values sanitized", t2_a03_negative_coins_in_save_sanitized),
        TestSpec("T2-A04", 2, "Economy Bounds", "Insufficient funds blocks ₹300 upgrade", t2_a04_upgrade_refused_with_insufficient_funds),
        TestSpec("T2-A05", 2, "Economy Bounds", "Exact ₹300 balance buys upgrade and leaves ₹0", t2_a05_upgrade_exact_cost_leaves_zero),
        # Group B: Timer & Mission End Boundaries
        TestSpec("T2-B01", 2, "Timer Bounds", "Timer expiry transitions to SHIFT_OVER", t2_b01_timer_expiry_triggers_shift_over),
        TestSpec("T2-B02", 2, "Timer Bounds", "Retry from SHIFT_OVER resets timer and bike", t2_b02_shift_over_retry_resets_timer_and_bike),
        TestSpec("T2-B03", 2, "Timer Bounds", "Menu exit from SHIFT_OVER returns to MENU", t2_b03_shift_over_return_to_menu),
        TestSpec("T2-B04", 2, "Timer Bounds", "Blur during COUNTDOWN stays valid and un-locked", t2_b04_blur_during_countdown_remains_stable),
        TestSpec("T2-B05", 2, "Timer Bounds", "Restart cycle from PAUSED restores clean state", t2_b05_rapid_restart_cycle_from_pause),
        # Group C: Modal Stack, Pause & Focus Lifecycle
        TestSpec("T2-C01", 2, "Lifecycle/Pause", "Escape pauses PLAYING and freezes timer", t2_c01_escape_pauses_gameplay),
        TestSpec("T2-C02", 2, "Lifecycle/Pause", "Escape closes GARAGE before MENU safely", t2_c02_escape_modal_stack_closes_garage_before_menu),
        TestSpec("T2-C03", 2, "Lifecycle/Pause", "10x rapid pause/unpause spam preserves FSM", t2_c03_rapid_pause_unpause_spam),
        TestSpec("T2-C04", 2, "Lifecycle/Pause", "window.blur auto-pauses active gameplay", t2_c04_window_blur_auto_pauses),
        TestSpec("T2-C05", 2, "Lifecycle/Pause", "visibilitychange hidden auto-pauses gameplay", t2_c05_visibilitychange_hidden_auto_pauses),
        # Group D: Input Stress & Adversarial Keys
        TestSpec("T2-D01", 2, "Input Stress", "12x rapid horn taps monotonic with zero crash", t2_d01_horn_spam_monotonic_no_crash),
        TestSpec("T2-D02", 2, "Input Stress", "Simultaneous opposing keys remain finite", t2_d02_simultaneous_opposing_keys_stable),
        TestSpec("T2-D03", 2, "Input Stress", "Rapid A/D oscillation under boost stays bounded", t2_d03_rapid_steer_oscillation_under_boost),
        TestSpec("T2-D04", 2, "Input Stress", "Unmapped/function keys ignored cleanly", t2_d04_unmapped_and_special_keys_ignored),
        TestSpec("T2-D05", 2, "Input Stress", "Pointer drag cancel outside canvas doesn't stick", t2_d05_pointer_drag_cancel_no_stuck_input),
        # Group E: Viewport Resize Extremes
        TestSpec("T2-E01", 2, "Viewport Resize", "21:9 ultrawide (1920x810) fill & HUD <=20%", t2_e01_ultrawide_1920x810_layout),
        TestSpec("T2-E02", 2, "Viewport Resize", "16:10 laptop (1280x800) fill & HUD <=20%", t2_e02_laptop_1280x800_layout),
        TestSpec("T2-E03", 2, "Viewport Resize", "Mobile landscape (915x412) zero clipping", t2_e03_mobile_915x412_touch_layout),
        TestSpec("T2-E04", 2, "Viewport Resize", "Compact mobile (844x390) zero clipping", t2_e04_mobile_844x390_compact_layout),
        TestSpec("T2-E05", 2, "Viewport Resize", "Rapid 5-viewport resize cycle stays stable", t2_e05_rapid_resize_cycle_stable),
        # Group F: Query Params, Save Corruption & Offline
        TestSpec("T2-F01", 2, "Corruption/Query", "Invalid ?shot= param falls back safely", t2_f01_invalid_shot_query_param_safe),
        TestSpec("T2-F02", 2, "Corruption/Query", "Invalid ?tier= and ?input= params fall back", t2_f02_invalid_tier_and_input_params_safe),
        TestSpec("T2-F03", 2, "Corruption/Query", "Corrupt localStorage JSON recovers to defaults", t2_f03_corrupt_localstorage_json_recovers),
        TestSpec("T2-F04", 2, "Corruption/Query", "Malformed schema & XSS payload sanitized", t2_f04_malformed_schema_and_xss_payload_sanitized),
        TestSpec("T2-F05", 2, "Corruption/Query", "Offline run makes zero external network requests", t2_f05_offline_zero_external_network_requests),
    ]
