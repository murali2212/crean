# Crean — desktop app UI (red + black)

Front end only. Everything runs on mock data in `src/data.ts`. Anything not real (payments, session billing, sharing) is labelled **Simulated** in the UI.

## Run it

You need Node.js 18 or newer.

```bash
npm install
npm run dev        # opens in the browser at http://localhost:5173
npm run app        # builds, then opens it as a Windows desktop window (Electron)
npm run app:dev    # desktop window with live reload while you edit
```

## What's inside

| Path | What it is |
| --- | --- |
| `src/styles.css` | All colours, type and spacing as tokens at the top (`--red`, `--bg`, …). Change the look here. |
| `src/data.ts` | Mock projects, apps, renders, files, transactions and the product rules (15-min credit, 20-min idle, 5-min offline, ₹3,000 limit). |
| `src/store.tsx` | App state and actions: navigation, launching apps, one-app-at-a-time, credit check, covers, dialogs. Replace the mock actions with real service calls. |
| `src/components/` | Top nav, session bar, cards (project covers, app posters, renders, files), dialogs, small UI parts. |
| `src/pages/` | Home, Apps, Projects, Project page (6 tabs), Cloud Drive, Renders, Credits & billing, Settings. |
| `electron/main.cjs` | Minimal desktop window. Tray, start-with-Windows and native app windows are still to do. |

## Rules the UI already follows

- Prepaid ₹ wallet, billed per minute.
- You need at least 15 minutes of credit to open an app.
- One app at a time: launching a second app asks to stop the first.
- Sessions stop at ₹0, after 20 min idle, at the spending limit, or after 5 min offline.
- Payments never show a fake success.
- Cloud Drive shows as drive D:.
