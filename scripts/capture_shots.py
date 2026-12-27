#!/usr/bin/env python3
"""Deterministic multi-viewport WebGL2 screenshot & perf capture for KANPUR RUSH.

Serves `kanpur-rush/dist/` over local HTTP (127.0.0.1:0), launches Chromium with
SwiftShader WebGL2 flags (matching TEST_INFRA.md), captures the 14 canonical Round 2
audit shots, records `window.__KANPUR_RUSH__.getPerf()`, timing, and console/page
errors, and writes `perf_summary.json` alongside the PNGs.
"""

from __future__ import annotations

import argparse
import functools
import http.server
import json
import mimetypes
import os
import shutil
import socketserver
import threading
import time
from pathlib import Path
from typing import Any

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

CHROMIUM_ARGS: list[str] = [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu-sandbox",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--use-angle=swiftshader-webgl",
    "--enable-unsafe-swiftshader",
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

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DIST = PROJECT_ROOT / "dist"
DEFAULT_OUT = PROJECT_ROOT / "artifacts" / "screenshots" / "round2"

SHOTS: list[dict[str, Any]] = [
    {"file": "menu.png", "shot": "menu", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "main_road.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "main_road_med.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "medium", "input": "pc", "has_touch": False},
    {"file": "main_road_low.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "low", "input": "pc", "has_touch": False},
    {"file": "road_detail.png", "shot": "road_detail", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "road_detail_med.png", "shot": "road_detail", "w": 1280, "h": 720, "tier": "medium", "input": "pc", "has_touch": False},
    {"file": "road_detail_low.png", "shot": "road_detail", "w": 1280, "h": 720, "tier": "low", "input": "pc", "has_touch": False},
    {"file": "road_detail_dusk.png", "shot": "road_detail", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 7},
    {"file": "shortcut_gali.png", "shot": "shortcut_gali", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "dusk_main_road.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 7},
    {"file": "dusk_main_road_low.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "low", "input": "pc", "has_touch": False, "level": 7},
    {"file": "route_identity_l1.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 1, "hide_hud": True},
    {"file": "route_identity_l2.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 2, "hide_hud": True},
    {"file": "route_identity_l3.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 3, "hide_hud": True},
    {"file": "route_identity_l4.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 4, "hide_hud": True},
    {"file": "route_identity_l5.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 5, "hide_hud": True},
    {"file": "route_identity_l6.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 6, "hide_hud": True},
    {"file": "route_identity_l7.png", "shot": "main_road", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 7, "hide_hud": True},
    {"file": "police_chase.png", "shot": "police_chase", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "challan.png", "shot": "challan", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "delivery_done.png", "shot": "delivery_done", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "garage.png", "shot": "garage", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "widescreen.png", "shot": "widescreen", "w": 1920, "h": 810, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "mobile_playing.png", "shot": "main_road", "w": 915, "h": 412, "tier": "medium", "input": "touch", "has_touch": True},
    {"file": "mobile_compact.png", "shot": "main_road", "w": 844, "h": 390, "tier": "low", "input": "touch", "has_touch": True},
    {"file": "market_showcase.png", "shot": "market_showcase", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "material_showcase.png", "shot": "material_showcase", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
    {"file": "contact_showcase_medium.png", "shot": "material_showcase", "w": 1280, "h": 720, "tier": "medium", "input": "pc", "has_touch": False},
    {"file": "contact_showcase_low.png", "shot": "material_showcase", "w": 1280, "h": 720, "tier": "low", "input": "pc", "has_touch": False},
    {"file": "river_reflection_high.png", "shot": "reflection_showcase", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False, "level": 7},
    {"file": "river_reflection_medium.png", "shot": "reflection_showcase", "w": 1280, "h": 720, "tier": "medium", "input": "pc", "has_touch": False, "level": 7},
    {"file": "river_reflection_low.png", "shot": "reflection_showcase", "w": 1280, "h": 720, "tier": "low", "input": "pc", "has_touch": False, "level": 7},
    {"file": "drop_gate.png", "shot": "drop_gate", "w": 1280, "h": 720, "tier": "high", "input": "pc", "has_touch": False},
]


def launch_browser(playwright: Any) -> Any:
    """Launch Playwright's Chromium, preferring the installed Termux browser when present."""
    launch_options: dict[str, Any] = {"headless": True, "args": CHROMIUM_ARGS}
    executable = os.environ.get("CHROMIUM_BIN") or shutil.which("chromium-browser") or shutil.which("chromium")
    if executable:
        launch_options["executable_path"] = executable
        browser_env = os.environ.copy()
        launch_options["env"] = browser_env
    return playwright.chromium.launch(**launch_options)


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        pass


class StaticDistServer:
    def __init__(self, directory: Path) -> None:
        self.directory = directory
        handler = functools.partial(_QuietHandler, directory=str(directory))
        self.httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
        self.httpd.allow_reuse_address = True
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    def __enter__(self) -> "StaticDistServer":
        self.thread.start()
        return self

    def __exit__(self, *args: Any) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=3)


def measure_image_stddev(png_path: Path) -> float:
    with Image.open(png_path) as img:
        rgb = img.convert("RGB")
        stat = ImageStat.Stat(rgb)
        return round(sum(stat.stddev) / 3.0, 2)


def capture_one(browser: Any, base_url: str, spec: dict[str, Any], out_dir: Path) -> dict[str, Any]:
    t0 = time.monotonic()
    console_errors: list[str] = []
    console_warnings: list[str] = []
    page_errors: list[str] = []

    context = browser.new_context(
        viewport={"width": spec["w"], "height": spec["h"]},
        has_touch=spec["has_touch"],
        is_mobile=spec["has_touch"],
        device_scale_factor=1,
    )
    page = context.new_page()
    page.on(
        "console",
        lambda msg: (
            console_errors.append(msg.text)
            if msg.type == "error"
            else console_warnings.append(msg.text)
            if msg.type == "warning"
            else None
        ),
    )
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    level_query = f"&level={spec['level']}" if spec.get("level") else ""
    url = f"{base_url}/?shot={spec['shot']}&tier={spec['tier']}&input={spec['input']}&capture=1{level_query}"
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_function("() => window.__KANPUR_RUSH__ && window.__KANPUR_RUSH__.ready === true", timeout=60000)

    # Wait for fonts and 1 settled animation frame (setShot already rendered synchronously)
    page.evaluate(
        """() => Promise.resolve(document.fonts ? document.fonts.ready : null)"""
    )
    page.wait_for_timeout(120)
    canvas_capture = page.evaluate(
        """async () => {
            const canvas = document.getElementById('game-canvas');
            if (!canvas || canvas.width < 1 || canvas.height < 1) return null;
            const image = document.createElement('img');
            image.id = 'kanpur-webgl-capture-image';
            image.alt = 'Captured 3D game frame';
            image.decoding = 'sync';
            image.src = canvas.toDataURL('image/png');
            await image.decode();
            image.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:fill;z-index:0;pointer-events:none';
            canvas.style.visibility = 'hidden';
            canvas.insertAdjacentElement('afterend', image);
            return { width: canvas.width, height: canvas.height };
        }"""
    )
    if spec.get("hide_hud"):
        page.locator("#hud-root").evaluate("root => root.style.setProperty('display', 'none', 'important')")

    perf = page.evaluate("() => window.__KANPUR_RUSH__.getPerf()")
    state = page.evaluate(
        """() => {
            const s = window.__KANPUR_RUSH__.getState();
            return {
                fsmState: s.fsmState,
                missionId: s.missionId,
                qualityTier: s.qualityTier,
                inputMode: s.inputMode,
                activeErrors: s.activeErrors,
            };
        }"""
    )

    out_path = out_dir / spec["file"]
    page.screenshot(path=str(out_path), timeout=90000, animations="disabled")
    dur_ms = round((time.monotonic() - t0) * 1000, 1)
    stddev = measure_image_stddev(out_path)
    context.close()

    return {
        "file": spec["file"],
        "path": str(out_path),
        "shot": spec["shot"],
        "viewport": f"{spec['w']}x{spec['h']}",
        "tier": spec["tier"],
        "input": spec["input"],
        "hasTouch": spec["has_touch"],
        "captureMs": dur_ms,
        "imageStdDev": stddev,
        "perf": perf,
        "state": state,
        "consoleErrors": console_errors,
        "consoleWarningsCount": len(console_warnings),
        "pageErrors": page_errors,
        "webglCapture": canvas_capture,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Capture Round 2 KANPUR RUSH screenshots.")
    parser.add_argument("--dist", type=Path, default=DEFAULT_DIST)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--only", type=str, default="", help="Comma-separated filenames to capture")
    args = parser.parse_args()

    if not (args.dist / "index.html").is_file():
        print(f"ERROR: dist bundle missing at {args.dist}. Run `pnpm build` first.")
        return 2

    args.out.mkdir(parents=True, exist_ok=True)
    only_set = {s.strip() for s in args.only.split(",") if s.strip()}
    selected = [s for s in SHOTS if not only_set or s["file"] in only_set]

    records: list[dict[str, Any]] = []
    t_all = time.monotonic()
    with StaticDistServer(args.dist) as server:
        with sync_playwright() as p:
            browser = launch_browser(p)
            try:
                for spec in selected:
                    rec = capture_one(browser, server.url, spec, args.out)
                    records.append(rec)
                    pf = rec["perf"]
                    errs = len(rec["consoleErrors"]) + len(rec["pageErrors"]) + len(rec["state"]["activeErrors"])
                    print(
                        f"[{rec['file']}] {rec['viewport']} {rec['tier']}/{rec['input']} "
                        f"draws={pf.get('drawCalls')} tris={pf.get('triangles')} "
                        f"geos={pf.get('geometries')} tex={pf.get('textures')} dpr={pf.get('dpr')} "
                        f"std={rec['imageStdDev']} errs={errs} {rec['captureMs']}ms",
                        flush=True,
                    )
            finally:
                browser.close()

    total_errors = sum(
        len(r["consoleErrors"]) + len(r["pageErrors"]) + len(r["state"]["activeErrors"])
        for r in records
    )
    summary_path = args.out / "perf_summary.json"
    existing_by_file: dict[str, Any] = {}
    if only_set and summary_path.is_file():
        try:
            old = json.loads(summary_path.read_text(encoding="utf-8"))
            for item in old.get("shots", []):
                existing_by_file[item["file"]] = item
        except Exception:
            pass
    for r in records:
        existing_by_file[r["file"]] = r
    merged = [existing_by_file[s["file"]] for s in SHOTS if s["file"] in existing_by_file]

    summary = {
        "totalShots": len(merged),
        "totalErrors": sum(
            len(r["consoleErrors"]) + len(r["pageErrors"]) + len(r["state"]["activeErrors"])
            for r in merged
        ),
        "captureWallSec": round(time.monotonic() - t_all, 2),
        "shots": merged,
    }
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"\nSaved {len(records)} shot(s) + {summary_path} (totalErrors={total_errors}, wall={summary['captureWallSec']}s)")
    return 0 if total_errors == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
