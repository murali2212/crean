# Cura app

Windows desktop app: cloud drive + cloud apps (Blender, DaVinci Resolve) on rented GPUs, prepaid in rupees.
Sibling product "Cura Assistant" lives in `A:\cura assistant` and is separate.

## Recall
Query the graph, do not read the plans: `graphify-out/graph.json` (`/graphify query "..."` from this folder).
The plans in `docs/` say Cura; "Evify" was the earlier working name. Round 5 (2026-11-13): no workspace inside Cura; apps open as native windows; background service, tray panel, optional overlay, Control Center (plan section S8).

## Rules
- Look: warm light paper with near-black ink and one orange accent (the workspace alone is dark). Fonts: Urbanist for text, JetBrains Mono for numbers and small labels, bundled via @fontsource-variable. Keep it minimal: one main action per screen, no dashboards of tiles.
- Brand lives only in `brand/brand.json` and `brand/` images. No brand name in package names, env vars, schemas, or buckets.
- The end user never does a manual step (no website flow, no IPs, no ports, no second app).
- Money is integer paise. The wallet never goes negative. Billing is metered by the control plane, never by the node.
- Secrets in `.env` only (gitignored).

## Layout
- `services/control/` FastAPI control plane. `control/core.py` holds wallet, launch gate, meter. `control/providers/` has one file per GPU cloud.
- `apps/desktop/` Electron + React launcher.
- `brand/` name and logos.

## Run (dev)
```bash
uv run --directory services/control --env-file dev.env python -m uvicorn control.app:create_app --factory --port 8787
```
```bash
npm --prefix apps/desktop run dev
```
```bash
npm --prefix apps/desktop run app
```
Tests: `uv run --directory services/control pytest -q`

## Known shortcuts (search the code for `shortcut:`)
SQLite instead of Supabase Postgres, one local dev user instead of real auth, mock GPU providers, dev top-up instead of Razorpay, launcher loads the Vite dev server.
