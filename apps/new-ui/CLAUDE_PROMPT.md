# Prompt for Claude Code

Paste everything below the line into Claude Code, opened in this folder (`A:\crean app`).

---

You're working on **Crean**, a Windows desktop app that streams cloud-GPU creative apps (Blender and DaVinci Resolve now, Unreal Engine coming soon) and gives each user a Cloud Drive that shows on their PC as drive **D:**. This folder holds the finished **UI** (React 18 + TypeScript + Vite, wrapped in Electron). It runs on mock data. Your job is to keep the design exactly as it is and grow it into the real app, one step at a time.

## First, read before you change anything
1. Read `README.md`, then `src/styles.css`, `src/data.ts`, `src/store.tsx`, and skim `src/components/` and `src/pages/`.
2. Run `npm install` and `npm run dev`, open every page (Home, Apps, Projects, a project page and all 6 tabs, Cloud Drive, Renders, Credits & billing, Settings), and try the dialogs: Add credits, Add/Change cover, launching a second app while one runs.
3. Tell me in 5–8 lines what you found and anything that looks broken. Then wait for my OK.

## Design rules (do not break these)
- **Look:** black background `#0A0A0A`, red `#E3262F` only for primary buttons, the selected tab or menu item, the live dot and progress. Font Archivo, numbers in JetBrains Mono. All colours come from the tokens at the top of `src/styles.css`. No new colours, no new fonts, no gradients except project covers.
- **Layout:** top menu (Home, Apps, Projects, Cloud Drive, Renders) with credits pill, notifications and the red **M** account button. Home is a streaming-style page: big banner for the last project, then rows of cards (Continue working, Your apps, Renders, Recent files). A session bar sits at the bottom while an app runs.
- **Projects have covers** with the project name written on them like a poster. A project without a cover shows the dashed card with **+ Add cover**.
- **Accessibility:** small text at least 4.5:1 contrast, every icon button has an `aria-label`, keyboard focus is visible, and `prefers-reduced-motion` turns animation off.
- Keep components small. Don't add a UI library, CSS framework or router unless I agree first.

## Product rules (enforced in `src/store.tsx` — keep them)
- Prepaid ₹ wallet, billed **per minute** while an app runs.
- An app opens only with at least **15 minutes of credit**; otherwise show the "Not enough credit" dialog.
- **One app at a time.** Launching a second asks "Stop X and launch Y?".
- Sessions stop automatically at **₹0**, after **20 min idle**, at the **spending limit**, or after **5 min offline**.
- Apps open as their **own native windows**. There is no in-app workspace. Crean lives in the **system tray**; the floating overlay is **off by default**.
- **Never show a fake payment success.** Anything not real yet is labelled **Simulated**.

## Next steps (one at a time; show me each before the next)
1. **Desktop shell** (`electron/main.cjs`): system tray icon and menu (Open Crean, running session with time and cost, Stop, Quit), closing the window keeps Crean in the tray, optional start with Windows, single instance.
2. **Services layer:** create `src/services/` with typed interfaces for sessions, billing, Cloud Drive, renders and projects. Move the mock data behind these interfaces so pages never import `data.ts` directly. Keep a mock implementation so the UI still runs without a backend.
3. **Real data:** connect the services to the backend I point you to. Ask me for API details; don't invent endpoints.
4. **Empty, loading and error states** for every page (no projects yet, offline, payment failed, render failed), in the same style.
5. **Window size:** make sure everything works from 1100×700 up to full screen.

After each step run `npm run build` and fix every TypeScript error before you tell me it's done.
