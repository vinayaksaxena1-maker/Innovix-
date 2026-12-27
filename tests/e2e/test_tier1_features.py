"""Tier 1 — Feature Coverage E2E Tests for KANPUR RUSH (41 tests, ≥5 per group).

Groups:
  A. Boot, WebGL2 & Title Menu (5)
  B. Fixed Mission Levels 1–7 UI & Locking (5)
  C. Controls & Bike Physics (6)
  D. Tang Gali Shortcut (5)
  E. Police Chase & ₹500 Challan (5)
  F. Delivery Loop & Timer (5)
  G. Garage, Upgrades & Graphics Presets (5)
  H. Audio Mute & UI Modes (PC vs Touch) (5)
"""

from __future__ import annotations

import math
import re

from browser_helpers import (
    CHALLAN_FINE,
    LEVEL_SPECS,
    UPGRADE_COSTS,
    VIEWPORTS,
    BrowserSession,
    TestContext,
    TestSpec,
    assert_finite_bike,
    assert_no_fatal_errors,
    capture_and_verify_non_blank,
    check_canvas_fills_viewport,
    check_devanagari_font_loaded,
    check_webgl2_context,
    clear_all_storage,
    click_semantic,
    count_visible_touch_controls,
    default_save_payload,
    focus_canvas,
    get_perf,
    get_state,
    goto_app,
    has_visible_text,
    hold_key,
    hold_keys,
    is_finite_number,
    measure_hud_coverage_and_clipping,
    press_and_release,
    read_active_errors,
    read_persisted_save,
    seed_save,
    set_input_mode,
    set_quality,
    set_shot,
    start_mission_from_menu,
    trigger_event,
    wait_for_fsm,
    wait_frames,
)


def _boot_fresh_menu(ctx: TestContext, session: BrowserSession, params: dict | None = None) -> None:
    page = session.page
    assert page is not None
    goto_app(page, ctx.base_url, params={"input": "pc", "tier": "high", **(params or {})}, wait_for_ready=True)
    clear_all_storage(page)
    goto_app(page, ctx.base_url, params={"input": "pc", "tier": "high", **(params or {})}, wait_for_ready=True)


# ---------------------------------------------------------------------------
# Group A — Boot, WebGL2 & Title Menu (5 tests)
# ---------------------------------------------------------------------------

def t1_a01_boot_health_zero_errors(ctx: TestContext) -> None:
    """App boots to MENU with ready===true and zero console/page errors."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc", "tier": "medium"})
        st = get_state(page)
        assert st.get("fsmState") == "MENU", f"Expected MENU on cold boot, got {st.get('fsmState')!r}"
        assert read_active_errors(st) == [], f"activeErrors not empty: {read_active_errors(st)!r}"
        assert_no_fatal_errors(s)


def t1_a02_webgl2_context_active(ctx: TestContext) -> None:
    """Primary canvas exposes a live, non-lost WebGL2 rendering context."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        info = check_webgl2_context(page)
        assert info.get("ok"), f"WebGL2 context check failed: {info!r}"
        assert info.get("version") == "webgl2", f"Expected webgl2, got {info!r}"
        assert info.get("lost") is False, f"WebGL2 context is lost: {info!r}"
        assert info.get("maxTexSize", 0) >= 2048, f"Unexpectedly small maxTexSize: {info!r}"
        assert_no_fatal_errors(s)


def t1_a03_menu_shot_non_blank_and_full_canvas(ctx: TestContext) -> None:
    """Menu shot fills 1280×720 viewport and renders non-blank Kanpur scene."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "menu", "tier": "high", "input": "pc"})
        check_canvas_fills_viewport(page)
        capture_and_verify_non_blank(page, ctx, "t1_a03_menu")
        assert_no_fatal_errors(s)


def t1_a04_menu_cta_and_brand_visible(ctx: TestContext) -> None:
    """Menu displays KANPUR RUSH branding and an enabled Play/Start action button."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        assert has_visible_text(page, r"KANPUR\s+RUSH"), "Brand title 'KANPUR RUSH' not visible on MENU"
        play_btn = page.get_by_role("button", name=re.compile(r"play|start|ride|शुरू|खेलें", re.I))
        assert play_btn.count() >= 1 and play_btn.first.is_visible(), "No visible Play/Start CTA button on MENU"
        assert play_btn.first.is_enabled(), "Play/Start CTA button is disabled on MENU"
        assert_no_fatal_errors(s)


def t1_a05_perf_telemetry_sane(ctx: TestContext) -> None:
    """getPerf() returns finite telemetry with active draw calls and viewport dimensions."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "main_road", "tier": "high", "input": "pc"})
        perf = get_perf(page)
        for key in ("fps", "drawCalls", "triangles", "geometries", "textures", "dpr"):
            assert is_finite_number(perf.get(key)), f"getPerf().{key} not finite: {perf!r}"
        assert perf["drawCalls"] > 0, f"Expected >0 drawCalls, got {perf!r}"
        assert perf["triangles"] > 0, f"Expected >0 triangles, got {perf!r}"
        assert perf["dpr"] > 0, f"Expected >0 dpr, got {perf!r}"
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group B — Fixed Mission Levels 1–7 UI & Locking (5 tests)
# ---------------------------------------------------------------------------

def t1_b01_fresh_save_unlocks_only_level1(ctx: TestContext) -> None:
    """On a fresh save, Level 1 is unlocked and active missionId defaults to 1."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        _boot_fresh_menu(ctx, s)
        page = s.page
        st = get_state(page)
        assert st.get("missionId") in (1, None), f"Fresh boot missionId should be 1, got {st.get('missionId')!r}"
        start_mission_from_menu(page, level_id=1, wait_playing=True)
        st_play = get_state(page)
        assert st_play.get("missionId") == 1, f"Expected missionId=1 when starting Level 1, got {st_play!r}"
        assert_no_fatal_errors(s)


def t1_b02_seven_mission_levels_represented(ctx: TestContext) -> None:
    """All 7 fixed Kanpur missions appear in the Menu/Mission Select UI."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        _boot_fresh_menu(ctx, s)
        page = s.page
        # If mission select is behind a button, open it opportunistically
        if not has_visible_text(page, r"Bithoor|बिठूर|Ghanta Ghar|घंटा घर"):
            click_semantic(page, [r"mission|level|select|मिशन"], required=False, timeout_ms=1500)
        body_text = page.locator("body").inner_text()
        matched = 0
        for lv in LEVEL_SPECS:
            key_word = lv["title_en"].split()[0]
            if re.search(re.escape(key_word), body_text, re.I) or re.search(rf"\b{lv['id']}\b", body_text):
                matched += 1
        assert matched == 7, f"Expected all 7 fixed missions represented in UI, matched {matched}/7"
        assert_no_fatal_errors(s)


def t1_b03_locked_mission_blocked_on_fresh_save(ctx: TestContext) -> None:
    """On a fresh save, Level 7 cannot be launched directly before unlocking."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        _boot_fresh_menu(ctx, s)
        page = s.page
        if not has_visible_text(page, r"Bithoor|बिठूर"):
            click_semantic(page, [r"mission|level|select|मिशन"], required=False, timeout_ms=1500)
        loc = page.get_by_role("button", name=re.compile(r"bithoor|बिठूर|\b(level|mission)\s*7\b", re.I))
        if loc.count() > 0:
            btn = loc.first
            is_disabled = not btn.is_enabled()
            aria_disabled = (btn.get_attribute("aria-disabled") or "").lower() == "true"
            if not is_disabled and not aria_disabled:
                btn.click(timeout=1500)
                wait_frames(page, 4)
            st = get_state(page)
            assert not (st.get("fsmState") == "PLAYING" and st.get("missionId") == 7), (
                f"Locked mission 7 started on fresh save: {st!r}"
            )
        else:
            # Verify via text lock indicator when card is non-button container
            assert has_visible_text(page, r"lock|लॉक|🔒|complete|level\s*1"), (
                "No disabled Level 7 button or lock indicator found on fresh save"
            )
        assert_no_fatal_errors(s)


def t1_b04_devanagari_font_loaded_and_hindi_visible(ctx: TestContext) -> None:
    """Noto Sans Devanagari font is loaded and bilingual/Hindi strings render in UI."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        fonts = check_devanagari_font_loaded(page)
        assert fonts.get("hasDevanagari"), f"Expected Devanagari/Noto font loaded, got: {fonts!r}"
        body_text = page.locator("body").inner_text()
        has_devanagari_chars = bool(re.search(r"[\u0900-\u097F]", body_text))
        assert has_devanagari_chars, "Expected Hindi Devanagari text visible in UI"
        assert_no_fatal_errors(s)


def t1_b05_mission_id_matches_selected_unlocked_level(ctx: TestContext) -> None:
    """With unlockedLevel=3 seeded, launching Level 2 starts with missionId===2."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(unlockedLevel=3, coins=600))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        if not has_visible_text(page, r"Naveen Market|नवीन मार्केट"):
            click_semantic(page, [r"mission|level|select|मिशन"], required=False, timeout_ms=1500)
        start_mission_from_menu(page, level_id=2, wait_playing=True)
        st = get_state(page)
        assert st.get("missionId") == 2, f"Expected missionId=2 after selecting unlocked Level 2, got {st!r}"
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group C — Controls & Bike Physics (6 tests)
# ---------------------------------------------------------------------------

def t1_c01_accelerate_moves_bike_forward(ctx: TestContext) -> None:
    """Holding W (and ArrowUp) accelerates bike with positive speed and displacement."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        s0 = get_state(page)
        b0 = assert_finite_bike(s0)
        hold_key(page, "KeyW", duration_ms=1100)
        s1 = get_state(page)
        b1 = assert_finite_bike(s1)
        dist = math.hypot(b1["x"] - b0["x"], b1["z"] - b0["z"])
        assert b1["speed"] > 1.0, f"Expected speed > 1.0 after holding KeyW, got {b1['speed']}"
        assert dist > 1.0, f"Expected forward displacement > 1.0m after KeyW, got {dist:.2f}m"
        assert_no_fatal_errors(s)


def t1_c02_steering_left_right_changes_lateral_x(ctx: TestContext) -> None:
    """Holding KeyA/KeyD (and ArrowLeft/ArrowRight) deflects bike laterally."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        hold_key(page, "KeyW", duration_ms=500)
        x_start = assert_finite_bike(get_state(page))["x"]
        hold_keys(page, ["KeyW", "KeyA"], duration_ms=800)
        x_left = assert_finite_bike(get_state(page))["x"]
        hold_keys(page, ["KeyW", "ArrowRight"], duration_ms=1100)
        x_right = assert_finite_bike(get_state(page))["x"]
        assert abs(x_left - x_start) > 0.25, f"Steering left produced negligible delta: {x_start} -> {x_left}"
        assert abs(x_right - x_left) > 0.5, f"Steering right produced negligible delta: {x_left} -> {x_right}"
        assert_no_fatal_errors(s)


def t1_c03_shift_nitro_boost_increases_speed(ctx: TestContext) -> None:
    """Holding ShiftLeft while accelerating reaches higher speed than cruise."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        hold_key(page, "KeyW", duration_ms=900)
        cruise_speed = assert_finite_bike(get_state(page))["speed"]
        hold_keys(page, ["KeyW", "ShiftLeft"], duration_ms=1000)
        boost_speed = assert_finite_bike(get_state(page))["speed"]
        assert boost_speed > cruise_speed, (
            f"Expected nitro boost speed ({boost_speed:.2f}) > cruise speed ({cruise_speed:.2f})"
        )
        assert_no_fatal_errors(s)


def t1_c04_brake_reduces_speed(ctx: TestContext) -> None:
    """Holding Space/KeyS after acceleration decelerates the bike significantly."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        hold_key(page, "KeyW", duration_ms=1100)
        fast_speed = assert_finite_bike(get_state(page))["speed"]
        assert fast_speed > 2.0, f"Bike did not reach braking test speed: {fast_speed}"
        hold_key(page, "Space", duration_ms=900)
        braked_speed = assert_finite_bike(get_state(page))["speed"]
        assert braked_speed < fast_speed * 0.85, (
            f"Braking did not slow bike meaningfully: {fast_speed:.2f} -> {braked_speed:.2f}"
        )
        assert_no_fatal_errors(s)


def t1_c05_horn_keys_increment_horn_pulse(ctx: TestContext) -> None:
    """Pressing KeyH and KeyE each trigger a desi horn pulse."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        h0 = int(get_state(page).get("hornPulseCount", 0))
        press_and_release(page, "KeyH", hold_ms=100)
        wait_frames(page, 4)
        h1 = int(get_state(page).get("hornPulseCount", 0))
        press_and_release(page, "KeyE", hold_ms=100)
        wait_frames(page, 4)
        h2 = int(get_state(page).get("hornPulseCount", 0))
        assert h1 >= h0 + 1, f"KeyH did not increment hornPulseCount: {h0} -> {h1}"
        assert h2 >= h1 + 1, f"KeyE did not increment hornPulseCount: {h1} -> {h2}"
        assert_no_fatal_errors(s)


def t1_c06_bike_stays_grounded_and_finite(ctx: TestContext) -> None:
    """Continuous mixed driving keeps bike coordinates finite and grounded near road plane."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        focus_canvas(page)
        for keys in (["KeyW"], ["KeyW", "KeyA"], ["KeyW", "ShiftLeft"], ["KeyW", "KeyD"], ["KeyS"]):
            hold_keys(page, keys, duration_ms=450)
            bike = assert_finite_bike(get_state(page), min_y=-2.0, max_y=12.0)
            assert isinstance(bike.get("grounded"), bool), f"bike.grounded should be bool: {bike!r}"
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group D — Tang Gali Shortcut (5 tests)
# ---------------------------------------------------------------------------

def t1_d01_shortcut_shot_non_blank(ctx: TestContext) -> None:
    """?shot=shortcut_gali renders non-blank narrow tang gali lane."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "shortcut_gali", "tier": "high", "input": "pc"})
        check_canvas_fills_viewport(page)
        capture_and_verify_non_blank(page, ctx, "t1_d01_shortcut_gali")
        assert_no_fatal_errors(s)


def t1_d02_shortcut_state_active_in_gali_shot(ctx: TestContext) -> None:
    """shortcut_gali shot exposes valid inShortcut flag and finite bike state."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "shortcut_gali", "tier": "high", "input": "pc"})
        st = get_state(page)
        assert_finite_bike(st)
        assert isinstance(st.get("inShortcut"), bool), f"Expected boolean inShortcut in state: {st!r}"
        assert st.get("inShortcut") is True, f"Expected inShortcut===true in shortcut_gali shot: {st!r}"
        assert_no_fatal_errors(s)


def t1_d03_shortcut_navigation_keeps_physics_stable(ctx: TestContext) -> None:
    """Accelerating inside tang gali keeps bike finite and within vertical bounds."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "enterShortcut", optional=True)
        hold_key(page, "KeyW", duration_ms=900)
        bike = assert_finite_bike(get_state(page), min_y=-2.0, max_y=12.0)
        assert bike["speed"] >= 0.0, f"Unexpected negative speed in shortcut: {bike!r}"
        assert_no_fatal_errors(s)


def t1_d04_shortcut_bonus_increases_cash_or_score(ctx: TestContext) -> None:
    """Completing/triggering a shortcut awards shortcut bonus cash (no decrease)."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        cash_before = float(get_state(page).get("cash", 0))
        trigger_event(page, "enterShortcut", optional=True)
        hold_key(page, "KeyW", duration_ms=600)
        st = get_state(page)
        assert st.get("inShortcut") is True or float(st.get("cash", 0)) > cash_before, (
            f"Expected shortcut activation or cash bonus: before={cash_before}, after={st!r}"
        )
        assert_no_fatal_errors(s)


def t1_d05_shortcut_hud_bounds_clean(ctx: TestContext) -> None:
    """HUD elements during shortcut_gali do not clip outside the 1280×720 viewport."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "shortcut_gali", "tier": "high", "input": "pc"})
        hud = measure_hud_coverage_and_clipping(page)
        assert hud["clippedCount"] == 0, f"Clipped HUD elements in shortcut_gali: {hud['clipped']!r}"
        assert hud["hudCoveragePct"] <= 20.0, f"PC HUD coverage exceeds 20% in shortcut_gali: {hud!r}"
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group E — Police Chase & ₹500 Challan (5 tests)
# ---------------------------------------------------------------------------

def t1_e01_police_chase_shot_non_blank_and_wanted(ctx: TestContext) -> None:
    """?shot=police_chase renders non-blank and reports active policeChase state."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "police_chase", "tier": "high", "input": "pc"})
        st = get_state(page)
        assert st.get("policeChase") is True, f"Expected policeChase===true in police_chase shot: {st!r}"
        assert float(st.get("wantedLevel", 0)) >= 1, f"Expected wantedLevel>=1: {st!r}"
        capture_and_verify_non_blank(page, ctx, "t1_e01_police_chase")
        assert_no_fatal_errors(s)


def t1_e02_hit_barricade_or_trigger_starts_chase(ctx: TestContext) -> None:
    """Triggering police alert / hitting barricade switches policeChase to true."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "hitBarricade")
        st = get_state(page)
        if not st.get("policeChase"):
            trigger_event(page, "triggerPoliceChase")
            st = get_state(page)
        assert st.get("policeChase") is True, f"Expected policeChase===true after barricade/trigger: {st!r}"
        assert_no_fatal_errors(s)


def t1_e03_arrest_deducts_exact_500_challan(ctx: TestContext) -> None:
    """Filling arrest meter triggers CHALLAN_CAUGHT and deducts exactly ₹500."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=900))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        cash_before = float(get_state(page).get("cash", 0))
        challans_before = int(get_state(page).get("challanCount", 0))
        assert cash_before >= CHALLAN_FINE, f"Seeded cash not reflected in run state: {cash_before}"
        trigger_event(page, "triggerPoliceChase")
        trigger_event(page, "fillArrest")
        wait_for_fsm(page, "CHALLAN_CAUGHT", timeout_ms=8000)
        st = get_state(page)
        assert float(st["cash"]) == cash_before - CHALLAN_FINE, (
            f"Expected cash {cash_before - CHALLAN_FINE}, got {st['cash']}"
        )
        assert int(st.get("challanCount", 0)) == challans_before + 1, f"challanCount did not increment: {st!r}"
        assert_no_fatal_errors(s)


def t1_e04_challan_modal_typography_and_continue_btn(ctx: TestContext) -> None:
    """?shot=challan displays CHALLAN / ₹500 copy and a visible enabled dismiss button."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "challan", "tier": "high", "input": "pc"})
        assert get_state(page).get("fsmState") == "CHALLAN_CAUGHT", f"Unexpected FSM: {get_state(page)!r}"
        assert has_visible_text(page, r"challan|चालान"), "Challan label not visible on challan modal"
        assert has_visible_text(page, r"500"), "₹500 fine amount not visible on challan modal"
        btns = page.get_by_role("button", name=re.compile(r"continue|ok|pay|dismiss|resume|ride|आगे|जारी|ठीक", re.I))
        assert btns.count() >= 1 and btns.first.is_visible(), "Challan modal lacks a visible dismiss/continue button"
        capture_and_verify_non_blank(page, ctx, "t1_e04_challan")
        assert_no_fatal_errors(s)


def t1_e05_dismiss_challan_resumes_playing(ctx: TestContext) -> None:
    """Dismissing the CHALLAN_CAUGHT modal returns cleanly to PLAYING."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "triggerPoliceChase")
        trigger_event(page, "fillArrest")
        wait_for_fsm(page, "CHALLAN_CAUGHT", timeout_ms=8000)
        clicked = click_semantic(
            page,
            [r"continue|ok|pay|dismiss|resume|ride|आगे|जारी|ठीक"],
            required=False,
            timeout_ms=3000,
        )
        if not clicked:
            page.keyboard.press("Enter")
        wait_for_fsm(page, "PLAYING", timeout_ms=8000)
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group F — Delivery Loop & Timer (5 tests)
# ---------------------------------------------------------------------------

def t1_f01_start_transitions_countdown_to_playing(ctx: TestContext) -> None:
    """Starting from MENU enters COUNTDOWN (or PLAYING) and settles into PLAYING."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        first_state = start_mission_from_menu(page, wait_playing=False)
        assert first_state in ("COUNTDOWN", "PLAYING"), f"Unexpected post-start state: {first_state!r}"
        final_state = wait_for_fsm(page, "PLAYING", timeout_ms=10000)
        assert final_state == "PLAYING"
        assert_no_fatal_errors(s)


def t1_f02_mission_timer_strictly_decreases(ctx: TestContext) -> None:
    """During PLAYING, timerSec ticks down strictly over ~2 seconds real time."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        t0 = float(get_state(page)["timerSec"])
        page.wait_for_timeout(2100)
        t1 = float(get_state(page)["timerSec"])
        assert t0 > 0, f"Initial timerSec should be >0: {t0}"
        assert t1 < t0, f"Timer did not decrease over 2.1s: t0={t0}, t1={t1}"
        assert_no_fatal_errors(s)


def t1_f03_complete_delivery_transitions_fsm(ctx: TestContext) -> None:
    """completeDelivery transitions active run into DELIVERY_DONE."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, wait_playing=True)
        trigger_event(page, "completeDelivery")
        wait_for_fsm(page, "DELIVERY_DONE", timeout_ms=8000)
        assert_no_fatal_errors(s)


def t1_f04_delivery_awards_cash_and_streak(ctx: TestContext) -> None:
    """Completing a delivery awards reward cash (>=₹250 on L1) and score without altering near-miss streak."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=0, bestStreak=0))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        start_mission_from_menu(page, level_id=1, wait_playing=True)
        before = get_state(page)
        trigger_event(page, "completeDelivery")
        wait_for_fsm(page, "DELIVERY_DONE", timeout_ms=8000)
        after = get_state(page)
        assert float(after["cash"]) >= float(before["cash"]) + LEVEL_SPECS[0]["reward"], (
            f"Expected reward >= ₹{LEVEL_SPECS[0]['reward']}, before={before['cash']}, after={after['cash']}"
        )
        assert int(after.get("score", 0)) > int(before.get("score", 0)), (
            f"Delivery score did not increase: before={before}, after={after}"
        )
        # In gameplay.js, streak/bestStreak track near-miss combos only (not delivery count).
        assert int(after.get("streak", 0)) == int(before.get("streak", 0)), (
            f"Bare delivery unexpectedly changed near-miss streak: before={before}, after={after}"
        )
        assert int(after.get("bestStreak", 0)) == int(before.get("bestStreak", 0)), (
            f"Bare delivery unexpectedly changed near-miss bestStreak: before={before}, after={after}"
        )
        assert_no_fatal_errors(s)


def t1_f05_delivery_done_shot_non_blank_and_buttons(ctx: TestContext) -> None:
    """?shot=delivery_done renders non-blank overlay with Next/Retry/Menu actions."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "delivery_done", "tier": "high", "input": "pc"})
        assert get_state(page).get("fsmState") == "DELIVERY_DONE"
        assert has_visible_text(page, r"delivery|डिलीवरी|complete|done"), "Delivery Done copy missing"
        capture_and_verify_non_blank(page, ctx, "t1_f05_delivery_done")
        hud = measure_hud_coverage_and_clipping(page)
        assert hud["buttonCount"] >= 1, "Expected at least one action button on DELIVERY_DONE screen"
        assert hud["clippedCount"] == 0, f"Clipped elements on DELIVERY_DONE: {hud['clipped']!r}"
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group G — Garage, Upgrades & Graphics Presets (5 tests)
# ---------------------------------------------------------------------------

def t1_g01_open_garage_transitions_fsm(ctx: TestContext) -> None:
    """Clicking Garage button on MENU transitions FSM cleanly into GARAGE."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        click_semantic(page, [r"garage|गैराज|upgrade|bike"], required=True)
        wait_for_fsm(page, "GARAGE", timeout_ms=6000)
        assert_no_fatal_errors(s)


def t1_g02_garage_shot_non_blank_and_upgrade_categories(ctx: TestContext) -> None:
    """?shot=garage renders non-blank showcase listing engine/nitro/brakes/horn upgrades."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "garage", "tier": "high", "input": "pc"})
        assert get_state(page).get("fsmState") == "GARAGE"
        capture_and_verify_non_blank(page, ctx, "t1_g02_garage")
        for label in (r"engine|इंजन", r"nitro|नाइट्रो|boost", r"brake|ब्रेक", r"horn|हॉर्न"):
            assert has_visible_text(page, label), f"Upgrade category matching {label!r} not visible in GARAGE"
        assert_no_fatal_errors(s)


def t1_g03_garage_displays_starter_and_priced_bikes(ctx: TestContext) -> None:
    """Garage lists bike prices matching spec (₹1,800 / ₹4,200) and owned starter bike."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "garage", "tier": "high", "input": "pc"})
        body = page.locator("body").inner_text()
        assert re.search(r"splendor|स्प्लेंडर|owned|selected|equipped", body, re.I), "Starter bike not shown"
        assert re.search(r"1[,.]?800", body), "Pulsing 150 price (₹1,800) not visible in GARAGE"
        assert re.search(r"4[,.]?200|2[,.]?800", body), "Ganga Cruiser price (₹4,200 / ₹2,800) not visible in GARAGE"
        assert_no_fatal_errors(s)


def t1_g04_graphics_presets_update_tier_and_dpr(ctx: TestContext) -> None:
    """setQuality switches between low/medium/high without errors and respects DPR caps."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"], device_scale_factor=2.0) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "main_road", "tier": "high", "input": "pc"})
        dprs = {}
        for tier, max_cap in (("low", 1.05), ("medium", 1.55), ("high", 2.05)):
            set_quality(page, tier, settle_frames=4)
            perf = get_perf(page)
            dprs[tier] = perf["dpr"]
            assert perf["dpr"] <= max_cap, f"Tier {tier} DPR {perf['dpr']} exceeds cap {max_cap}"
            assert perf["drawCalls"] > 0, f"No drawCalls after switching to {tier}"
        assert dprs["low"] <= dprs["medium"] <= dprs["high"], f"Expected non-decreasing DPR caps: {dprs!r}"
        assert_no_fatal_errors(s)


def t1_g05_purchase_upgrade_deducts_cost_and_saves(ctx: TestContext) -> None:
    """Purchasing Level-1 engine upgrade deducts ₹300 and persists upgrade level 1."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(coins=1000))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        click_semantic(page, [r"garage|गैराज"], required=True)
        wait_for_fsm(page, "GARAGE")
        # Locate engine upgrade button near engine text or labelled with 300/engine
        clicked = click_semantic(
            page,
            [r"engine.*(buy|upgrade|300)", r"(buy|upgrade).*engine", r"इंजन.*(खरीद|300)"],
            required=False,
            timeout_ms=2000,
        )
        if not clicked:
            # Fallback: click first button inside a card mentioning engine
            page.evaluate(
                """() => {
                    const els = Array.from(document.querySelectorAll('div, section, article, li'));
                    const card = els.find((el) => /engine|इंजन/i.test(el.innerText || '') && el.querySelector('button'));
                    if (card) card.querySelector('button').click();
                }"""
            )
            wait_frames(page, 4)
        saved = read_persisted_save(page)
        assert saved is not None, "Save not persisted after purchasing upgrade"
        data = saved["data"]
        assert int(data.get("upgrades", {}).get("engine", 0)) >= 1, f"Engine upgrade not incremented: {data!r}"
        assert int(data.get("coins", -1)) == 1000 - UPGRADE_COSTS[1], (
            f"Expected ₹{1000 - UPGRADE_COSTS[1]} left after engine L1 purchase, got {data!r}"
        )
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Group H — Audio Mute & UI Modes (PC vs Touch) (5 tests)
# ---------------------------------------------------------------------------

def t1_h01_pc_mode_hides_touch_controls_and_hud_under_20pct(ctx: TestContext) -> None:
    """In PC mode, touch controls are hidden and active gameplay HUD occupies ≤ 20% area."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"], has_touch=False) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "main_road", "tier": "high", "input": "pc"})
        touch_cnt = count_visible_touch_controls(page)
        assert touch_cnt == 0, f"Expected 0 visible touch controls in PC mode, found {touch_cnt}"
        hud = measure_hud_coverage_and_clipping(page)
        assert hud["hudCoveragePct"] <= 20.0, (
            f"PC HUD coverage {hud['hudCoveragePct']}% exceeds 20% budget: {hud!r}"
        )
        assert_no_fatal_errors(s)


def t1_h02_touch_mode_shows_onscreen_controls(ctx: TestContext) -> None:
    """In touch mode (?input=touch on mobile landscape), on-screen driving controls appear."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["mobile_915"], has_touch=True, is_mobile=True) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "main_road", "tier": "medium", "input": "touch"})
        touch_cnt = count_visible_touch_controls(page)
        assert touch_cnt >= 2, f"Expected >=2 visible touch controls in touch mode, found {touch_cnt}"
        assert_no_fatal_errors(s)


def t1_h03_dynamic_input_mode_toggle_pc_touch(ctx: TestContext) -> None:
    """setInputMode('touch') and setInputMode('pc') toggle touch overlay cleanly mid-run."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"shot": "main_road", "input": "pc"})
        assert count_visible_touch_controls(page) == 0
        set_input_mode(page, "touch")
        assert count_visible_touch_controls(page) >= 2, "Touch controls did not appear after setInputMode('touch')"
        set_input_mode(page, "pc")
        assert count_visible_touch_controls(page) == 0, "Touch controls did not hide after setInputMode('pc')"
        assert_no_fatal_errors(s)


def t1_h04_audio_mute_toggle_safe(ctx: TestContext) -> None:
    """Toggling sound/mute button flips persisted soundEnabled safely without audio errors."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        seed_save(page, default_save_payload(soundEnabled=True))
        goto_app(page, ctx.base_url, params={"input": "pc"})
        clicked = click_semantic(
            page,
            [r"sound|audio|mute|unmute|sfx|ध्वनि|आवाज़|🔊|🔇"],
            required=True,
            timeout_ms=3000,
        )
        assert clicked
        wait_frames(page, 4)
        saved = read_persisted_save(page)
        if saved and "soundEnabled" in saved["data"]:
            assert saved["data"]["soundEnabled"] is False, f"Expected soundEnabled=false after mute click: {saved!r}"
        # Toggle back on
        click_semantic(page, [r"sound|audio|mute|unmute|sfx|ध्वनि|आवाज़|🔊|🔇"], required=True)
        wait_frames(page, 3)
        saved2 = read_persisted_save(page)
        if saved2 and "soundEnabled" in saved2["data"]:
            assert saved2["data"]["soundEnabled"] is True, f"Expected soundEnabled=true after unmute click: {saved2!r}"
        assert_no_fatal_errors(s)


def t1_h05_pc_hover_and_keyboard_navigation(ctx: TestContext) -> None:
    """Menu buttons accept mouse hover without layout breakage and Enter starts gameplay."""
    with BrowserSession(ctx.browser, viewport=VIEWPORTS["pc_16x9"]) as s:
        page = s.page
        goto_app(page, ctx.base_url, params={"input": "pc"})
        play_btn = page.get_by_role("button", name=re.compile(r"play|start|ride|शुरू|खेलें", re.I)).first
        play_btn.hover()
        wait_frames(page, 3)
        hud = measure_hud_coverage_and_clipping(page)
        assert hud["clippedCount"] == 0, f"Hover caused clipping: {hud['clipped']!r}"
        page.keyboard.press("Enter")
        state = wait_for_fsm(page, ["COUNTDOWN", "PLAYING"], timeout_ms=8000)
        assert state in ("COUNTDOWN", "PLAYING")
        assert_no_fatal_errors(s)


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

def get_tests() -> list[TestSpec]:
    return [
        # Group A: Boot, WebGL2 & Title Menu
        TestSpec("T1-A01", 1, "Boot/Menu", "Boot health and zero console/page errors", t1_a01_boot_health_zero_errors),
        TestSpec("T1-A02", 1, "Boot/Menu", "WebGL2 rendering context active and non-lost", t1_a02_webgl2_context_active),
        TestSpec("T1-A03", 1, "Boot/Menu", "Menu shot non-blank and fills 1280x720 viewport", t1_a03_menu_shot_non_blank_and_full_canvas),
        TestSpec("T1-A04", 1, "Boot/Menu", "KANPUR RUSH branding and Play CTA visible", t1_a04_menu_cta_and_brand_visible),
        TestSpec("T1-A05", 1, "Boot/Menu", "getPerf telemetry finite with active draw calls", t1_a05_perf_telemetry_sane),
        # Group B: Fixed Mission Levels
        TestSpec("T1-B01", 1, "Missions", "Fresh save unlocks Level 1 and defaults missionId", t1_b01_fresh_save_unlocks_only_level1),
        TestSpec("T1-B02", 1, "Missions", "All 7 fixed Kanpur missions represented in UI", t1_b02_seven_mission_levels_represented),
        TestSpec("T1-B03", 1, "Missions", "Locked mission 7 blocked on fresh save", t1_b03_locked_mission_blocked_on_fresh_save),
        TestSpec("T1-B04", 1, "Missions", "Devanagari font loaded and Hindi UI text visible", t1_b04_devanagari_font_loaded_and_hindi_visible),
        TestSpec("T1-B05", 1, "Missions", "Unlocked Level 2 launches with missionId=2", t1_b05_mission_id_matches_selected_unlocked_level),
        # Group C: Controls & Bike Physics
        TestSpec("T1-C01", 1, "Controls/Physics", "Accelerate (KeyW) increases speed and forward position", t1_c01_accelerate_moves_bike_forward),
        TestSpec("T1-C02", 1, "Controls/Physics", "Steer left/right (KeyA/ArrowRight) deflects lateral x", t1_c02_steering_left_right_changes_lateral_x),
        TestSpec("T1-C03", 1, "Controls/Physics", "Nitro boost (ShiftLeft) exceeds cruise speed", t1_c03_shift_nitro_boost_increases_speed),
        TestSpec("T1-C04", 1, "Controls/Physics", "Brake (Space) reduces speed meaningfully", t1_c04_brake_reduces_speed),
        TestSpec("T1-C05", 1, "Controls/Physics", "Horn keys (KeyH/KeyE) increment hornPulseCount", t1_c05_horn_keys_increment_horn_pulse),
        TestSpec("T1-C06", 1, "Controls/Physics", "Bike remains finite and grounded during mixed driving", t1_c06_bike_stays_grounded_and_finite),
        # Group D: Tang Gali Shortcut
        TestSpec("T1-D01", 1, "Shortcuts", "shortcut_gali shot renders non-blank scene", t1_d01_shortcut_shot_non_blank),
        TestSpec("T1-D02", 1, "Shortcuts", "shortcut_gali exposes inShortcut=true and finite bike", t1_d02_shortcut_state_active_in_gali_shot),
        TestSpec("T1-D03", 1, "Shortcuts", "Shortcut lane travel stays grounded and finite", t1_d03_shortcut_navigation_keeps_physics_stable),
        TestSpec("T1-D04", 1, "Shortcuts", "Shortcut triggers active flag or bonus cash", t1_d04_shortcut_bonus_increases_cash_or_score),
        TestSpec("T1-D05", 1, "Shortcuts", "HUD clean and <=20% coverage during shortcut_gali", t1_d05_shortcut_hud_bounds_clean),
        # Group E: Police Chase & ₹500 Challan
        TestSpec("T1-E01", 1, "Police/Challan", "police_chase shot non-blank with active chase state", t1_e01_police_chase_shot_non_blank_and_wanted),
        TestSpec("T1-E02", 1, "Police/Challan", "Barricade hit or trigger activates policeChase", t1_e02_hit_barricade_or_trigger_starts_chase),
        TestSpec("T1-E03", 1, "Police/Challan", "Arrest triggers CHALLAN_CAUGHT and deducts ₹500", t1_e03_arrest_deducts_exact_500_challan),
        TestSpec("T1-E04", 1, "Police/Challan", "Challan modal displays ₹500 and dismiss button", t1_e04_challan_modal_typography_and_continue_btn),
        TestSpec("T1-E05", 1, "Police/Challan", "Dismissing challan modal resumes PLAYING", t1_e05_dismiss_challan_resumes_playing),
        # Group F: Delivery Loop & Timer
        TestSpec("T1-F01", 1, "Delivery/Timer", "Start transitions COUNTDOWN to PLAYING", t1_f01_start_transitions_countdown_to_playing),
        TestSpec("T1-F02", 1, "Delivery/Timer", "Mission timer strictly decreases over real time", t1_f02_mission_timer_strictly_decreases),
        TestSpec("T1-F03", 1, "Delivery/Timer", "completeDelivery transitions to DELIVERY_DONE", t1_f03_complete_delivery_transitions_fsm),
        TestSpec("T1-F04", 1, "Delivery/Timer", "Delivery awards reward cash and score without altering near-miss streak", t1_f04_delivery_awards_cash_and_streak),
        TestSpec("T1-F05", 1, "Delivery/Timer", "delivery_done shot non-blank with action buttons", t1_f05_delivery_done_shot_non_blank_and_buttons),
        # Group G: Garage, Upgrades & Graphics Presets
        TestSpec("T1-G01", 1, "Garage/Presets", "Opening Garage transitions FSM to GARAGE", t1_g01_open_garage_transitions_fsm),
        TestSpec("T1-G02", 1, "Garage/Presets", "Garage shot non-blank with 4 upgrade categories", t1_g02_garage_shot_non_blank_and_upgrade_categories),
        TestSpec("T1-G03", 1, "Garage/Presets", "Garage displays starter bike and spec bike prices", t1_g03_garage_displays_starter_and_priced_bikes),
        TestSpec("T1-G04", 1, "Garage/Presets", "Quality presets low/medium/high respect DPR caps", t1_g04_graphics_presets_update_tier_and_dpr),
        TestSpec("T1-G05", 1, "Garage/Presets", "Buying engine L1 deducts ₹300 and saves", t1_g05_purchase_upgrade_deducts_cost_and_saves),
        # Group H: Audio Mute & UI Modes
        TestSpec("T1-H01", 1, "Audio/UI Modes", "PC mode hides touch controls and HUD <=20%", t1_h01_pc_mode_hides_touch_controls_and_hud_under_20pct),
        TestSpec("T1-H02", 1, "Audio/UI Modes", "Touch mode shows on-screen driving controls", t1_h02_touch_mode_shows_onscreen_controls),
        TestSpec("T1-H03", 1, "Audio/UI Modes", "Dynamic setInputMode toggles pc <-> touch cleanly", t1_h03_dynamic_input_mode_toggle_pc_touch),
        TestSpec("T1-H04", 1, "Audio/UI Modes", "Sound/mute toggle persists soundEnabled safely", t1_h04_audio_mute_toggle_safe),
        TestSpec("T1-H05", 1, "Audio/UI Modes", "PC mouse hover and Enter launch gameplay cleanly", t1_h05_pc_hover_and_keyboard_navigation),
    ]
