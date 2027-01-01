# Crean — Production Plan

Approved 2026-11-13. Companion document: `MVP_PLAN.md`. Sections marked SHARED and COMPETITION appear in both.

## Context

You gave me the strategy document for the product, then called Evify and now named Crean, and asked for two build plans: full production with security, and an MVP. You then corrected the product shape. This revision rebuilds both plans around that correction.

**The product, in your words, restated:** a Windows desktop app. Install it and everything sets itself up. A new drive appears in File Explorer next to C:. Drop files on it and they live in the cloud, not on your disk. Launch Blender or DaVinci Resolve from Crean and it opens as a normal Windows app window, running on a cloud GPU, with that same drive already attached. Crean keeps running in the background, in the system tray. No website, no IP addresses, no ports, no second streaming app, no workspace to work inside.

| Decision | Answer |
|---|---|
| Builder | Solo + AI agents |
| Form | Windows desktop app. Web is only a download page |
| MVP apps | Blender **and DaVinci Resolve** |
| First market | India |
| Location | `A:\crean-app` |
| Name | Crean (renamed from the working name Evify on 2026-11-13). Brand stays swappable in one place |

Nothing for Crean existed in the workspace when this plan was written (searched). Clean start.

---

## Coverage check: everything you listed

| Your point | Status | Where |
|---|---|---|
| Desktop app, sets itself up on install | **Changed** (was web-first) | S1, B4 |
| New drive letter in Explorer = cloud storage | **Added** | S2 |
| Dropped files leave local disk, free up space | **Added** ("Offload", delete only after verified upload) | S2 |
| Stream inside our app, no separate app, no manual ports | **Changed** (stream client is bundled and driven by the app) | S4, S5 |
| App opens in its own window, launcher can close | **Added** | S4 |
| Mode 1: use drive files without loading your PC | **Added, with a correction** | S3, Correction 1 |
| Mode 2: Blender, Unreal, Resolve run in the cloud | Included. Blender + Resolve in MVP, Unreal in P3 | S3, B2 |
| Games later | **Added** to roadmap P6, with licensing note | A5 |
| Multi-cloud adapter, India primary, fallback | **Added** (provider adapter + latency-gated routing) | S6, Correction 4 |
| Windows Server nodes with virtual display driver | **Added** | S5 |
| File sync to Cloudflare R2, zero egress | **Added, improved** (live drive, not zip-on-close) | S2, Correction 3 |
| Prepaid wallet, 60-second balance check, auto-kill, save first | Was included. Now explicit, plus a dead-man switch | S7 |
| Auto-save and shut down after 20 minutes idle | Was included (15 min). Now 20 min, export-aware | S7 |
| Dynamic port and firewall layer | **Added** (connection broker) | S5 |
| GPU pass-through node verification filter | **Added** (node health gate) | S6 |
| Drag files in, they appear as a drive inside the cloud machine | **Added** (same drive mounts on both sides) | S2 |
| 4-step path from click to 60 FPS stream | **Added** | S4 |
| DaVinci Resolve in the MVP | **Added** | B2, B5, B6 |
| Apps section: double-click a built-in app to run it in the cloud | **Added** (round 3) | S3, S4 |
| Credits required before a cloud app starts | **Added** (round 3, launch gate) | S4, S7 |
| Apps on the user's own PC keep using their own CPU and GPU | **Confirmed** (round 3) | S3 |
| Users install their own apps on the cloud later | **Added** to roadmap P3 | A5 |
| Internet speed shown in the corner | **Changed** (round 5): in the tray panel and the Control Center; over apps only through the optional overlay | S8 |
| Research the competitors and find how to beat them | **Added** (round 4, checked against live sources) | COMPETITION section |
| No Creative Workspace: no app inside Crean, no browser, no remote-desktop window | **Confirmed** (round 5). The plans never had one; the app's current code prototype does, and it goes | S4, S8 |
| Launched apps open as normal Windows windows, running in the cloud | **Changed** (round 5): one native window per app, with its own name, icon and taskbar entry | S4, S5 |
| Crean keeps running in the background and manages machines, resources, storage, network, billing and sessions | **Added** (round 5) | S8 |
| System tray panel | **Added** (round 5) | S8 |
| Optional floating performance overlay, off by default | **Added** (round 5) | S8 |
| Crean Control Center, separate from the apps | **Added** (round 5) | S8 |
| 7-step flow from launch to background monitoring | **Added** (round 5) | S4 |

## Seven corrections you need to know before approving

1. **Agreed rule (your round-3 answer): where an app is started decides whose hardware it uses.** An app installed on the user's own PC and started from Windows uses their own CPU and GPU, as normal. An app launched from the **Applications** section of the Crean Control Center runs in the cloud and uses none of their hardware. The cloud drive is visible to both. Today that section holds our built-in apps. Installing your own apps on the cloud comes in a later update (P3). Optional extra in P2: cloud-made proxy files so a local Resolve edits heavy footage smoothly.
2. **Parsec does not fit.** It is a separate app with its own account and a per-seat commercial licence, which is exactly what you said you do not want. The plan bundles an open-source stream pair instead (Sunshine on the cloud node, Moonlight client shipped inside our installer). The user never sees either name.
3. **Zip-and-upload when the session closes is risky and slow.** A crash loses the whole session, and a 60 GB project must fully download before the next launch. The plan uses a live drive that writes changes back within seconds and reads files on demand.
4. **Fallback to Iceland or Europe will not work for live sessions from India.** Latency goes past 150 ms and the app feels broken. Out-of-India capacity is used for renders and exports only. Live sessions fall back to another India-region provider or the user sees an honest queue.
5. **RunPod-style container clouds cannot run Windows apps** such as Resolve. They can serve headless Blender renders later.
6. **I have not verified that E2E Networks offers Windows GPU machines through an API.** Their TIR product is, to my knowledge, a Linux AI platform. This is the first thing week 1 tests, with AWS Mumbai as the known-working fallback.
7. **"No lag" depends on the user's internet.** A stable 15–20 Mbps connection and an India-region node are required. The app runs a connection test at install and before each launch, says so plainly when the line is not good enough, and **shows live internet speed and ping** in the tray panel and the Control Center, and over apps through the optional overlay (S8).

---

# SHARED — product shape (both plans build on this)

## S1. What the user installs

One signed installer. It installs Crean, the drive driver, and the stream client, signs the user in, tops up a wallet by UPI, and mounts the drive. Crean then runs as a background service in the system tray, starts with Windows and auto-updates. The Control Center is a window you open only when you need it (S8).

## S2. The cloud drive

| Behaviour | How |
|---|---|
| Real drive letter in Explorer | User-mode file system driver (WinFsp) with rclone mounting the user's storage. First free letter is chosen, user can change it (D: is often taken) |
| Files live in the cloud | Cloudflare R2, one isolated prefix per user. Zero egress fees, which is what makes multi-cloud affordable |
| Does not fill the local disk | Local cache with a size cap. Uploaded files are evicted automatically |
| "Offload" (free up my disk) | Drop zone in the app and a right-click menu item: upload, verify checksum, then move the local copy to the Recycle Bin. Never delete before verification |
| Same drive inside the cloud machine | The node mounts the same prefix at the same letter, cached on fast local NVMe. Paths match on both sides |
| Works across providers | Any node in any cloud mounts the same storage. Nothing to migrate |

`shortcut: no version history or soft-delete in the MVP drive, add in P2 before teams.`

## S3. Two modes

| Mode | What happens | Whose hardware | Phase |
|---|---|---|---|
| **Local app + cloud drive** | The user's own installed app, started from Windows, reads and writes the cloud drive | The user's PC | MVP |
| **Cloud app** | Click Launch on Blender or Resolve in the **Applications** section of the Control Center. It runs on a cloud GPU and opens as its own Windows window. Needs credits | Cloud | MVP |
| **Open in cloud from the drive** | Right-click a `.blend` or media file on the drive → "Open in cloud" → same as above with the file loaded | Cloud | MVP |
| **Your own apps on the cloud** | Install any app onto a personal cloud app disk that follows you between nodes | Cloud | P3 |
| **Hybrid proxies** | Local app edits cloud-made proxies. Heavy exports run as cloud jobs | Both | P2 |

The Applications section lists the built-in apps with the hourly price, a Launch or Close button, and whether each one is running.

## S4. Launch flow: from click to a native app window

```text
0. CREDITS    Launch gate: wallet must cover a minimum session (about 15 minutes at that
              app's rate). If not, Launch opens the UPI top-up instead of the app
1. LAUNCH     User clicks Launch in the Control Center's Applications section
              (or "Open in cloud" on a file in the drive)
2. PROVISION  Control plane picks the cheapest healthy India machine of the right GPU class,
              or takes a warm one. The machine passes the health gate or is replaced
3. START      Node agent mounts the drive, restores the user's app settings, and starts
              the app alone on a virtual display sized to the user's screen
4. STREAM     Crean's background service opens the app's stream as its own Windows window
5. WORK       The app behaves like a desktop app: keyboard, mouse and shortcuts go straight
              to it. The Control Center can be closed
6. MONITOR    The background service keeps metering, monitoring and saving. The tray panel
              and the Control Center show it (S8)
```

Window behaviour:
- **Each app is its own top-level Windows window**: titled and iconed as the app ("Blender"), its own taskbar button, Alt+Tab, snap, minimise, maximise, and move between monitors. No Crean frame, toolbar or sidebar around it.
- **Never inside Crean.** No app runs inside the Control Center, in a browser, or in a remote-desktop window.
- The cloud machine shows only the app. No Windows desktop, taskbar or Start menu ever reaches the stream (kiosk shell).
- Resizing or maximising the window changes the cloud display resolution to match, so the app's own interface fills it.
- Closing the app window asks: **Save and stop** or **Keep running** (billing continues, shown clearly). If the app is quit from its own menu, the session saves and stops. If the connection drops, the session waits 5 minutes for reconnect, then saves and stops.

What still differs from a locally installed app, stated honestly:
- The app's own Open and Save dialogs show the cloud machine's disks. The cloud drive has the same letter on both sides (S2), so paths match.
- Responsiveness depends on the connection; ping is always visible in the tray panel.
- Clipboard sync, dragging files onto the window, and pen pressure arrive in P2 with our own stream client.
- One cloud app at a time in the MVP (one app per cloud machine). Two apps at once on one machine, each in its own window, is P2 after a spike.

## S5. Streaming and connection (fully automatic)

| Piece | Choice |
|---|---|
| Host on node | Sunshine with NVIDIA hardware encoding |
| Client on the PC | Moonlight, bundled and started by Crean's background service as a borderless window carrying the app's name and icon, not Crean's. `shortcut: stock client, retitled and re-iconed from outside through Windows APIs; fork it in P2 for native app identity, pen pressure, drop-onto-window, clipboard and stream stats` |
| Headless display | Virtual display driver baked into the node image |
| Pairing | Done by the node agent and the app through our API. One-time credentials per session. The user never types a PIN |
| Ports and firewall (**connection broker**) | Control plane opens the node's stream ports only to the user's current IP, for the session only. The app gets address and ports from the API |
| Restrictive networks | Relay fallback in P2 |

## S6. Multi-cloud adapter and node health gate

One small interface, one file per provider: `capacity()`, `price()`, `create_node()`, `status()`, `stop_node()`, `destroy_node()`.

Routing rule: among providers whose region is within the latency budget of the user (about 40 ms), pick the cheapest with capacity. If none, queue and say so.

**Provider trust tiers.** Marketplace clouds resell machines owned by third parties who can technically read a VM's disk. They are used for renders of non-sensitive work only. Live sessions with customer files run on vetted providers.

**Node health gate** (your "pass-through verification filter"). Before a user is ever connected, the agent proves: the GPU model and VRAM match what was ordered, hardware encoding works, the virtual display is up, driver version is right, disk and network meet a floor. A failing node is destroyed and replaced, and the provider's score drops.

## S7. Wallet, auto-kill, idle

| Rule | Detail |
|---|---|
| Prepaid only | UPI top-up through hosted checkout |
| Launch gate | No cloud app starts without credits for a minimum session. Checked by the control plane, not the app |
| Metering | Every 60 seconds, from the control plane's own record of node lifetime. Never from data the node reports |
| Warnings | In-app at 15 and 5 minutes of balance left |
| Zero balance | Trigger app save → flush drive → stop node. Files are safe before the machine goes |
| Idle 20 minutes | No input **and** GPU not busy (so exports and renders are never killed) → save, flush, stop |
| Dead-man switch | Each node holds a short lease it must renew. If the control plane is unreachable, the node saves and shuts itself down. No runaway bills |

## S8. Crean on your PC: background service, tray, overlay, Control Center (round 5)

Crean is the cloud layer underneath your apps, not a place you work inside. Apps open as their own Windows windows (S4). Crean stays in the background, two clicks away.

**Background service.** One process (the Electron main process) that starts with Windows, lives in the system tray, and keeps running when every Crean window is closed. It handles:

| Job | How |
|---|---|
| Cloud machines | Asks the control plane to start, stop and replace machines, and follows each one's state |
| Apps and sessions | Starts and supervises one stream client per running app, reconnects within the 5-minute grace, runs Save and stop |
| Resource readings | GPU model, utilisation, VRAM and temperature. CPU model, cores and utilisation. RAM. Reported by the node agent every few seconds. Shown only, never used for billing |
| Cloud storage | Supervises the drive mount, its cache cap and the quota |
| Network and stream quality | Measures ping and speed to the cloud machine. `shortcut: stream bitrate, frame rate and dropped frames need our own stream client, add them in P2` |
| Session time, rate, cost, credits | Read from the control plane's meter, the only source of billing (S7) |

Quitting Crean from the tray while an app is running asks first. If Crean quits or crashes anyway, the cloud app keeps running through the 5-minute grace, then saves and stops (S7).

**Tray panel.** Clicking the tray icon opens a compact panel: connection status · GPU utilisation and VRAM · CPU utilisation · RAM · network speed and ping · session duration · hourly rate · cost so far · **Open Control Center**. With no app running it shows the connection and credits only.

**Floating overlay (optional, off by default).** Turned on from the tray panel or Settings. Shows GPU utilisation, VRAM, CPU, RAM, network speed and session cost.
- Movable, with a transparent background and adjustable opacity
- Always-on-top is a switch
- Minimise to a small dot, or hide it
- Clicks pass through it unless the pointer rests on it, so it never blocks the app underneath
- Remembers its position on each screen, and hides itself when no cloud app is running

**Control Center.** A separate management window, not a workspace. No app ever runs inside it.

| Section | Shows |
|---|---|
| Overview | Active cloud machine · connection status · running apps · session start, duration and cost |
| Resources | GPU model, utilisation, VRAM, temperature · CPU model, cores, utilisation · RAM · cloud storage capacity and usage |
| Network | Ping and latency · download and upload speed · streaming quality |
| Applications | Available apps with price per hour · Launch and Close · running status |
| Cloud Storage | Free and used space · file management (the same files as the drive letter) |
| Usage & Billing | Session duration · hourly price · live cost · credits left · billing history · Add credits |

Settings sits alongside: spending limit, overlay, start with Windows, account.

---

## The core idea: three engines, everything else is UI

| Engine | What it does | Features it produces |
|---|---|---|
| **Resolver** | Turns "open this" into an exact environment (app, version, add-ons, GPU class, settings) | One-click open, open-from-drive, render parity, marketplace compatibility |
| **Drive / graph store** | Cloud drive now, content-addressed storage with a dependency graph later | The drive, versions, dedup, missing-asset detection, render preflight, A/B compare |
| **Broker** | Matches a workload to the cheapest adequate healthy capacity and meters it | Multi-cloud, cost estimates, hard caps, auto-kill, idle shutdown, spot renders |

## What I added beyond your documents

| # | Addition | Why |
|---|---|---|
| 1 | Offload with verified delete | Freeing disk space without ever risking the only copy |
| 2 | Dead-man lease on every node | Auto-kill still works when our own backend is down |
| 3 | Provider trust tiers | Cheap marketplace GPUs are not safe for customer footage |
| 4 | Latency-gated routing | Cheapest is useless if it is 150 ms away |
| 5 | Kiosk shell + own window | Feels like a local app, and removes most of the Windows attack surface |
| 6 | Settings and project-library persistence | Blender preferences and the Resolve project database follow the user to any node |
| 7 | Connection test with honest result | Sets expectations before money is spent |
| 8 | Project manifest + lockfile (P2) | Makes one-click open deterministic and gives render parity |
| 9 | Render preflight (P2) | Catches missing files before the user pays |
| 10 | Licensing track | NVIDIA, Windows, Blackmagic, Adobe, game publishers. These block launches, not code |
| 11 | TPN readiness (Enterprise) | The content security assessment film and TV studios require |
| 12 | Agent-native API / MCP server (P5) | AI agents can open projects and submit renders |
| 13 | One-click export, no lock-in | Lowers the fear of committing work to a new platform |
| 14 | Brand-neutral code | Brand in one config value. No "crean" in package names, schemas, buckets, or domains |

---

# COMPETITION — how this gets to the top (round 4)

I checked the competitors you listed against live sources (links at the end). Prices from third-party pages are marked as such.

## What the research found

| Finding | Why it matters |
|---|---|
| **Nobody combines a local cloud drive + cloud apps + rupee wallet.** Render farms only render. Cloud PCs only give a desktop. Storage tools have no GPU | The gap is real and it is the product you described |
| **Shadow PC**: no India availability or rupee pricing found. Subscription with hour caps | The best-known cloud PC is absent from your market |
| **Vagon**: per-minute billing, but a separate storage fee and USD 1.5 per extra 10 GB of data transfer. India rate not published in what I could read | Users pay for storage and egress. R2 lets us charge for neither |
| **JioPC** (Reliance): about ₹600–1,000 a month, Ubuntu, 4–8 vCPU, browser-streamed, no GPU specs disclosed | Huge distribution, but an office PC, not a creative one. The biggest long-term threat if it adds GPUs |
| **GeForce NOW India**: ₹999 a month | Games only. Sets the price Indians expect for cloud GPU |
| **Space** (spacefs.com): USD 2.4M pre-seed led by a16z Speedrun. Streams files as a local drive. macOS and Linux today, **Windows "coming soon"**. No compute | Closest rival to the drive. Not on Windows yet, and has no GPUs |
| **LucidLink**: roughly USD 7–32 per member per month (third-party figures) | Priced for studios, not Indian freelancers |
| **GarageFarm**: GPU about USD 0.004 per OB-hour, USD 25 trial credits (third-party figures) | Units nobody understands. Upload-and-wait workflow |
| **Indian raw GPU**: IndieGPU from ₹12/hr (RTX 4070), AIC Cloud about ₹27.74/hr (RTX 3090), UPI and per-minute billing (vendor claims) | Cheap local supply exists. These are suppliers, and they set the price users will compare us with |
| **E2E Networks**: Windows plans exist for CPU. I found no Windows + GPU plan or API confirmation | Correction 6 stands. Week 1 must test it, with AIC Cloud, IndieGPU and AWS Mumbai as alternatives |
| **Blackmagic** now rents Resolve Studio monthly (about USD 30, reported) through a Blackmagic Cloud account, no dongle | A user's own Studio licence can follow them onto a disposable cloud node. Unblocks 8K later |

## One disagreement with the research you pasted

It says: do not lead with remote desktop, lead with a render farm. I recommend keeping your direction, for three reasons:

1. A render farm puts you in a price fight with GarageFarm and RebusFarm, who own their hardware and have fifteen years of pipeline support. That is the hardest place to start.
2. The idle-GPU cost it warns about comes from subscription desktops that stay on. Your design has no node without a paid session, a 20-minute idle stop, and a dead-man switch.
3. Video editors and students with weak laptops are a far larger Indian market than people who buy render-farm credits.

The warning about support burden is fair. The answer is the kiosk design: users get an app, not a Windows desktop to break.

Rendering still arrives early, as the first item in P2, but as a button ("Render in cloud") on files already in the drive, not as a separate farm product.

## Positioning: a category of one

**Not** a cloud PC, a render farm, or cloud storage. **"The upgrade for your laptop": more disk and a powerful GPU, installed in three minutes, paid by the minute in rupees.**

## How to beat each group

| Group | Their weakness | Our move |
|---|---|---|
| Render farms (GarageFarm, RebusFarm, Fox, Ranch, RenderStreet, Convergence, Super Renders) | Upload first, wait, cryptic units, USD/EUR, cannot edit | Files are already on the drive, so there is **no upload step**. Price shown as rupees per hour and an estimate per job. Edit and render in one place |
| SheepIt and other free options | Unpredictable queue, must donate PC time | Do not fight free. Free trial minutes, then win on deadlines. Student pricing |
| Raw GPU (RunPod, Vast.ai, Lambda, CoreWeave, IndieGPU, AIC, hyperscalers) | Linux containers, Docker, SSH, no Windows apps | They are our **suppliers** through the adapter. We sell the finished experience. Keep our price within about 1.5–2× raw so the convenience is an easy choice |
| Cloud PCs (Shadow, Vagon, Paperspace, airgpu, AVD, WorkSpaces, JioPC) | A whole Windows desktop to manage, file transfer pain, subscriptions, storage and egress fees, few India regions | An **app, not a desktop**. The same drive on both sides. India nodes, UPI, per-minute prepaid, no storage-transfer fees |
| Storage (Space, LucidLink, Dropbox, Drive, OneDrive, Blackmagic Cloud, Frame.io) | No compute. Space is not on Windows yet | The drive is the free front door, the GPU is the business. Do not try to out-engineer their file systems. Win on "drive + GPU in one click" |

## Five advantages to build that are hard to copy

1. **Same drive on both sides.** Every rival has an upload or file-transfer step. We have none.
2. **App, not desktop.** Launch from a tile or a file. Nothing to administer.
3. **India-native money.** UPI, small credit packs (₹99 / ₹299 / ₹999), price per hour on every tile, live meter, hard stop, no card, no subscription.
4. **Multi-cloud cost floor.** The broker always buys the cheapest healthy Indian GPU. Farms with owned hardware and cloud PCs tied to one cloud cannot follow.
5. **Drive gravity.** Once footage, projects, and app settings live on the drive, leaving means moving terabytes.

## Order of attack

| Step | Take from | With |
|---|---|---|
| 1 (MVP) | Cloud PCs, weak-laptop users | Drive + Resolve + Blender, rupee wallet |
| 2 (P2) | Render farms | "Render in cloud" on drive files, preflight, cheapest-region batch |
| 3 (P3) | LucidLink, Frame.io for small Indian studios | Shared team drive, review links |
| 4 (P3–P5) | Everyone | Your own apps, Unreal, marketplace, AI |

## Go-to-market for India

- Indian Blender and Resolve tutorial YouTubers: affiliate credits, "edit 4K on a ₹30,000 laptop" demos.
- Design, animation, and film colleges: institute credit packs.
- Freelance editors (wedding, YouTube, reels): the largest group with heavy footage and weak machines.
- Free trial minutes on install, tied to a verified phone number to limit abuse.

## Watch list and triggers

| If this happens | Respond with |
|---|---|
| JioPC adds GPU plans | Lean harder on creative workflow, drive, and app persistence. Do not compete on monthly price |
| Space ships Windows, or adds compute | Explore partnership (their drive, our GPUs) before competing |
| Vagon opens an India region with UPI | Compete on no storage/transfer fees and app-not-desktop |
| A render farm launches a rupee product | Our no-upload render button is the answer |

## Do not

- Start a price war on render units.
- Build a better file system than Space or LucidLink.
- Sell unlimited-hours subscriptions (Shadow's hour caps show where that ends).

---

# PART A — Full production plan

## A1. Principles

1. **The drive is the product, the machine is disposable.** All user state lives in storage. Any node can die at any time.
2. **Assume the node is hostile.** Users run arbitrary code on it by design. It holds only short-lived credentials scoped to one user.
3. **Assume the user's PC is untrusted too.** The desktop app holds no provider keys and no long-lived storage keys.
4. **Meter from outside the node.**
5. **Buy the commodity, build the engines.** Rent GPUs, storage, stream protocol, auth, payments.
6. **Every phase has an exit gate.**

## A2. Architecture

```text
USER PC       Crean service (tray) · Control Center · overlay · Drive (WinFsp + cache) · Stream client (one window per app)
                  |  HTTPS API                      |  encrypted stream (direct or relay)
CONTROL       Identity · Wallet & ledger · Resolver · Broker · Connection broker
              Provider adapters · Reconcilers · Meter (60 s) · Audit log
                  |
NODES         Windows GPU VM per session: agent · kiosk shell · app · Sunshine · drive mount
(multi-cloud) Render / export workers (spot, any region)
                  |
STORAGE       Cloudflare R2: per-user prefix · profiles · outputs      Postgres: metadata, ledger
CROSS-CUTTING Observability · Secrets/KMS · Trust & safety · Update server · Status page
```

| Area | Choice | Reason |
|---|---|---|
| Desktop: service, tray, Control Center, overlay | Electron + React (TypeScript) | Mature installer, tray, auto-update, child-process control, always-on-top overlay windows. Same UI skills as your `panel/` |
| Drive | WinFsp + rclone | Real drive letter with almost no new code |
| Storage | Cloudflare R2 | No egress fees across clouds |
| Control API | Python, FastAPI | Same stack as Colony. Reuse its auth-dependency, lifespan, and event-log patterns |
| Database | Postgres (Supabase, Mumbai) with row-level security | Metadata, job queue, ledger in one place |
| Orchestration | Reconciler loops over Postgres. Temporal at GA | Crash-safe, no extra system early |
| Nodes | One Windows GPU VM per session, built from a scripted image | Real isolation between users |
| Streaming | Sunshine + Moonlight behind our connection broker | Works on any cloud, no per-seat fee |
| Payments | Razorpay hosted checkout, Stripe abroad later | Card data never touches us |
| IaC | OpenTofu, separate dev / staging / prod accounts | Blast-radius control |
| AI (P5) | Claude API for scripts, tagging, search. Hosted open models for generation | Ship AI features without training models |

Core data: `user` · `org` · `membership` · `wallet` · `ledger_entry` (append-only, idempotent) · `usage_tick` · `provider` · `node` · `node_health` · `session` · `app_catalog` · `user_profile_blob` · `drive_quota` · `job` (render/export) · `audit_log`. Later: `project`, `manifest`, `snapshot`, `asset_edge`, `file_lock`, `review`, `comment`, `budget`.

## A3. Security program

### Threat model

| Actor | What they try | Primary control |
|---|---|---|
| Malicious user on a node | Escape, read others' data, attack from our IPs | VM per session, non-admin kiosk user, scoped credentials, egress filtering |
| Abuser | Crypto mining, stolen cards, illegal hosting | Prepaid wallet, new-account limits, GPU-busy-without-input detection |
| Network attacker | Hijack or watch a stream | Encrypted stream, one-time pairing, ports open to one IP only |
| Malware on the user's PC | Steal tokens, read the drive | Tokens in Windows Credential Manager, short-lived storage credentials |
| Fake or tampered installer | Supply-chain attack on users | Code-signed installer, signed auto-updates, pinned update server |
| Third-party GPU host | Read customer files on a marketplace machine | Provider trust tiers, client-side encryption option for enterprise |
| Malicious file or plugin | Auto-run script in a shared `.blend` | Auto-run off for files from other users |
| Insider | Read customer data | No standing prod access, just-in-time elevation, full audit |
| External attacker | API exploits, SSRF, dependency attacks | ASVS L2 practices, WAF, pinned dependencies, signed images |

### Controls by layer

**Desktop app**
- Signed installer and updates. Context isolation on, no remote code in the app shell.
- Holds only a user token and temporary storage credentials limited to that user's prefix.
- Local drive cache capped. Optional cache encryption for studios.

**Node**
- Fresh image per session, destroyed or re-imaged after. Never reused between users.
- User runs as a non-admin Windows account inside a kiosk shell. The agent runs as a protected service.
- Remote Desktop closed to the internet. Unique admin password per node, never baked into the image.
- Inbound: stream ports from one IP only. Outbound: filtered (SMTP blocked, abuse lists denied, quota).
- Node-to-node traffic denied.

**Identity and access**
- OIDC login, MFA and passkeys. SSO and SCIM for studios.
- Roles: owner, admin, editor, reviewer, billing. Policy engine at the Studio phase.
- API tokens scoped, hashed, revocable. Provider keys only in the control plane's secret store.

**Data**
- TLS 1.3 everywhere. Encrypted stream. Storage encrypted at rest.
- Per-user storage prefix enforced by credential scope. Per-tenant keys and customer-managed keys for enterprise.
- Dedup, when added, stays inside one tenant (cross-tenant dedup leaks who holds a file).
- Real deletion on a published schedule.

**Money**
- Append-only double-entry ledger with idempotency keys. Verified payment webhooks.
- Meter from control plane. Dead-man lease. Daily reconciliation of our ledger against provider invoices.

**Supply chain and operations**
- Pinned dependencies, SBOM, secret scanning, SAST in CI. Images built in CI and verified at boot.
- Least-privilege IAM, break-glass accounts sealed and alarmed.
- Central logs, immutable audit trail, alerts on auth, cost, and abuse anomalies.
- Quarterly restore test. External penetration test at GA. Bug bounty after.

### Compliance roadmap

| When | Item |
|---|---|
| MVP | India DPDP basics (notice, consent, deletion, grievance contact), CERT-In reporting and log retention, GST invoicing, terms, acceptable use policy, takedown process |
| Beta | SOC 2 readiness |
| GA | SOC 2 Type I, pen test, security page, status page |
| Studio | SOC 2 Type II, ISO 27001, GDPR when selling to the EU |
| Enterprise | TPN assessment, customer-managed keys, residency, private deployments |

### Licensing track (legal check before each launch)

| Item | Question |
|---|---|
| DaVinci Resolve | Do Blackmagic's terms allow us to host the free version for users? (Search did not find the clause. Read the EULA and ask Blackmagic.) For Studio: Blackmagic now rents licences monthly through a Blackmagic Cloud account, which should let a user sign in with their own licence on a disposable node |
| NVIDIA | Consumer cards and drivers have data-centre restrictions. Which providers are properly licensed? |
| Windows | Licence model each provider includes for interactive use |
| Blender | GPL allows hosting. Bundled add-ons must be compatible |
| Sunshine / Moonlight | GPL. We ship the client as a separate program and publish source for any changes |
| WinFsp | Open-source terms versus commercial licence for bundling |
| Unreal, Adobe, Autodesk | Hosted use and bring-your-own-licence terms |
| Games | Publishers restrict cloud streaming. Only a bring-your-own-account model is realistic |

## A4. Reliability

| SLO | Target at GA |
|---|---|
| Control API availability | 99.9% |
| Session start success | 99% or better |
| Time to pixels | p50 under 45 s warm, p95 under 4 min cold |
| Work lost on node failure | Under 60 s |
| Stream | 1080p60, under 60 ms added latency on a qualifying connection |
| Recovery | Control plane RTO 1 h, metadata RPO 5 min |

Mechanisms: reconcilers, node health gate, warm pool sized by forecast, a synthetic canary session every few minutes, sessions that survive control-plane outages, dead-man lease, provider failover inside the latency budget.

## A5. Phased roadmap

Durations are sequencing estimates for solo + AI. Each phase starts when the previous gate passes.

| Phase | Scope | Exit gate |
|---|---|---|
| **P0 Foundations** (week 0–1) | Accounts, quotas, payment KYC, code-signing certificate, four spikes | Spikes decided (B3) |
| **P1 MVP** (weeks 1–12) | Part B | 10 alpha users, 3 top up again, positive margin per hour |
| **P2 Beta** (months 4–6) | **"Render in cloud" button on drive files** (first item), own stream client (native app identity, pen pressure, drop files onto the window, clipboard, stream stats), two cloud apps at once on one machine, relay for hard networks, drive versions and soft-delete, hybrid mode with cloud proxies, Blender render farm with preflight and cost range, review links, project manifest, warm pools, third provider | 50 paying users, month-2 retention above 40% |
| **P3 GA** (months 7–10) | Unreal Engine, **install-your-own-apps** (personal cloud app disk, licence is the user's own), teams and roles, budgets, chunked storage with lazy loading for huge projects, macOS client, SOC 2 Type I, pen test | SLOs met for 30 days, first team accounts |
| **P4 Studio** (months 10–15) | File locking, Git LFS and Perforce bridges, Unreal build CI, SSO and SCIM, live presence and control handoff, dependency graph | 5 studios of 10+ seats |
| **P5 Platform** (months 15–24) | AI pipeline, marketplace with compatibility solver, public API and MCP server, bring-your-own-cloud, more apps on bring-your-own-licence | AI and marketplace above 15% of revenue |
| **P6 Enterprise + games** (24 months+) | Private deployments, TPN, customer-managed keys, bare-metal baseline fleet, game mode with the user's own launcher accounts | First enterprise contract |

**Hiring triggers.** First hire (infrastructure and streaming) before P3. Fractional security and compliance lead at SOC 2 Type I. The full vision is not a one-person build.

**Not building:** a video codec, a Perforce replacement, a data centre before utilisation justifies it, foundation models.

## A6. Unit economics

Margin per session hour = price − (GPU node + stream bandwidth + storage + payment fee + licence).

Broker rules: bitrate cap per tier · warm-pool idle alarm above 15% of compute spend · renders and exports default to the cheapest region since latency does not matter · daily ledger-versus-invoice reconciliation.

---

## Assumptions to verify (not checked against live sources)

| Assumption | When |
|---|---|
| E2E Networks (or another India provider) offers Windows GPU machines by API | Day 1 |
| Cloudflare R2 has no egress fee and supports temporary prefix-scoped credentials | Week 1 |
| Sunshine + a virtual display driver run reliably on Windows Server GPU VMs, and pairing can be fully scripted | Week 1 |
| Bundling Moonlight and WinFsp is compatible with their licences | Week 1 |
| Crean's service can run the stock Moonlight window borderless and give it the app's name, icon and own taskbar entry from outside | Week 1 |
| Blackmagic's terms allow hosting free Resolve. The free edition is limited to UHD, so 8K needs Studio | Week 1 |
| Provider bandwidth pricing for the video stream | Week 1 |
| Razorpay onboarding for a new entity | Day 1 |
| CERT-In and DPDP obligations | Before alpha, with a lawyer |

## Top risks

| # | Risk | Mitigation |
|---|---|---|
| 1 | Indian last-mile networks make streaming feel laggy | Week-1 gate, connection test, India-only live nodes |
| 2 | No Windows GPU supply by API at Indian providers | Day-1 spike, AWS Mumbai as fallback |
| 3 | Resolve licensing blocks hosted use | Week-1 read of terms, Blender-only fallback |
| 4 | Windows node cold start is slow | Scripted image, warm pool in P2, honest progress screen |
| 5 | Drive too slow for heavy footage | NVMe cache on node, week-1 scrub test |
| 6 | Runaway provider bills | Prepaid, 60 s meter, dead-man lease, daily reconciliation |
| 7 | Abuse (mining, fraud) | Prepaid, limits, egress filter, detection |
| 8 | Solo operations load | Managed services, reconcilers, canary, hard scope table |

## Sources for the competition research

Checked 2026-11-12. Third-party pricing pages may be stale or biased. Confirm on each vendor's own site before quoting.

- GarageFarm: [pricing](https://garagefarm.net/pricing), [GPU farm](https://garagefarm.net/gpu-render-farm), [third-party comparison](https://superrendersfarm.com/article/garagefarm-vs-rebusfarm-vs-super-renders-farm-comparison-2026)
- Shadow: [offers](https://shadow.tech/shadowpro/offers), [Lite launch](https://clouddosage.com/shadow-pc-lite-launches-with-lower-prices-and-120-monthly-hours/)
- Vagon: [pricing](https://vagon.io/pricing), [region prices](https://vagon.io/region-prices)
- JioPC: [TechCrunch](https://techcrunch.com/2026/09/02/indias-richest-man-now-wants-to-turn-aging-computers-into-ai-ready-pcs/), [91mobiles](https://www.91mobiles.com/hub/jiopc-ai-cloud-pc-service-launched-india)
- Space: [spacefs.com](https://spacefs.com/), [The Next Web](https://thenextweb.com/news/space-ai-native-filesystem-a16z-speedrun-2-4m)
- LucidLink: [G2 pricing](https://www.g2.com/products/lucidlink/pricing)
- India GPU supply: [E2E pricing](https://e2enetworks.com/pricing), [AIC Cloud](https://aiccloud.in/cheap-gpu-cloud-india), [IndieGPU](https://www.indiegpu.com/), [Spheron comparison](https://www.spheron.network/blog/gpu-cloud-india-2026/)
- Blackmagic: [License Manager](https://help.cloud.blackmagicdesign.com/license-manager/), [rental coverage](https://www.redsharknews.com/davinci-resolve-studio-monthly-rental-blackmagic-cloud)

