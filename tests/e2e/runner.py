#!/usr/bin/env python3
"""CLI E2E test runner for KANPUR RUSH (Python Playwright + SwiftShader WebGL2).

Serves `kanpur-rush/dist/` on an ephemeral localhost port (unless `--url` is
provided), executes selected tiers (1|2|3|4|all), prints per-test PASS/FAIL/SKIP
summaries, writes JSON results under the scratch directory, and exits 0 only if
all executed tests pass.
"""

from __future__ import annotations

import argparse
import datetime
import json
import sys
import time
import traceback
from pathlib import Path
from typing import Callable

# Allow running directly as `python3 tests/e2e/runner.py`
_THIS_DIR = Path(__file__).resolve().parent
if str(_THIS_DIR) not in sys.path:
    sys.path.insert(0, str(_THIS_DIR))

from browser_helpers import (  # noqa: E402
    RESULTS_JSON,
    SCREENSHOT_DIR,
    SkipTest,
    StaticDistServer,
    TestContext,
    TestResult,
    TestSpec,
    launch_swiftshader_browser,
)
import test_tier1_features  # noqa: E402
import test_tier2_boundaries  # noqa: E402
import test_tier3_combinations  # noqa: E402
import test_tier4_scenarios  # noqa: E402

DEFAULT_DIST = _THIS_DIR.parent.parent / "dist"


def collect_tests(tier: str, name_filter: str | None = None) -> list[TestSpec]:
    all_specs: list[TestSpec] = [
        *test_tier1_features.get_tests(),
        *test_tier2_boundaries.get_tests(),
        *test_tier3_combinations.get_tests(),
        *test_tier4_scenarios.get_tests(),
    ]
    if tier != "all":
        want_tier = int(tier)
        all_specs = [t for t in all_specs if t.tier == want_tier]
    if name_filter:
        needle = name_filter.lower()
        all_specs = [
            t
            for t in all_specs
            if needle in t.test_id.lower()
            or needle in t.name.lower()
            or needle in t.group.lower()
        ]
    return all_specs


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run KANPUR RUSH opaque-box Python Playwright E2E tests.",
    )
    parser.add_argument(
        "--tier",
        choices=("1", "2", "3", "4", "all"),
        default="all",
        help="Which test tier to execute (default: all).",
    )
    parser.add_argument(
        "--dist",
        type=Path,
        default=DEFAULT_DIST,
        help=f"Path to built dist/ directory (default: {DEFAULT_DIST}).",
    )
    parser.add_argument(
        "--url",
        type=str,
        default=None,
        help="Optional already-running base URL (skips starting local http.server).",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=0,
        help="Port for local static server (default: 0 ephemeral).",
    )
    parser.add_argument(
        "--filter",
        type=str,
        default=None,
        help="Run only tests whose ID, group, or name contains this substring.",
    )
    parser.add_argument(
        "--json-out",
        type=Path,
        default=RESULTS_JSON,
        help=f"Path for JSON report (default: {RESULTS_JSON}).",
    )
    parser.add_argument(
        "--screenshot-dir",
        type=Path,
        default=SCREENSHOT_DIR,
        help=f"Directory for captured screenshots (default: {SCREENSHOT_DIR}).",
    )
    parser.add_argument(
        "--no-screenshots",
        action="store_true",
        help="Delete captured PNGs after non-blank PIL verification.",
    )
    parser.add_argument(
        "--headed",
        action="store_true",
        help="Run Chromium headed instead of headless.",
    )
    parser.add_argument(
        "--fail-on-skip",
        action="store_true",
        help="Treat SKIP results as non-zero exit code.",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List matching tests and exit 0 without launching a browser.",
    )
    return parser.parse_args(argv)


def _run_one(spec: TestSpec, ctx: TestContext) -> TestResult:
    start = time.monotonic()
    try:
        spec.fn(ctx)
        dur = round(time.monotonic() - start, 3)
        return TestResult(
            test_id=spec.test_id,
            tier=spec.tier,
            group=spec.group,
            name=spec.name,
            status="PASS",
            duration_sec=dur,
        )
    except SkipTest as exc:
        dur = round(time.monotonic() - start, 3)
        return TestResult(
            test_id=spec.test_id,
            tier=spec.tier,
            group=spec.group,
            name=spec.name,
            status="SKIP",
            duration_sec=dur,
            message=str(exc),
        )
    except Exception as exc:  # noqa: BLE001
        dur = round(time.monotonic() - start, 3)
        tb_tail = "".join(traceback.format_exception_only(type(exc), exc)).strip()
        return TestResult(
            test_id=spec.test_id,
            tier=spec.tier,
            group=spec.group,
            name=spec.name,
            status="FAIL",
            duration_sec=dur,
            message=tb_tail,
            details={"traceback": traceback.format_exc(limit=8)},
        )


def _write_report(
    out_path: Path,
    *,
    tier: str,
    target: str,
    results: list[TestResult],
    total_sec: float,
) -> dict:
    passed = sum(1 for r in results if r.status == "PASS")
    failed = sum(1 for r in results if r.status == "FAIL")
    skipped = sum(1 for r in results if r.status == "SKIP")
    by_tier: dict[str, dict[str, int]] = {}
    for r in results:
        bucket = by_tier.setdefault(f"tier_{r.tier}", {"pass": 0, "fail": 0, "skip": 0, "total": 0})
        bucket[r.status.lower()] += 1
        bucket["total"] += 1

    report = {
        "schema_version": 1,
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "tier": tier,
        "target": target,
        "duration_sec": round(total_sec, 3),
        "summary": {
            "total": len(results),
            "passed": passed,
            "failed": failed,
            "skipped": skipped,
            "by_tier": by_tier,
        },
        "tests": [r.to_dict() for r in results],
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def _execute_suite(
    specs: list[TestSpec],
    base_url: str,
    args: argparse.Namespace,
) -> list[TestResult]:
    from playwright.sync_api import sync_playwright

    results: list[TestResult] = []
    with sync_playwright() as pw:
        browser = launch_swiftshader_browser(pw, headless=not args.headed)
        try:
            ctx = TestContext(
                browser=browser,
                base_url=base_url,
                save_screenshots=not args.no_screenshots,
                screenshot_dir=args.screenshot_dir,
            )
            for idx, spec in enumerate(specs, start=1):
                res = _run_one(spec, ctx)
                results.append(res)
                tag = res.status.ljust(4)
                line = f"[{idx:02d}/{len(specs):02d}] {tag} {spec.test_id} (T{spec.tier} {spec.group}): {spec.name} [{res.duration_sec:.2f}s]"
                print(line, flush=True)
                if res.message:
                    print(f"       -> {res.message}", flush=True)
        finally:
            browser.close()
    return results


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    specs = collect_tests(args.tier, args.filter)

    if args.list:
        for spec in specs:
            print(f"{spec.test_id}\tT{spec.tier}\t{spec.group}\t{spec.name}")
        print(f"Total: {len(specs)} tests")
        return 0

    if not specs:
        print("No tests matched the requested tier/filter.", file=sys.stderr)
        return 2

    t0 = time.monotonic()
    target = args.url or str(args.dist.resolve())
    print(f"KANPUR RUSH E2E Runner — tier={args.tier}, tests={len(specs)}, target={target}", flush=True)

    run_fn: Callable[[str], list[TestResult]] = lambda url: _execute_suite(specs, url, args)

    if args.url:
        results = run_fn(args.url)
    else:
        if not args.dist.is_dir():
            print(
                f"ERROR: dist directory not found: {args.dist.resolve()}\n"
                "Build the app first (e.g., `cd kanpur-rush && pnpm build`) or pass --url / --dist.",
                file=sys.stderr,
            )
            return 2
        with StaticDistServer(args.dist, port=args.port) as srv:
            print(f"Serving {args.dist.resolve()} at {srv.base_url}", flush=True)
            results = run_fn(srv.base_url)

    total_sec = time.monotonic() - t0
    report = _write_report(args.json_out, tier=args.tier, target=target, results=results, total_sec=total_sec)
    summary = report["summary"]
    print(
        "\nSummary: "
        f"{summary['passed']} PASS, {summary['failed']} FAIL, {summary['skipped']} SKIP "
        f"({summary['total']} total) in {total_sec:.2f}s",
        flush=True,
    )
    print(f"Report written to: {args.json_out}", flush=True)

    if summary["failed"] > 0:
        return 1
    if args.fail_on_skip and summary["skipped"] > 0:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
