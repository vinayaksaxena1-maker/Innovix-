"""Tier 3 — Cross-Feature Pairwise Combination E2E Tests (12 tests)."""

from __future__ import annotations

import math

from browser_helpers import (
    CHALLAN_FINE,
    LEVEL_SPECS,
    VIEWPORTS,
    BrowserSession,
    TestContext,
    TestSpec,
    assert_finite_bike,
    assert_no_fatal_errors,
    check_canvas_fills_viewport,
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
    seed_save,
    set_input_mode,
    set_quality,
    start_mission_from_menu,
    trigger_event,
    wait_for_fsm,
    wait_frames,
)


def t3_01_police_chase_plus_shortcut_los_break(ctx: TestContext) -> None:
    """Entering a tang gali shortcut while pursued breaks LOS or keeps chase state coherent."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "triggerPoliceChase")
        assert get_state(page).get("policeChase") is True
        trigger_event(page, "enterShortcut", optional=True)
        hold_key(page, "KeyW", duration_ms=1000)
        st = get_state(page)
        assert_finite_bike(st)
        assert st["fsmState"] == "PLAYING", f"Unexpected FSM after chase+shortcut: {st!r}"
        assert st.get("inShortcut") is True or st.get("policeChase") is False, (
            f"Expected shortcut entry or police LOS break: {st!r}"
        )
        assert_no_fatal_errors(s)


def t3_02_horn_plus_animal_sidestep_while_moving(ctx: TestContext) -> None:
    """Honking while riding toward a spawned cow/dog increases lateral separation."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        trigger_event(page, "spawnAnimalAhead")
        wait_frames(page, 4)
        s0 = get_state(page)
        animals0 = s0.get("nearbyAnimals") or []
        assert len(animals0) >= 1, f"spawnAnimalAhead did not populate nearbyAnimals: {s0!r}"
        bike0 = assert_finite_bike(s0)
        init_lat = abs(float(animals0[0].get("x", 0)) - bike0["x"])
        h0 = int(s0.get("hornPulseCount", 0))
        page.keyboard.down("KeyW")
        try:
            press_and_release(page, "KeyH", hold_ms=120)
            page.wait_for_timeout(1600)
        finally:
            page.keyboard.up("KeyW")
        s1 = get_state(page)
        assert int(s1.get("hornPulseCount", 0)) > h0, f"Horn count did not increase while riding: {h0} -> {s1!r}"
        animals1 = s1.get("nearbyAnimals") or []
        if animals1:
            bike1 = assert_finite_bike(s1)
            new_lat = abs(float(animals1[0].get("x", 0)) - bike1["x"])
            assert new_lat > init_lat or abs(float(animals1[0].get("x", 0)) - float(animals0[0].get("x", 0))) > 0.2, (
                f"Animal did not side-step after horn: before={animals0[0]!r}, after={animals1[0]!r}"
            )
        assert_no_fatal_errors(s)


def t3_03_horn_plus_speed_bump_movement(ctx: TestContext) -> None:
    """Rapid horn presses while accelerating across road stay grounded & bounded."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        page.keyboard.down("KeyW")
        try:
            for _ in range(5):
                press_and_release(page, "KeyH", hold_ms=70)
                page.wait_for_timeout(200)
                assert_finite_bike(get_state(page), min_y=-2.0, max_y=12.0)
        finally:
            page.keyboard.up("KeyW")
        assert_no_fatal_errors(s)


def t3_04_shortcut_plus_delivery_completion(ctx: TestContext) -> None:
    """Entering a shortcut before finishing delivery awards shortcut bonus, cash, score, and preserves near-miss streak invariants."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=0, bestStreak=0))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, level_id=1, wait_playing=True)
        before = get_state(page)
        trigger_event(page, "enterShortcut")
        after_sc = get_state(page)
        assert after_sc.get("shortcutTaken") is True, f"Expected shortcutTaken=True after enterShortcut: {after_sc!r}"
        assert int(after_sc.get("shortcutsTaken", 0)) >= int(before.get("shortcutsTaken", 0)) + 1, (
            f"shortcutsTaken did not increment: before={before}, after_sc={after_sc}"
        )
        assert float(after_sc["cash"]) >= float(before["cash"]) + 100, (
            f"Expected Level 1 shortcut bonus (>=₹100): before={before['cash']}, after_sc={after_sc['cash']}"
        )
        assert int(after_sc.get("score", 0)) > int(before.get("score", 0)), (
            f"Expected score to increase on shortcut entry: before={before}, after_sc={after_sc}"
        )
        trigger_event(page, "completeDelivery")
        wait_for_fsm(page, "DELIVERY_DONE", timeout_ms=8000)
        st = get_state(page)
        assert st.get("shortcutTaken") is True and int(st.get("shortcutsTaken", 0)) >= 1, (
            f"Shortcut count lost on DELIVERY_DONE: {st!r}"
        )
        assert float(st["cash"]) >= float(after_sc["cash"]) + LEVEL_SPECS[0]["reward"], (
            f"Expected delivery reward (>=₹{LEVEL_SPECS[0]['reward']}) on top of shortcut bonus: "
            f"after_sc={after_sc['cash']}, st={st['cash']}"
        )
        assert float(st["cash"]) >= LEVEL_SPECS[0]["reward"] + 100, (
            f"Expected >= L1 reward + shortcut bonus cash: {st!r}"
        )
        assert int(st.get("score", 0)) > int(after_sc.get("score", 0)), (
            f"Expected delivery score to increase over shortcut score: after_sc={after_sc}, st={st}"
        )
        # In gameplay.js, streak/bestStreak track near-miss combos only (not shortcuts or deliveries).
        end_streak = int(st.get("streak", 0))
        end_best_streak = int(st.get("bestStreak", 0))
        assert end_streak >= 0 and end_best_streak >= end_streak, (
            f"Inconsistent near-miss streak state: streak={end_streak}, bestStreak={end_best_streak}"
        )
        assert end_streak == int(after_sc.get("streak", 0)), (
            f"enterShortcut/completeDelivery unexpectedly altered near-miss streak: after_sc={after_sc}, st={st}"
        )
        assert end_best_streak == int(after_sc.get("bestStreak", 0)), (
            f"enterShortcut/completeDelivery unexpectedly altered near-miss bestStreak: after_sc={after_sc}, st={st}"
        )
        assert_no_fatal_errors(s)


def t3_05_challan_cooldown_prevents_instant_double_challan(ctx: TestContext) -> None:
    """Anti-soft-lock 4s cooldown prevents immediate double ₹500 challan after dismissal."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=1500))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        cash0 = float(get_state(page)["cash"])
        trigger_event(page, "triggerPoliceChase")
        trigger_event(page, "fillArrest")
        wait_for_fsm(page, "CHALLAN_CAUGHT", timeout_ms=8000)
        assert float(get_state(page)["cash"]) == cash0 - CHALLAN_FINE
        clicked = click_semantic(
            page,
            [r"continue|ok|pay|dismiss|resume|ride|आगे|जारी|ठीक"],
            required=False,
            timeout_ms=2500,
        )
        if not clicked:
            page.keyboard.press("Enter")
        wait_for_fsm(page, "PLAYING", timeout_ms=8000)
        # Immediately attempt another arrest during the 4s cooldown window
        trigger_event(page, "hitBarricade")
        trigger_event(page, "fillArrest")
        wait_frames(page, 6)
        st_after = get_state(page)
        assert float(st_after["cash"]) == cash0 - CHALLAN_FINE, (
            f"Double challan charged inside 4s immunity window! Expected {cash0 - CHALLAN_FINE}, got {st_after['cash']}"
        )
        assert int(st_after.get("challanCount", 0)) == 1, f"challanCount jumped inside cooldown: {st_after!r}"
        assert_no_fatal_errors(s)


def t3_06_graphics_preset_switch_mid_run(ctx: TestContext) -> None:
    """Switching low -> medium -> high -> low mid-ride preserves FSM, position, and draw calls."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc", "tier": "low"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        hold_key(page, "KeyW", duration_ms=600)
        pos0 = assert_finite_bike(get_state(page))
        for tier in ("medium", "high", "low"):
            set_quality(page, tier, settle_frames=4)
            st = get_state(page)
            assert st["fsmState"] == "PLAYING", f"Preset {tier} broke FSM: {st!r}"
            pos = assert_finite_bike(st)
            assert math.hypot(pos["x"] - pos0["x"], pos["z"] - pos0["z"]) < 40.0
            assert get_perf(page)["drawCalls"] > 0
        assert_no_fatal_errors(s)


def t3_07_viewport_resize_mid_police_chase(ctx: TestContext) -> None:
    """Resizing 1280×720 -> 1920×810 -> 915×412 during police chase preserves HUD & canvas."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "triggerPoliceChase")
        assert get_state(page).get("policeChase") is True
        for key in ("pc_21x9", "mobile_915", "pc_16x9"):
            page.set_viewport_size(VIEWPORTS[key])
            wait_frames(page, 4)
            check_canvas_fills_viewport(page)
            hud = measure_hud_coverage_and_clipping(page)
            assert hud["clippedCount"] == 0, f"HUD clipped during chase resize to {key}: {hud['clipped']!r}"
        assert get_state(page).get("policeChase") is True
        assert_no_fatal_errors(s)


def t3_08_touch_mode_toggle_with_pause_resume(ctx: TestContext) -> None:
    """Toggling pc -> touch -> pause -> resume -> pc keeps HUD controls & FSM consistent."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        set_input_mode(page, "touch")
        assert count_visible_touch_controls(page) >= 2
        page.keyboard.press("Escape")
        wait_for_fsm(page, "PAUSED", timeout_ms=5000)
        clicked = click_semantic(page, [r"resume|continue|जारी"], required=False, timeout_ms=2000)
        if not clicked:
            page.keyboard.press("Escape")
        wait_for_fsm(page, "PLAYING", timeout_ms=5000)
        set_input_mode(page, "pc")
        assert count_visible_touch_controls(page) == 0
        assert_no_fatal_errors(s)


def t3_09_garage_upgrade_plus_mission_launch_physics(ctx: TestContext) -> None:
    """Upgraded engine save (L3) launches Level 1 smoothly with higher or equal top speed."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        # Baseline L0 speed
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(upgrades={"engine": 0, "nitro": 0, "brakes": 0, "horn": 0}))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        hold_key(page, "KeyW", duration_ms=1000)
        base_speed = assert_finite_bike(get_state(page))["speed"]

        # Upgraded L3 engine speed
        seed_save(page, default_save_payload(upgrades={"engine": 3, "nitro": 2, "brakes": 1, "horn": 1}))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        hold_key(page, "KeyW", duration_ms=1000)
        upg_speed = assert_finite_bike(get_state(page))["speed"]

        assert upg_speed >= base_speed * 0.95, (
            f"Upgraded L3 engine regressed speed noticeably: base={base_speed:.2f}, upgraded={upg_speed:.2f}"
        )
        assert_no_fatal_errors(s)


def t3_10_audio_mute_plus_horn_and_challan(ctx: TestContext) -> None:
    """Running horn, police chase, and challan while muted produces zero Web Audio errors."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(soundEnabled=False, coins=600))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        press_and_release(page, "KeyH", hold_ms=100)
        trigger_event(page, "triggerPoliceChase")
        trigger_event(page, "fillArrest")
        wait_for_fsm(page, "CHALLAN_CAUGHT", timeout_ms=8000)
        assert_no_fatal_errors(s)


def t3_11_pc_mouse_plus_keyboard_menu_garage_play(ctx: TestContext) -> None:
    """Mixed PC mouse click (Garage) -> Escape (Menu) -> Enter (Play) works seamlessly."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        click_semantic(page, [r"garage|गैराज"], required=True)
        wait_for_fsm(page, "GARAGE", timeout_ms=5000)
        page.keyboard.press("Escape")
        wait_for_fsm(page, "MENU", timeout_ms=5000)
        page.keyboard.press("Enter")
        wait_for_fsm(page, "PLAYING", timeout_ms=12000)
        hold_keys(page, ["KeyW", "KeyD"], duration_ms=500)
        assert_finite_bike(get_state(page))
        assert_no_fatal_errors(s)


def t3_12_police_chase_plus_delivery_completion_clears_chase(ctx: TestContext) -> None:
    """Completing delivery during an active police chase transitions cleanly and clears chase."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "triggerPoliceChase")
        assert get_state(page).get("policeChase") is True
        trigger_event(page, "completeDelivery")
        wait_for_fsm(page, "DELIVERY_DONE", timeout_ms=8000)
        st = get_state(page)
        assert st.get("policeChase") is False, f"policeChase stayed active on DELIVERY_DONE: {st!r}"
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

def get_tests() -> list[TestSpec]:
    return [
        TestSpec("T3-01", 3, "Pairwise", "Police chase + tang gali shortcut LOS break", t3_01_police_chase_plus_shortcut_los_break),
        TestSpec("T3-02", 3, "Pairwise", "Horn + animal sidestep while moving", t3_02_horn_plus_animal_sidestep_while_moving),
        TestSpec("T3-03", 3, "Pairwise", "Horn spam during bumpy road travel", t3_03_horn_plus_speed_bump_movement),
        TestSpec("T3-04", 3, "Pairwise", "Shortcut + delivery completion bonus, cash, score & streak invariants", t3_04_shortcut_plus_delivery_completion),
        TestSpec("T3-05", 3, "Pairwise", "Challan 4s cooldown prevents double-₹500 deduction", t3_05_challan_cooldown_prevents_instant_double_challan),
        TestSpec("T3-06", 3, "Pairwise", "Graphics preset switch mid-run preserves bike state", t3_06_graphics_preset_switch_mid_run),
        TestSpec("T3-07", 3, "Pairwise", "Viewport resize mid-police chase stays clipped-free", t3_07_viewport_resize_mid_police_chase),
        TestSpec("T3-08", 3, "Pairwise", "Touch mode toggle + pause/resume consistency", t3_08_touch_mode_toggle_with_pause_resume),
        TestSpec("T3-09", 3, "Pairwise", "Garage engine upgrade + Level 1 launch physics", t3_09_garage_upgrade_plus_mission_launch_physics),
        TestSpec("T3-10", 3, "Pairwise", "Audio mute + horn & challan events zero errors", t3_10_audio_mute_plus_horn_and_challan),
        TestSpec("T3-11", 3, "Pairwise", "Mixed PC mouse & keyboard Menu->Garage->Play", t3_11_pc_mouse_plus_keyboard_menu_garage_play),
        TestSpec("T3-12", 3, "Pairwise", "Police chase + delivery clears chase cleanly", t3_12_police_chase_plus_delivery_completion_clears_chase),
    ]
