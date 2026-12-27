# KANPUR RUSH — Python Playwright E2E Test Suite

Requirement-driven, opaque-box browser E2E suite verifying the built `kanpur-rush/dist/` bundle under headless Chromium with WebGL2 (SwiftShader ANGLE).

See `/home/antigravity/TEST_INFRA.md` for the full F1–F22 coverage matrix, contract expectations, and tier specifications.

## Prerequisites (Already Installed on This VM)

- Python: `/opt/pyenv/shims/python3` (`3.12.16`)
- Python Playwright (`1.65.2`) + Chromium (`/opt/ms-playwright/chromium-1255`)
- Pillow / `PIL` (`13.0.0`)

No Node Playwright installation is needed.

## Usage

```bash
# List all 90 tests without launching Chromium
/opt/pyenv/shims/python3 /home/antigravity/kanpur-rush/tests/e2e/runner.py --list

# Run all 4 tiers against kanpur-rush/dist/
/opt/pyenv/shims/python3 /home/antigravity/kanpur-rush/tests/e2e/runner.py --tier all

# Run a specific tier (1, 2, 3, or 4)
/opt/pyenv/shims/python3 /home/antigravity/kanpur-rush/tests/e2e/runner.py --tier 1

# Filter by ID, group, or name substring
/opt/pyenv/shims/python3 /home/antigravity/kanpur-rush/tests/e2e/runner.py --tier all --filter challan

# Run against an already-running preview server
/opt/pyenv/shims/python3 /home/antigravity/kanpur-rush/tests/e2e/runner.py --url http://127.0.0.1:4173 --tier 1

# Skip saving PNG screenshots to disk (still validates PIL variance)
/opt/pyenv/shims/python3 /home/antigravity/kanpur-rush/tests/e2e/runner.py --tier all --no-screenshots

# Treat SKIP results as failure (strict CI mode)
/opt/pyenv/shims/python3 /home/antigravity/kanpur-rush/tests/e2e/runner.py --tier all --fail-on-skip
```

## Layout

- `runner.py` — CLI entry point serving `dist/` on an ephemeral localhost port + writing JSON report.
- `browser_helpers.py` — Reusable SwiftShader WebGL2 launcher, error collectors, `window.__KANPUR_RUSH__` helpers, PIL blank-frame checks, HUD coverage & clipping checks, IndexedDB/`localStorage` helpers.
- `test_tier1_features.py` — **Tier 1** (41 tests): Boot/Menu, Levels 1–7, Controls/Physics, Tang Gali Shortcut, Police/₹500 Challan, Delivery/Timer, Garage/Presets, Audio/PC vs Touch.
- `test_tier2_boundaries.py` — **Tier 2** (30 tests): Zero/partial challan clamp, economy bounds, timer expiry/`SHIFT_OVER`, `Esc` modal stack & blur/visibility auto-pause, input stress, resize extremes, corrupt save & invalid query params, offline check.
- `test_tier3_combinations.py` — **Tier 3** (12 tests): Cross-feature pairwise interactions (chase+shortcut, horn+animal, cooldown anti-double-challan, preset switch mid-run, resize mid-chase, upgrade+physics, etc.).
- `test_tier4_scenarios.py` — **Tier 4** (7 journeys): Full PC `16:9`, PC `21:9`, mobile `915×412` touch, reload persistence, arrest→challan→recovery→delivery, garage upgrade persistence, all 8 `?shot=` views matrix.

## Outputs & Hygiene

All temporary artifacts are stored under `/home/antigravity/.gemini/jetski/scratch/teamwork_tmp/e2e/` (never `/tmp`):

- JSON report: `/home/antigravity/.gemini/jetski/scratch/teamwork_tmp/e2e/results.json`
- Screenshots: `/home/antigravity/.gemini/jetski/scratch/teamwork_tmp/e2e/screenshots/*.png`

## Exit Codes

- `0` — All executed tests passed (and if `--fail-on-skip` is set, zero skips).
- `1` — One or more tests failed (or skipped with `--fail-on-skip`).
- `2` — Configuration error (missing `dist/` directory or no tests matched filter).
