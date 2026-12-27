"""Tier 4 — Real-World End-to-End Player Journey Scenarios (7 scenarios)."""

from __future__ import annotations

import math

from browser_helpers import (
    CHALLAN_FINE,
    LEVEL_SPECS,
    SHOT_NAMES,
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
    count_visible_touch_controls,
    default_save_payload,
    focus_canvas,
    get_perf,
    get_state,
    goto_app,
    hold_key,
    hold_keys,
    measure_hud_coverage_and_clipping,
    press_and_release,
    read_persisted_save,
    seed_save,
    start_mission_from_menu,
    trigger_event,
    wait_for_fsm,
    wait_frames,
)


def t4_01_pc_16x9_full_level1_run(ctx: TestContext) -> None:
    """Complete PC 16:9 Level 1 run: Menu -> Start -> Drive/Steer/Horn/Boost -> Pause/Resume -> Deliver."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc", "tier": "high"})
        clear_all_storage(page)
        goto_app(page, ctx.base_url, params={"input": "pc", "tier": "high"})
        assert get_state(page)["fsmState"] == "MENU"
        capture_and_verify_non_blank(page, ctx, "t4_01_menu")

        start_mission_from_menu(page, level_id=1, wait_playing=True)
        focus_canvas(page)
        b0 = assert_finite_bike(get_state(page))
        hold_key(page, "KeyW", duration_ms=700)
        hold_keys(page, ["KeyW", "KeyA"], duration_ms=450)
        trigger_event(page, "spawnAnimalAhead")
        press_and_release(page, "KeyH", hold_ms=110)
        hold_keys(page, ["KeyW", "ShiftLeft"], duration_ms=750)
        b1 = assert_finite_bike(get_state(page))
        assert math.hypot(b1["x"] - b0["x"], b1["z"] - b0["z"]) > 1.5, "Bike barely moved in full Level 1 ride"

        # Pause & resume mid-run
        page.keyboard.press("Escape")
        wait_for_fsm(page, "PAUSED", timeout_ms=5000)
        clicked = click_semantic(page, [r"resume|continue|जारी"], required=False, timeout_ms=2000)
        if not clicked:
            page.keyboard.press("Escape")
        wait_for_fsm(page, "PLAYING", timeout_ms=5000)

        # Complete delivery
        trigger_event(page, "completeDelivery")
        wait_for_fsm(page, "DELIVERY_DONE", timeout_ms=8000)
        st_end = get_state(page)
        assert float(st_end["cash"]) >= LEVEL_SPECS[0]["reward"]
        assert int(st_end.get("score", 0)) > 0, f"Expected positive delivery score, got {st_end!r}"
        # In gameplay.js, streak/bestStreak track near-miss combos (0+ during free driving).
        end_streak = int(st_end.get("streak", 0))
        end_best_streak = int(st_end.get("bestStreak", 0))
        assert end_streak >= 0 and end_best_streak >= end_streak, (
            f"Inconsistent near-miss streak state: streak={end_streak}, bestStreak={end_best_streak}"
        )
        capture_and_verify_non_blank(page, ctx, "t4_01_delivery_done")
        assert_no_fatal_errors(s)


def t4_02_pc_21x9_ultrawide_playthrough(ctx: TestContext) -> None:
    """PC 21:9 (1920×810) ultrawide: full canvas, HUD <=20%, active ride + police chase."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_21x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc", "tier": "high"})
        check_canvas_fills_viewport(page)
        start_mission_from_menu(page, level_id=1, wait_playing=True)
        focus_canvas(page)
        hold_key(page, "KeyW", duration_ms=800)
        trigger_event(page, "triggerPoliceChase")
        assert get_state(page).get("policeChase") is True
        assert count_visible_touch_controls(page) == 0
        hud = measure_hud_coverage_and_clipping(page)
        assert hud["clippedCount"] == 0, f"Ultrawide HUD clipped: {hud['clipped']!r}"
        assert hud["hudCoveragePct"] <= 20.0, f"Ultrawide HUD coverage {hud['hudCoveragePct']}% > 20%"
        capture_and_verify_non_blank(page, ctx, "t4_02_ultrawide_chase")
        assert_no_fatal_errors(s)


def t4_03_mobile_landscape_touch_journey(ctx: TestContext) -> None:
    """Mobile landscape 915×412 touch player journey with visible touch controls & zero clipping."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["mobile_915"], has_touch=True, is_mobile=True) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "touch", "tier": "medium"})
        check_canvas_fills_viewport(page)
        start_mission_from_menu(page, level_id=1, wait_playing=True)
        assert count_visible_touch_controls(page) >= 2, "Touch controls missing on mobile landscape"
        hud = measure_hud_coverage_and_clipping(page)
        assert hud["clippedCount"] == 0, f"Mobile landscape HUD clipped: {hud['clipped']!r}"
        capture_and_verify_non_blank(page, ctx, "t4_03_mobile_touch_playing")
        # Pause via UI button or Escape
        if not click_semantic(page, [r"pause|पॉज़|रोकें|❚❚"], required=False, timeout_ms=2000):
            page.keyboard.press("Escape")
        wait_for_fsm(page, "PAUSED", timeout_ms=5000)
        click_semantic(page, [r"resume|continue|जारी"], required=True)
        wait_for_fsm(page, "PLAYING", timeout_ms=5000)
        trigger_event(page, "completeDelivery")
        wait_for_fsm(page, "DELIVERY_DONE", timeout_ms=8000)
        capture_and_verify_non_blank(page, ctx, "t4_03_mobile_delivery_done")
        assert_no_fatal_errors(s)


def t4_04_multi_mission_unlock_reload_persistence(ctx: TestContext) -> None:
    """Completing Level 1 persists coins, highScore, totalDeliveries, Level 2 unlock, and bestStreak across reload."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        clear_all_storage(page)
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, level_id=1, wait_playing=True)
        trigger_event(page, "completeDelivery")
        wait_for_fsm(page, "DELIVERY_DONE", timeout_ms=8000)
        st_end = get_state(page)
        end_cash = float(st_end["cash"])
        end_score = int(st_end.get("score", 0))
        end_best_streak = int(st_end.get("bestStreak", 0))
        assert end_cash >= LEVEL_SPECS[0]["reward"]
        assert end_score > 0, f"Expected positive delivery score, got {st_end!r}"

        # Full reload simulating cold app restart
        page.reload(wait_until="domcontentloaded", timeout=60000)
        goto_app(page, ctx.base_url, params={"input": "pc"})
        saved = read_persisted_save(page)
        assert saved is not None, "Expected persisted save after reload"
        data = saved["data"]
        assert int(data.get("coins", 0)) >= LEVEL_SPECS[0]["reward"], f"Coins did not persist: {data!r}"
        assert int(data.get("unlockedLevel", 1)) >= 2, f"Level 2 unlock did not persist: {data!r}"
        assert int(data.get("totalDeliveries", 0)) >= 1, f"totalDeliveries did not persist: {data!r}"
        assert int(data.get("highScore", 0)) >= end_score, f"highScore did not persist: {data!r}"
        level1_result = data.get("levelResults", {}).get("1", {})
        assert level1_result.get("completed") is True and int(level1_result.get("stars", 0)) >= 1, (
            f"Level 1 completion/stars did not persist: {level1_result!r}"
        )
        # In gameplay.js, bestStreak tracks near-miss combos (0 for a bare completeDelivery).
        assert int(data.get("bestStreak", 0)) == end_best_streak, (
            f"bestStreak did not match run state ({end_best_streak}): {data!r}"
        )
        assert_no_fatal_errors(s)


def t4_05_police_arrest_challan_recovery_delivery(ctx: TestContext) -> None:
    """Player with ₹800 hits barricade -> chase -> ₹500 challan (₹300 left) -> recover -> deliver."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=800))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, level_id=1, wait_playing=True)
        assert float(get_state(page)["cash"]) == 800.0

        trigger_event(page, "hitBarricade")
        if not get_state(page).get("policeChase"):
            trigger_event(page, "triggerPoliceChase")
        assert get_state(page).get("policeChase") is True
        trigger_event(page, "fillArrest")
        wait_for_fsm(page, "CHALLAN_CAUGHT", timeout_ms=8000)
        assert float(get_state(page)["cash"]) == 800.0 - CHALLAN_FINE
        capture_and_verify_non_blank(page, ctx, "t4_05_challan")

        clicked = click_semantic(
            page,
            [r"continue|ok|pay|dismiss|resume|ride|आगे|जारी|ठीक"],
            required=False,
            timeout_ms=2500,
        )
        if not clicked:
            page.keyboard.press("Enter")
        wait_for_fsm(page, "PLAYING", timeout_ms=8000)
        hold_key(page, "KeyW", duration_ms=500)
        trigger_event(page, "completeDelivery")
        wait_for_fsm(page, "DELIVERY_DONE", timeout_ms=8000)
        final_cash = float(get_state(page)["cash"])
        assert final_cash >= (800.0 - CHALLAN_FINE + LEVEL_SPECS[0]["reward"]), (
            f"Final cash missing delivery reward after challan recovery: {final_cash}"
        )
        assert_no_fatal_errors(s)


def t4_06_garage_upgrade_purchase_and_persistence(ctx: TestContext) -> None:
    """Buy engine L1 (₹300) from ₹1,000 balance -> return -> reload -> verify ₹700 & L1 saved."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=1000))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        click_semantic(page, [r"garage|गैराज"], required=True)
        wait_for_fsm(page, "GARAGE", timeout_ms=6000)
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

        page.keyboard.press("Escape")
        wait_for_fsm(page, "MENU", timeout_ms=5000)
        page.reload(wait_until="domcontentloaded", timeout=60000)
        goto_app(page, ctx.base_url, params={"input": "pc"})
        saved = read_persisted_save(page)
        assert saved is not None, "Save disappeared across reload"
        data = saved["data"]
        assert int(data.get("coins", -1)) == 1000 - UPGRADE_COSTS[1], f"Coins wrong after reload: {data!r}"
        assert int(data.get("upgrades", {}).get("engine", 0)) >= 1, f"Engine upgrade lost after reload: {data!r}"
        assert_no_fatal_errors(s)


def t4_07_all_eight_shots_sanity_matrix(ctx: TestContext) -> None:
    """Smoke-verify all 8 ?shot= views render non-blank WebGL2 scenes with zero errors."""
    for shot in SHOT_NAMES:
        vp = VIEWPORTS["pc_21x9"] if shot == "widescreen" else VIEWPORTS["pc_16x9"]
        with BrowserSession(ctx.browser, viewport=vp) as s:
            page = s.page
            goto_app(page, ctx.base_url, params={"shot": shot, "tier": "high", "input": "pc"})
            check_canvas_fills_viewport(page)
            perf = get_perf(page)
            assert perf["drawCalls"] > 0, f"Shot {shot!r} rendered 0 draw calls: {perf!r}"
            capture_and_verify_non_blank(page, ctx, f"t4_07_shot_{shot}")
            hud = measure_hud_coverage_and_clipping(page)
            assert hud["clippedCount"] == 0, f"Shot {shot!r} has clipped HUD elements: {hud['clipped']!r}"
            assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

def get_tests() -> list[TestSpec]:
    return [
        TestSpec("T4-01", 4, "Scenarios", "PC 16:9 full Level 1 delivery journey", t4_01_pc_16x9_full_level1_run),
        TestSpec("T4-02", 4, "Scenarios", "PC 21:9 ultrawide playthrough & police chase", t4_02_pc_21x9_ultrawide_playthrough),
        TestSpec("T4-03", 4, "Scenarios", "Mobile landscape 915x412 touch journey", t4_03_mobile_landscape_touch_journey),
        TestSpec("T4-04", 4, "Scenarios", "Level 1 unlock & save persistence across reload", t4_04_multi_mission_unlock_reload_persistence),
        TestSpec("T4-05", 4, "Scenarios", "Police arrest -> ₹500 challan -> recovery -> delivery", t4_05_police_arrest_challan_recovery_delivery),
        TestSpec("T4-06", 4, "Scenarios", "Garage upgrade purchase persisted across reload", t4_06_garage_upgrade_purchase_and_persistence),
        TestSpec("T4-07", 4, "Scenarios", "All 8 ?shot= views multi-shot sanity matrix", t4_07_all_eight_shots_sanity_matrix),
    ]
