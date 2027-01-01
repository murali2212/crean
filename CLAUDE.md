# Crean app

Windows desktop app: cloud drive + cloud apps (Blender, DaVinci Resolve) on rented GPUs, prepaid in rupees.
Sibling product "Crean Assistant" lives in `A:\crean assistant` and is separate.

## Recall
Query the graph, do not read the plans: `graphify-out/graph.json` (`/graphify query "..."` from this folder).
The plans in `docs/` say Crean; "Evify" was the earlier working name. Round 5 (2026-11-13): no workspace inside Crean; apps open as native windows; background service, tray panel, optional overlay, Control Center (plan section S8).

## Rules
- Look: warm light paper with near-black ink and one orange accent (the workspace alone is dark). Fonts: Urbanist for text, JetBrains Mono for numbers and small labels, bundled via @fontsource-variable. Keep it minimal: one main action per screen, no dashboards of tiles.
- Brand lives only in `brand/brand.json` and `brand/` images. No brand name in package names, env vars, schemas, or buckets.
- The end user never does a manual step (no website flow, no IPs, no ports, no second app).
- Money is integer paise. The wallet never goes negative. Billing is metered by the control plane, never by the node.
- Secrets in `.env` only (gitignored).

## Layout
- `services/control/` FastAPI control plane. `control/core.py`: wallet, launch gate, meter, reconciler. `control/nodes.py`: agent reports, health gate, lease, provider scores. `control/providers/` one file per GPU cloud (mock, aws). Adapters with mocks: `payments.py` (Razorpay), `storage_creds.py` (S3 STS), `auth.py` (Supabase).
- `agent/` node agent (stdlib Python) that runs on every GPU machine; the mock cloud runs it with simulated hardware.
- `images/windows-node/build.ps1` prepares the node image. `docs/CONNECT_PROVIDERS.md`: what to set to switch each mock to the real provider.
- `apps/desktop/` Electron + React. `electron/`: background service (`main.cjs`), sign-in tokens (`session.cjs`), drive letter (`drive.cjs`, rclone + WinFsp), stream client (`stream.cjs`, Moonlight). UI rebuilt from the design files lives in `src/design.tsx`, `src/theme.css`, `src/pages/HomeScreen.tsx`; screens not yet rebuilt render inside `.legacy` with `styles.css`.
- `brand/` name and logos.

## Run (dev)
**"Run the app" / "run Crean" means the NEW UI in `A:\crean app`** (red + black, since 2026-11-24), not `apps/desktop` here, which is the old UI kept only for its Electron services until they move over. Node is in `B:\js` (Git Bash: `export PATH=/b/js:$PATH`). Port 5173 is often taken, so use 5174:
```bash
cd "/a/ui crean app" && npx concurrently -k "vite --port 5174 --strictPort" "wait-on http://localhost:5174 && cross-env CREAN_DEV_URL=http://localhost:5174 electron ."
```
Old UI and the control plane:
```bash
uv run --directory services/control --env-file dev.env --env-file .env python -m uvicorn control.app:create_app --factory --port 8787
```
```bash
npm --prefix apps/desktop run dev
```
```bash
npm --prefix apps/desktop run app
```
Tests: `uv run --directory services/control pytest -q` and `uv run --directory agent --with pytest pytest -q`

## Known shortcuts (search the code for `shortcut:`)
SQLite instead of Supabase Postgres, drive on local disk unless CONTROL_S3_BUCKET is set in `services/control/.env`, one local dev user (`CONTROL_AUTH=none`; `mock` tries the sign-in flow), mock GPU cloud, mock payments (test checkout page), dev checkout loads the Vite dev server.
