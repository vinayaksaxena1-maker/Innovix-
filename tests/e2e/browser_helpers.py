"""Reusable Playwright + WebGL2 (SwiftShader) helpers for KANPUR RUSH E2E tests.

This module implements opaque-box browser automation against the built `dist/`
bundle using only public query parameters, DOM/accessible controls, real user
input events, and the documented `window.__KANPUR_RUSH__` contract.
"""

from __future__ import annotations

import functools
import http.server
import json
import math
import mimetypes
import os
import re
import socketserver
import threading
import time
import urllib.parse
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping, Sequence

from PIL import Image, ImageStat
from playwright.sync_api import Browser, BrowserContext, Page, Playwright, sync_playwright

# ---------------------------------------------------------------------------
# Constants aligned with PROJECT.md & Explorer 3 handoff
# ---------------------------------------------------------------------------

CHROMIUM_ARGS: list[str] = [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]

SCRATCH_DIR = Path("/home/antigravity/.gemini/jetski/scratch/teamwork_tmp/e2e")
SCREENSHOT_DIR = SCRATCH_DIR / "screenshots"
RESULTS_JSON = SCRATCH_DIR / "results.json"

SAVE_KEY = "kanpur_rush_save_v1"
CHALLAN_FINE = 500
UPGRADE_COSTS: dict[int, int] = {1: 300, 2: 700, 3: 1300}
BIKE_PRICES: dict[str, int] = {
    "splendor_desi": 0,
    "pulsing_150": 1800,
    "ganga_cruiser": 4200,
}

FSM_STATES: set[str] = {
    "MENU",
    "COUNTDOWN",
    "PLAYING",
    "PAUSED",
    "CHALLAN_CAUGHT",
    "DELIVERY_DONE",
    "SHIFT_OVER",
    "GARAGE",
}

SHOT_NAMES: tuple[str, ...] = (
    "menu",
    "main_road",
    "shortcut_gali",
    "police_chase",
    "challan",
    "delivery_done",
    "garage",
    "widescreen",
)

VIEWPORTS: dict[str, dict[str, int]] = {
    "pc_16x9": {"width": 1280, "height": 720},
    "pc_21x9": {"width": 1920, "height": 810},
    "pc_16x10": {"width": 1280, "height": 800},
    "mobile_915": {"width": 915, "height": 412},
    "mobile_844": {"width": 844, "height": 390},
}

LEVEL_SPECS: list[dict[str, Any]] = [
    {"id": 1, "slug": "mall_road_chai", "title_en": "Mall Road Morning Chai", "reward": 250, "par": 75},
    {"id": 2, "slug": "naveen_market_rush", "title_en": "Naveen Market Rush", "reward": 350, "par": 80},
    {"id": 3, "slug": "gumti_sabzi_run", "title_en": "Gumti No. 5 Sabzi Run", "reward": 450, "par": 85},
    {"id": 4, "slug": "swaroop_nagar_express", "title_en": "Swaroop Nagar Express", "reward": 600, "par": 90},
    {"id": 5, "slug": "civil_lines_blockade", "title_en": "Civil Lines Police Blockade", "reward": 750, "par": 95},
    {"id": 6, "slug": "ghanta_ghar_peak", "title_en": "Ghanta Ghar Peak Traffic", "reward": 950, "par": 105},
    {"id": 7, "slug": "bithoor_bridge_dash", "title_en": "Bithoor Bridge Final Dash", "reward": 1500, "par": 115},
]

# Ensure critical MIME types are always registered for Vite/Rapier/GLB/fonts
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/woff", ".woff")
mimetypes.add_type("image/png", ".png")
mimetypes.add_type("image/webp", ".webp")


# ---------------------------------------------------------------------------
# Test framework primitives
# ---------------------------------------------------------------------------

class SkipTest(Exception):
    """Raised when an optional non-core QA hook is unavailable."""


@dataclass
class TestSpec:
    test_id: str
    tier: int
    group: str
    name: str
    fn: Callable[["TestContext"], None]


@dataclass
class TestResult:
    test_id: str
    tier: int
    group: str
    name: str
    status: str  # PASS | FAIL | SKIP
    duration_sec: float
    message: str = ""
    details: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class TestContext:
    browser: Browser
    base_url: str
    save_screenshots: bool = True
    screenshot_dir: Path = SCREENSHOT_DIR
    default_timeout_ms: int = 25000
    notes: dict[str, Any] = field(default_factory=dict)

    def shot_path(self, filename: str) -> Path:
        self.screenshot_dir.mkdir(parents=True, exist_ok=True)
        safe = re.sub(r"[^a-zA-Z0-9._-]+", "_", filename)
        if not safe.endswith(".png"):
            safe += ".png"
        return self.screenshot_dir / safe


# ---------------------------------------------------------------------------
# Local HTTP static server for dist/
# ---------------------------------------------------------------------------

class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def end_headers(self) -> None:
        # Disable caching so reload persistence tests always read fresh assets
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class _ThreadingTCPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class StaticDistServer:
    """Serves `dist/` over an ephemeral localhost port."""

    def __init__(self, dist_dir: Path, port: int = 0) -> None:
        self.dist_dir = Path(dist_dir).resolve()
        self.port = port
        self._server: _ThreadingTCPServer | None = None
        self._thread: threading.Thread | None = None

    @property
    def base_url(self) -> str:
        if self._server is None:
            raise RuntimeError("Server has not been started")
        host, actual_port = self._server.server_address[:2]
        return f"http://{host}:{actual_port}"

    def __enter__(self) -> "StaticDistServer":
        if not self.dist_dir.is_dir():
            raise FileNotFoundError(f"dist directory not found: {self.dist_dir}")
        handler = functools.partial(_QuietHandler, directory=str(self.dist_dir))
        self._server = _ThreadingTCPServer(("127.0.0.1", self.port), handler)
        self._thread = threading.Thread(
            target=self._server.serve_forever,
            name="kanpur-rush-dist-server",
            daemon=True,
        )
        self._thread.start()
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None


# ---------------------------------------------------------------------------
# Browser launcher & session with console/pageerror collectors
# ---------------------------------------------------------------------------

def launch_swiftshader_browser(playwright: Playwright, headless: bool = True) -> Browser:
    """Launch bundled Chromium with verified SwiftShader WebGL2 flags."""
    return playwright.chromium.launch(headless=headless, args=CHROMIUM_ARGS)


class BrowserSession:
    """Isolated BrowserContext + Page with error and network collectors."""

    def __init__(
        self,
        browser: Browser,
        viewport: Mapping[str, int] | None = None,
        has_touch: bool = False,
        is_mobile: bool = False,
        device_scale_factor: float = 1.0,
        block_external: bool = False,
        base_host: str = "127.0.0.1",
    ) -> None:
        self.browser = browser
        self.viewport = dict(viewport or VIEWPORTS["pc_16x9"])
        self.has_touch = has_touch
        self.is_mobile = is_mobile
        self.device_scale_factor = device_scale_factor
        self.block_external = block_external
        self.base_host = base_host
        self.context: BrowserContext | None = None
        self.page: Page | None = None
        self.console_errors: list[str] = []
        self.console_warnings: list[str] = []
        self.page_errors: list[str] = []
        self.failed_requests: list[str] = []
        self.external_requests: list[str] = []

    def __enter__(self) -> "BrowserSession":
        self.context = self.browser.new_context(
            viewport=self.viewport,
            has_touch=self.has_touch,
            is_mobile=self.is_mobile,
            device_scale_factor=self.device_scale_factor,
            reduced_motion="no-preference",
        )
        self.page = self.context.new_page()
        self.page.set_default_timeout(15000)

        def _on_console(msg: Any) -> None:
            txt = msg.text
            if msg.type == "error":
                self.console_errors.append(txt)
            elif msg.type == "warning":
                self.console_warnings.append(txt)

        def _on_pageerror(err: Any) -> None:
            self.page_errors.append(str(err))

        def _on_request_failed(req: Any) -> None:
            failure = req.failure or "unknown"
            self.failed_requests.append(f"{req.url} ({failure})")

        self.page.on("console", _on_console)
        self.page.on("pageerror", _on_pageerror)
        self.page.on("requestfailed", _on_request_failed)

        if self.block_external:
            def _route_guard(route: Any) -> None:
                url = route.request.url
                parsed = urllib.parse.urlparse(url)
                if parsed.scheme in ("data", "blob", "about") or parsed.hostname in (
                    "127.0.0.1",
                    "localhost",
                    self.base_host,
                ):
                    route.continue_()
                else:
                    self.external_requests.append(url)
                    route.abort()

            self.page.route("**/*", _route_guard)

        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self.context is not None:
            self.context.close()
            self.context = None
        self.page = None


# ---------------------------------------------------------------------------
# Navigation, readiness & frame-stepping helpers
# ---------------------------------------------------------------------------

def build_app_url(base_url: str, params: Mapping[str, Any] | None = None) -> str:
    root = base_url.rstrip("/") + "/"
    if not params:
        return root
    encoded = urllib.parse.urlencode({k: str(v) for k, v in params.items()})
    return f"{root}?{encoded}"


def goto_app(
    page: Page,
    base_url: str,
    params: Mapping[str, Any] | None = None,
    timeout_ms: int = 30000,
    wait_for_ready: bool = True,
) -> str:
    merged: dict[str, Any] = {"capture": "1"}
    if params:
        merged.update(params)
    url = build_app_url(base_url, merged)
    page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
    if wait_for_ready:
        wait_ready(page, timeout_ms=timeout_ms)
        wait_frames(page, count=5)
    return url


def wait_ready(page: Page, timeout_ms: int = 25000) -> None:
    page.wait_for_function(
        "() => Boolean(window.__KANPUR_RUSH__ && window.__KANPUR_RUSH__.ready === true)",
        timeout=timeout_ms,
    )


def wait_frames(page: Page, count: int = 5, timeout_ms: int = 12000) -> None:
    """Wait for at least `count` requestAnimationFrame ticks."""
    page.evaluate(
        """(n) => new Promise((resolve) => {
            let left = Math.max(1, n);
            function step() {
                left -= 1;
                if (left <= 0) resolve(true);
                else requestAnimationFrame(step);
            }
            requestAnimationFrame(step);
        })""",
        count,
    )


def wait_for_fsm(
    page: Page,
    target_states: str | Sequence[str],
    timeout_ms: int = 12000,
) -> str:
    targets = [target_states] if isinstance(target_states, str) else list(target_states)
    page.wait_for_function(
        """(wanted) => {
            const api = window.__KANPUR_RUSH__;
            if (!api || typeof api.getState !== 'function') return false;
            const st = api.getState();
            return st && wanted.includes(st.fsmState);
        }""",
        arg=targets,
        timeout=timeout_ms,
    )
    return str(get_state(page).get("fsmState"))


# ---------------------------------------------------------------------------
# `window.__KANPUR_RUSH__` contract helpers
# ---------------------------------------------------------------------------

def get_state(page: Page) -> dict[str, Any]:
    state = page.evaluate("() => window.__KANPUR_RUSH__?.getState?.() ?? null")
    if not isinstance(state, dict):
        raise AssertionError(f"window.__KANPUR_RUSH__.getState() returned invalid value: {state!r}")
    return state


def get_perf(page: Page) -> dict[str, Any]:
    perf = page.evaluate("() => window.__KANPUR_RUSH__?.getPerf?.() ?? null")
    if not isinstance(perf, dict):
        raise AssertionError(f"window.__KANPUR_RUSH__.getPerf() returned invalid value: {perf!r}")
    return perf


def set_shot(page: Page, name: str, opts: Mapping[str, Any] | None = None, settle_frames: int = 6) -> None:
    has_fn = page.evaluate("() => typeof window.__KANPUR_RUSH__?.setShot === 'function'")
    if not has_fn:
        raise AssertionError("window.__KANPUR_RUSH__.setShot is missing")
    page.evaluate(
        "([shot, options]) => window.__KANPUR_RUSH__.setShot(shot, options)",
        [name, dict(opts or {})],
    )
    wait_frames(page, count=settle_frames)


def set_quality(page: Page, tier: str, settle_frames: int = 4) -> None:
    has_fn = page.evaluate("() => typeof window.__KANPUR_RUSH__?.setQuality === 'function'")
    if not has_fn:
        raise AssertionError("window.__KANPUR_RUSH__.setQuality is missing")
    page.evaluate("(t) => window.__KANPUR_RUSH__.setQuality(t)", tier)
    wait_frames(page, count=settle_frames)


def set_input_mode(page: Page, mode: str, settle_frames: int = 3) -> None:
    has_fn = page.evaluate("() => typeof window.__KANPUR_RUSH__?.setInputMode === 'function'")
    if not has_fn:
        raise AssertionError("window.__KANPUR_RUSH__.setInputMode is missing")
    page.evaluate("(m) => window.__KANPUR_RUSH__.setInputMode(m)", mode)
    wait_frames(page, count=settle_frames)


def trigger_event(
    page: Page,
    event_type: str,
    payload: Any = None,
    optional: bool = False,
) -> Any:
    """Invoke `window.__KANPUR_RUSH__.triggerEvent(type, payload)`.

    If `optional=True` and the app explicitly signals unsupported/returns None,
    raises `SkipTest` only for non-core optional QA hooks.
    """
    has_fn = page.evaluate("() => typeof window.__KANPUR_RUSH__?.triggerEvent === 'function'")
    if not has_fn:
        if optional:
            raise SkipTest(f"Optional QA hook triggerEvent({event_type!r}) unavailable")
        raise AssertionError("window.__KANPUR_RUSH__.triggerEvent is missing")
    result = page.evaluate(
        "([t, p]) => window.__KANPUR_RUSH__.triggerEvent(t, p)",
        [event_type, payload],
    )
    if optional and result is False:
        raise SkipTest(f"App reported unsupported optional event: {event_type!r}")
    wait_frames(page, count=3)
    return result


# ---------------------------------------------------------------------------
# Input & UI interaction helpers
# ---------------------------------------------------------------------------

def press_and_release(page: Page, code: str, hold_ms: int = 80) -> None:
    page.keyboard.down(code)
    page.wait_for_timeout(hold_ms)
    page.keyboard.up(code)


def _hold_duration_frames(duration_ms: int, min_frames: int = 3, max_frames: int = 24) -> int:
    """Compute rAF frames to wait so MAX_FRAME_DT (50ms) advances ~duration_ms of sim time."""
    if duration_ms <= 0:
        return 0
    return min(max_frames, max(min_frames, round(duration_ms / 50)))


def hold_key(page: Page, code: str, duration_ms: int = 700) -> None:
    hold_keys(page, (code,), duration_ms=duration_ms)


def hold_keys(page: Page, codes: Sequence[str], duration_ms: int = 700) -> None:
    started = time.monotonic()
    for code in codes:
        page.keyboard.down(code)
    try:
        frames = _hold_duration_frames(duration_ms)
        if frames > 0:
            wait_frames(page, count=frames)
        elapsed_ms = (time.monotonic() - started) * 1000.0
        remaining_ms = int(duration_ms - elapsed_ms)
        if remaining_ms > 0:
            page.wait_for_timeout(remaining_ms)
    finally:
        for code in reversed(codes):
            page.keyboard.up(code)


def focus_canvas(page: Page) -> None:
    canvas = page.locator("canvas").first
    if canvas.count() > 0:
        box = canvas.bounding_box()
        if box:
            page.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)


def click_semantic(
    page: Page,
    patterns: str | Sequence[str],
    role: str = "button",
    timeout_ms: int = 4000,
    required: bool = True,
) -> bool:
    """Click the first visible element matching accessible role + any regex pattern."""
    regexes = [patterns] if isinstance(patterns, str) else list(patterns)
    deadline = time.monotonic() + (timeout_ms / 1000.0)
    last_error: Exception | None = None
    while time.monotonic() < deadline:
        for pat in regexes:
            loc = page.get_by_role(role, name=re.compile(pat, re.IGNORECASE))
            count = loc.count()
            for i in range(count):
                cand = loc.nth(i)
                try:
                    if cand.is_visible() and cand.is_enabled():
                        cand.click(timeout=6000)
                        wait_frames(page, count=3)
                        return True
                except Exception as exc:
                    last_error = exc
                    continue
        page.wait_for_timeout(120)
    if required:
        fsm_state = "unknown"
        try:
            fsm_state = str(
                page.evaluate("() => window.__KANPUR_RUSH__?.getState?.()?.fsmState ?? 'unknown'")
            )
        except Exception as state_exc:
            fsm_state = f"unavailable ({type(state_exc).__name__}: {state_exc})"
        err_detail = f"{type(last_error).__name__}: {last_error}" if last_error is not None else "none"
        raise AssertionError(
            f"Could not find visible enabled {role!r} matching any of {regexes!r} "
            f"(fsmState={fsm_state!r}, last_error={err_detail})"
        )
    return False


def has_visible_text(page: Page, pattern: str) -> bool:
    return bool(
        page.evaluate(
            """(pat) => {
                const re = new RegExp(pat, 'i');
                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                let node;
                while ((node = walker.nextNode())) {
                    if (!node.textContent || !re.test(node.textContent)) continue;
                    const el = node.parentElement;
                    if (!el) continue;
                    const style = getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) continue;
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) return true;
                }
                return false;
            }""",
            pattern,
        )
    )


def start_mission_from_menu(page: Page, level_id: int | None = None, wait_playing: bool = True) -> str:
    """Start a mission from MENU via semantic button or Enter fallback."""
    if level_id is not None:
        clicked_lvl = click_semantic(
            page,
            [rf"\b(level|mission|lvl)?\s*{level_id}\b"],
            required=False,
            timeout_ms=1500,
        )
        if not clicked_lvl:
            spec = next((lv for lv in LEVEL_SPECS if lv["id"] == level_id), None)
            if spec:
                click_semantic(page, [re.escape(spec["title_en"]), spec["slug"].replace("_", " ")], required=False, timeout_ms=1200)

    clicked_play = click_semantic(
        page,
        [r"\bplay\b", r"\bstart\b", r"\bride\b", r"\blaunch\b", r"शुरू", r"खेलें"],
        required=False,
        timeout_ms=3000,
    )
    if not clicked_play:
        page.keyboard.press("Enter")

    if wait_playing:
        return wait_for_fsm(page, ["PLAYING"], timeout_ms=12000)
    return wait_for_fsm(page, ["COUNTDOWN", "PLAYING"], timeout_ms=8000)


# ---------------------------------------------------------------------------
# WebGL2, geometry, HUD coverage & image quality checks
# ---------------------------------------------------------------------------

def check_webgl2_context(page: Page) -> dict[str, Any]:
    info = page.evaluate(
        """() => {
            const canvas = document.querySelector('canvas');
            if (!canvas) return { ok: false, reason: 'no canvas' };
            let gl = null;
            let version = 'none';
            try {
                gl = canvas.getContext('webgl2');
                if (gl) version = 'webgl2';
            } catch (e) {}
            if (!gl) {
                return {
                    ok: false,
                    reason: 'canvas.getContext("webgl2") returned null',
                    width: canvas.width,
                    height: canvas.height,
                };
            }
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            return {
                ok: true,
                version,
                width: canvas.width,
                height: canvas.height,
                maxTexSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
                renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
                vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
                lost: gl.isContextLost(),
            };
        }"""
    )
    return info


def check_canvas_fills_viewport(page: Page, tol_px: float = 4.0) -> dict[str, Any]:
    res = page.evaluate(
        """() => {
            const canvas = document.querySelector('canvas');
            if (!canvas) return { ok: false, reason: 'missing canvas' };
            const r = canvas.getBoundingClientRect();
            return {
                ok: true,
                rect: { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom },
                viewport: { width: window.innerWidth, height: window.innerHeight },
                drawingBuffer: { width: canvas.width, height: canvas.height },
            };
        }"""
    )
    if not res.get("ok"):
        raise AssertionError(res.get("reason", "canvas missing"))
    r = res["rect"]
    vp = res["viewport"]
    assert abs(r["left"]) <= tol_px, f"Canvas left offset {r['left']} exceeds {tol_px}px"
    assert abs(r["top"]) <= tol_px, f"Canvas top offset {r['top']} exceeds {tol_px}px"
    assert abs(r["width"] - vp["width"]) <= tol_px, f"Canvas width {r['width']} != viewport {vp['width']}"
    assert abs(r["height"] - vp["height"]) <= tol_px, f"Canvas height {r['height']} != viewport {vp['height']}"
    assert res["drawingBuffer"]["width"] > 0 and res["drawingBuffer"]["height"] > 0, "Canvas drawingBuffer is zero"
    return res


def save_screenshot(page: Page, ctx: TestContext, name: str, full_page: bool = False) -> Path | None:
    if not ctx.save_screenshots:
        return None
    out = ctx.shot_path(name)
    page.screenshot(path=str(out), full_page=full_page, timeout=60000)
    return out


def capture_and_verify_non_blank(
    page: Page,
    ctx: TestContext,
    name: str,
    min_stddev: float = 4.0,
    min_unique_colors: int = 12,
) -> dict[str, Any]:
    """Capture PNG to scratch dir (or in-memory) and verify non-blank variance."""
    out = ctx.shot_path(name)
    page.screenshot(path=str(out), timeout=60000)
    stats = check_image_not_blank(out, min_stddev=min_stddev, min_unique_colors=min_unique_colors)
    if not ctx.save_screenshots and out.exists():
        out.unlink(missing_ok=True)
    return stats


def check_image_not_blank(
    img_path: Path,
    min_stddev: float = 4.0,
    min_unique_colors: int = 12,
) -> dict[str, Any]:
    with Image.open(img_path) as img:
        rgb = img.convert("RGB")
        stat = ImageStat.Stat(rgb)
        avg_std = sum(stat.stddev) / 3.0
        avg_mean = sum(stat.mean) / 3.0
        # Downsample for fast unique-color estimation
        thumb = rgb.resize((160, 90))
        colors = thumb.getcolors(maxcolors=20000)
        unique_count = len(colors) if colors is not None else 20000
        width, height = rgb.size
    result = {
        "width": width,
        "height": height,
        "mean_luma": round(avg_mean, 2),
        "avg_stddev": round(avg_std, 2),
        "unique_colors_thumb": unique_count,
        "path": str(img_path),
    }
    assert avg_std >= min_stddev, f"Screenshot appears blank/flat: avg_stddev={avg_std:.2f} < {min_stddev} ({result})"
    assert unique_count >= min_unique_colors, (
        f"Screenshot has too few colors: {unique_count} < {min_unique_colors} ({result})"
    )
    return result


def measure_hud_coverage_and_clipping(page: Page, tolerance_px: float = 3.0) -> dict[str, Any]:
    """Compute approximate HUD union screen coverage % and check element clipping."""
    return page.evaluate(
        """(tol) => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const vpArea = Math.max(1, vw * vh);
            const all = Array.from(document.querySelectorAll('body *'));
            const hudRects = [];
            const clipped = [];
            const buttons = [];

            for (const el of all) {
                const tag = el.tagName.toLowerCase();
                if (tag === 'canvas' || tag === 'script' || tag === 'style' || tag === 'meta' || tag === 'link') continue;
                const style = getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) < 0.05) continue;
                const r = el.getBoundingClientRect();
                if (r.width < 2 || r.height < 2) continue;

                const isInteractive = tag === 'button' || tag === 'a' || tag === 'select' || el.getAttribute('role') === 'button';
                const hasBg = style.backgroundColor && !style.backgroundColor.endsWith(', 0)') && style.backgroundColor !== 'transparent';
                const hasBorder = parseFloat(style.borderTopWidth) > 0 || parseFloat(style.borderLeftWidth) > 0;
                const hasDirectText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
                const isExplicitHud = el.hasAttribute('data-hud') || el.hasAttribute('data-testid');

                if (isInteractive || isExplicitHud || ((hasBg || hasBorder || hasDirectText) && r.width < vw * 0.92 && r.height < vh * 0.92)) {
                    // Clipping check against viewport
                    if (r.left < -tol || r.top < -tol || r.right > vw + tol || r.bottom > vh + tol) {
                        clipped.push({
                            tag,
                            text: (el.innerText || '').trim().slice(0, 40),
                            rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
                        });
                    }
                    // Exclude fullscreen transparent layout wrappers from area coverage
                    if (isInteractive || hasBg || isExplicitHud || hasDirectText) {
                        // Avoid counting full-screen backdrop divs
                        if (!(r.width > vw * 0.85 && r.height > vh * 0.85)) {
                            hudRects.push({ x1: Math.max(0, r.left), y1: Math.max(0, r.top), x2: Math.min(vw, r.right), y2: Math.min(vh, r.bottom) });
                        }
                    }
                }
                if (isInteractive) {
                    buttons.push({
                        text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40),
                        left: r.left, top: r.top, right: r.right, bottom: r.bottom,
                        width: r.width, height: r.height,
                    });
                }
            }

            // Compute approximate union area using a coarse pixel grid (160x90)
            const gw = 160, gh = 90;
            const cellW = vw / gw, cellH = vh / gh;
            const grid = new Uint8Array(gw * gh);
            for (const r of hudRects) {
                const c0 = Math.max(0, Math.floor(r.x1 / cellW));
                const c1 = Math.min(gw - 1, Math.floor(Math.max(0, r.x2 - 0.1) / cellW));
                const r0 = Math.max(0, Math.floor(r.y1 / cellH));
                const r1 = Math.min(gh - 1, Math.floor(Math.max(0, r.y2 - 0.1) / cellH));
                for (let y = r0; y <= r1; y++) {
                    for (let x = c0; x <= c1; x++) {
                        grid[y * gw + x] = 1;
                    }
                }
            }
            let covered = 0;
            for (let i = 0; i < grid.length; i++) covered += grid[i];
            const coverageRatio = covered / (gw * gh);

            // Detect overlapping interactive buttons
            const overlaps = [];
            for (let i = 0; i < buttons.length; i++) {
                for (let j = i + 1; j < buttons.length; j++) {
                    const a = buttons[i], b = buttons[j];
                    const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
                    const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
                    if (ix > 4 && iy > 4) {
                        overlaps.push({ a: a.text, b: b.text, ix, iy });
                    }
                }
            }

            return {
                viewport: { width: vw, height: vh },
                hudCoveragePct: Number((coverageRatio * 100).toFixed(2)),
                clippedCount: clipped.length,
                clipped,
                buttonCount: buttons.length,
                buttons,
                overlaps,
            };
        }""",
        tolerance_px,
    )


def count_visible_touch_controls(page: Page) -> int:
    """Heuristically count visible on-screen touch driving controls."""
    return int(
        page.evaluate(
            """() => {
                const re = /(gas|brake|nitro|boost|horn|left|right|steer|touch-btn|touch-control)/i;
                const els = Array.from(document.querySelectorAll('button, [role="button"], [data-touch], .touch-control, .touch-btn'));
                let count = 0;
                for (const el of els) {
                    const style = getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) < 0.05) continue;
                    const r = el.getBoundingClientRect();
                    if (r.width < 12 || r.height < 12) continue;
                    const sig = [
                        el.getAttribute('aria-label') || '',
                        el.getAttribute('data-action') || '',
                        el.getAttribute('data-testid') || '',
                        el.className || '',
                        el.innerText || '',
                    ].join(' ');
                    if (el.hasAttribute('data-touch') || re.test(sig)) {
                        count += 1;
                    }
                }
                return count;
            }"""
        )
    )


def check_devanagari_font_loaded(page: Page) -> dict[str, Any]:
    return page.evaluate(
        """async () => {
            if (document.fonts && document.fonts.ready) {
                await document.fonts.ready;
            }
            const loaded = [];
            for (const f of (document.fonts || [])) {
                if (f.status === 'loaded') loaded.push({ family: f.family, weight: f.weight });
            }
            const hasDevanagari = loaded.some((f) => /devanagari|noto/i.test(f.family));
            return { hasDevanagari, loadedCount: loaded.length, loaded };
        }"""
    )


# ---------------------------------------------------------------------------
# Storage / Persistence helpers (localStorage + IndexedDB `idb-keyval`)
# ---------------------------------------------------------------------------

def default_save_payload(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "coins": 0,
        "highScore": 0,
        "unlockedLevel": 1,
        "levelResults": {},
        "unlockedBikes": ["splendor_desi"],
        "selectedBike": "splendor_desi",
        "upgrades": {"engine": 0, "nitro": 0, "brakes": 0, "horn": 0},
        "soundEnabled": True,
        "graphicsTier": "medium",
        "bestStreak": 0,
    }
    base.update(overrides)
    return base


def clear_all_storage(page: Page) -> None:
    page.evaluate(
        """async () => {
            try { localStorage.clear(); } catch (e) {}
            try { sessionStorage.clear(); } catch (e) {}
            if (indexedDB && indexedDB.databases) {
                const dbs = await indexedDB.databases();
                await Promise.all(dbs.map((db) => new Promise((res) => {
                    if (!db.name) return res();
                    const req = indexedDB.deleteDatabase(db.name);
                    req.onsuccess = req.onerror = req.onblocked = () => res();
                })));
            } else {
                await new Promise((res) => {
                    const req = indexedDB.deleteDatabase('keyval-store');
                    req.onsuccess = req.onerror = req.onblocked = () => res();
                });
            }
        }"""
    )


def seed_save(page: Page, save_data: Mapping[str, Any], key: str = SAVE_KEY) -> None:
    """Seed both localStorage and idb-keyval store before app load via add_init_script."""
    raw = json.dumps(save_data)
    page.evaluate(
        """async ([k, jsonStr]) => {
            try { localStorage.setItem(k, jsonStr); } catch (e) {}
            try {
                const val = JSON.parse(jsonStr);
                await new Promise((resolve) => {
                    const openReq = indexedDB.open('keyval-store', 1);
                    openReq.onupgradeneeded = () => {
                        const db = openReq.result;
                        if (!db.objectStoreNames.contains('keyval')) {
                            db.createObjectStore('keyval');
                        }
                    };
                    openReq.onsuccess = () => {
                        const db = openReq.result;
                        try {
                            const tx = db.transaction('keyval', 'readwrite');
                            tx.objectStore('keyval').put(val, k);
                            tx.oncomplete = () => { db.close(); resolve(true); };
                            tx.onerror = () => { db.close(); resolve(false); };
                        } catch (e) { db.close(); resolve(false); }
                    };
                    openReq.onerror = () => resolve(false);
                });
            } catch (e) {}
        }""",
        [key, raw],
    )


def read_persisted_save(page: Page, key: str = SAVE_KEY) -> dict[str, Any] | None:
    return page.evaluate(
        """async (k) => {
            let idbVal = null;
            try {
                idbVal = await new Promise((resolve) => {
                    const req = indexedDB.open('keyval-store');
                    req.onsuccess = () => {
                        const db = req.result;
                        if (!db.objectStoreNames.contains('keyval')) {
                            db.close();
                            return resolve(null);
                        }
                        try {
                            const tx = db.transaction('keyval', 'readonly');
                            const g = tx.objectStore('keyval').get(k);
                            g.onsuccess = () => { db.close(); resolve(g.result ?? null); };
                            g.onerror = () => { db.close(); resolve(null); };
                        } catch (e) { db.close(); resolve(null); }
                    };
                    req.onerror = () => resolve(null);
                });
            } catch (e) {}
            if (idbVal && typeof idbVal === 'object') return { source: 'idb', data: idbVal };
            try {
                const raw = localStorage.getItem(k);
                if (raw) return { source: 'localStorage', data: JSON.parse(raw) };
            } catch (e) {}
            return null;
        }""",
        key,
    )


# ---------------------------------------------------------------------------
# Assertion helpers
# ---------------------------------------------------------------------------

def is_finite_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def assert_finite_bike(state: Mapping[str, Any], min_y: float = -3.0, max_y: float = 25.0) -> dict[str, Any]:
    bike = state.get("bike")
    assert isinstance(bike, dict), f"Missing bike object in state: {state!r}"
    for key in ("x", "y", "z", "yaw", "speed"):
        assert is_finite_number(bike.get(key)), f"bike.{key} is not finite: {bike!r}"
    assert min_y <= bike["y"] <= max_y, f"bike.y out of road bounds [{min_y}, {max_y}]: {bike['y']}"
    return bike


def assert_no_fatal_errors(
    session: BrowserSession,
    allow_patterns: Iterable[str] = (),
) -> None:
    allowed = [re.compile(p, re.IGNORECASE) for p in allow_patterns]

    def _is_allowed(msg: str) -> bool:
        return any(r.search(msg) for r in allowed)

    bad_page = [e for e in session.page_errors if not _is_allowed(e)]
    bad_console = [e for e in session.console_errors if not _is_allowed(e)]
    assert not bad_page, f"Uncaught page errors detected: {bad_page!r}"
    assert not bad_console, f"Console errors detected: {bad_console!r}"


def read_active_errors(state: Mapping[str, Any]) -> list[Any]:
    errs = state.get("activeErrors")
    if errs is None:
        return []
    return list(errs) if isinstance(errs, (list, tuple)) else [errs]
