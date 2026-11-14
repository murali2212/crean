# Graph Report - A:/cura-app  (2026-11-14)

## Corpus Check
- 0 files · ~99,999 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 478 nodes · 976 edges · 27 communities (25 shown, 2 thin omitted)
- Extraction: 87% EXTRACTED · 13% INFERRED · 0% AMBIGUOUS · INFERRED: 123 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_useStore()|useStore()]]
- [[_COMMUNITY_test_core.py|test_core.py]]
- [[_COMMUNITY_core.py|core.py]]
- [[_COMMUNITY_Competition analysis|Competition analysis]]
- [[_COMMUNITY_drive.py|drive.py]]
- [[_COMMUNITY_B6 MVP security checklist|B6 MVP security checklist]]
- [[_COMMUNITY_work.py|work.py]]
- [[_COMMUNITY_Architecture A2|Architecture A2]]
- [[_COMMUNITY_Background service (S8)|Background service (S8)]]
- [[_COMMUNITY_B2 MVP scope|B2 MVP scope]]
- [[_COMMUNITY_Provider|Provider]]
- [[_COMMUNITY_Additions beyond the documents|Additions beyond the documents]]
- [[_COMMUNITY_Launch flow (S4)|Launch flow (S4)]]
- [[_COMMUNITY_Multi-cloud provider adapter (S6)|Multi-cloud provider adapter (S6)]]
- [[_COMMUNITY_Prepaid wallet (S7)|Prepaid wallet (S7)]]
- [[_COMMUNITY_Licensing track|Licensing track]]
- [[_COMMUNITY_Week 1 four spikes|Week 1: four spikes]]
- [[_COMMUNITY_Cloud drive (S2)|Cloud drive (S2)]]
- [[_COMMUNITY_Seven corrections|Seven corrections]]
- [[_COMMUNITY_Licence Resolve hosting|Licence: Resolve hosting]]
- [[_COMMUNITY_Streaming and connection (S5)|Streaming and connection (S5)]]
- [[_COMMUNITY_Safety|Safety]]
- [[_COMMUNITY_Top risks|Top risks]]
- [[_COMMUNITY_Assumptions to verify|Assumptions to verify]]

## God Nodes (most connected - your core abstractions)
1. `useStore()` - 41 edges
2. `rupees()` - 22 edges
3. `MockProvider` - 21 edges
4. `B6 MVP security checklist` - 15 edges
5. `B2 MVP scope` - 13 edges
6. `bytes()` - 12 edges
7. `Architecture A2` - 12 edges
8. `DriveError` - 11 edges
9. `resolve()` - 11 edges
10. `ProjectDetail()` - 11 edges

## Surprising Connections (you probably didn't know these)
- `Connection broker` --references--> `B2 MVP scope`  [INFERRED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md
- `Multi-cloud provider adapter (S6)` --conceptually_related_to--> `India GPU quota and provider accounts`  [INFERRED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md
- `Prepaid wallet (S7)` --conceptually_related_to--> `B8 Cost shape`  [INFERRED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md
- `P0 Foundations` --implements--> `Week 1: four spikes`  [INFERRED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md
- `Blender` --references--> `Weeks 6-7: launch pipeline with Blender`  [EXTRACTED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md

## Hyperedges (group relationships)
- **Cloud app launch pipeline** — production_plan_credit_gate, production_plan_health_gate, production_plan_node_agent, production_plan_auto_pair, production_plan_conn_broker, production_plan_native_window, production_plan_bg_service [EXTRACTED 0.95]
- **Wallet safety net against runaway bills** — production_plan_meter, production_plan_warnings, production_plan_zero_kill, production_plan_idle, production_plan_dead_man, production_plan_credit_gate [EXTRACTED 0.95]
- **Cura PC surfaces over background service** — production_plan_bg_service, production_plan_tray_panel, production_plan_overlay, production_plan_control_center [EXTRACTED 0.95]

## Communities (27 total, 2 thin omitted)

### Community 0 - "useStore()"
Cohesion: 0.06
Nodes (101): Billing(), Drive(), KIND, Settings(), ActivityList(), Applications(), AppTile(), ENDED (+93 more)

### Community 1 - "test_core.py"
Cohesion: 0.06
Nodes (30): BaseModel, AppChoice, create_app(), Launch, MoveBody, NewProject, NewRender, PathBody (+22 more)

### Community 2 - "core.py"
Cohesion: 0.09
Nodes (34): audit(), balance(), _charge(), credit(), debit(), ensure_user(), _finish(), GateError (+26 more)

### Community 3 - "Competition analysis"
Cohesion: 0.08
Nodes (27): Closed alpha 10 users, B7 Success and kill criteria, B8 Cost shape, Metric: 60% complete drop-edit-export, Metric: install to drive under 3 min, Metric: positive margin per hour, Metric: 3 of 10 top up in 30 days, Week 12: closed alpha (+19 more)

### Community 4 - "drive.py"
Cohesion: 0.18
Nodes (24): check_name(), DriveError, empty_trash(), entry(), _files(), invalidate(), listdir(), mkdir() (+16 more)

### Community 5 - "B6 MVP security checklist"
Cohesion: 0.11
Nodes (25): B6 MVP security checklist, Code-signing certificate, Test: fresh node marker file, Test: RLS cross-user zero rows, Test: forged webhooks credit nothing, Week 11: hardening, Agent-native API / MCP server (P5), Compliance roadmap (+17 more)

### Community 6 - "work.py"
Cohesion: 0.13
Nodes (18): The application catalog. Prices and GPU classes are placeholders until the provi, cancel_render(), create_project(), delete_project(), duplicate_project(), _end_render(), get_project(), get_render() (+10 more)

### Community 7 - "Architecture A2"
Cohesion: 0.14
Nodes (17): B4 MVP architecture, electron-builder + electron-updater, Razorpay business KYC, Repo layout cura-app, Day-one long-lead items, India GPU quota and provider accounts, Reuse instead of writing, Postgres SKIP LOCKED queue (+9 more)

### Community 8 - "Background service (S8)"
Cohesion: 0.24
Nodes (13): Weeks 4-5: Cura desktop, Background service (S8), CC section: Network, CC section: Overview, CC section: Resources, CC section: Cloud Storage, Cura Control Center, Signed installer (S1) (+5 more)

### Community 9 - "B2 MVP scope"
Cohesion: 0.19
Nodes (13): B1 What the MVP proves, B2 MVP scope, Blender, CC section: Applications, Cloud app mode, Hybrid proxies, Local app plus cloud drive mode, Project manifest and lockfile (P2) (+5 more)

### Community 10 - "Provider"
Cohesion: 0.15
Nodes (5): Protocol, NodeStatus, Provider, The one interface every GPU cloud implements. One file per provider next to this, TypedDict

### Community 11 - "Additions beyond the documents"
Cohesion: 0.17
Nodes (12): Test: interrupted upload keeps local file, Additions beyond the documents, Advantage: app not desktop, Advantage: multi-cloud cost floor, Advantage: drive gravity, Advantage: India-native money, Brand-neutral code, Kiosk shell (+4 more)

### Community 12 - "Launch flow (S4)"
Cohesion: 0.25
Nodes (11): Weeks 6-7: launch pipeline with Blender, Close dialog: Save and stop or Keep running, Correction: Parsec does not fit, 5-minute reconnect grace, Honest limits vs local app, Launch flow (S4), Moonlight, Native app window per app (+3 more)

### Community 13 - "Multi-cloud provider adapter (S6)"
Cohesion: 0.22
Nodes (11): Week 10: provider adapter 2, Weeks 2-3: control plane, Broker engine, Three engines, Drive / graph store engine, Node health gate, Latency-gated routing, Principles A1 (+3 more)

### Community 14 - "Prepaid wallet (S7)"
Cohesion: 0.31
Nodes (11): Test: killing agent does not stop billing, Week 9: wallet, CC section: Usage and Billing, Credit launch gate, Dead-man lease, Idle 20 minutes shutdown, 60-second control-plane meter, UPI top-up (+3 more)

### Community 15 - "Licensing track"
Cohesion: 0.22
Nodes (9): Spike: Stream, Licence: games streaming, Licence: Sunshine/Moonlight GPL, Licence: NVIDIA data-centre, Licence: WinFsp bundling, Licensing track, P6 Enterprise and games, Sunshine (+1 more)

### Community 16 - "Week 1: four spikes"
Cohesion: 0.31
Nodes (9): Spike: Windows GPU node, Week 1: four spikes, AIC Cloud, AWS Mumbai, Correction: E2E Windows GPU unverified, E2E Networks, Group: raw GPU clouds, IndieGPU (+1 more)

### Community 17 - "Cloud drive (S2)"
Cohesion: 0.25
Nodes (9): MVP limits 100 GB and 1080p60, Spike: Drive, Advantage: same drive both sides, Cloud drive (S2), Cura (formerly Evify), Same drive mounted on cloud node, Cloudflare R2, rclone (+1 more)

### Community 18 - "Seven corrections"
Cohesion: 0.25
Nodes (8): Connection test, Correction: no Iceland/Europe fallback for live sessions, Correction: no lag depends on user internet, Correction: container clouds cannot run Windows apps, Correction: live drive over zip-on-close, Seven corrections, Risk: Indian last-mile lag, RunPod-style container clouds

### Community 19 - "Licence: Resolve hosting"
Cohesion: 0.29
Nodes (8): Spike: Resolve, Stop and re-plan rule, Week 8: DaVinci Resolve, Blackmagic Cloud licence rental, Licence: Resolve hosting, Open in cloud from drive, DaVinci Resolve, Risk: Resolve licensing

### Community 20 - "Streaming and connection (S5)"
Cohesion: 0.29
Nodes (7): Metric: stream rating 4 of 5, Automatic one-time pairing, Connection broker, Node agent, Relay fallback (P2), Streaming and connection (S5), Virtual display driver

### Community 22 - "Top risks"
Cohesion: 0.4
Nodes (5): Metric: time to pixels p50 under 4 min, Risk: runaway provider bills, Risk: slow cold start, Risk: solo operations load, Top risks

## Knowledge Gaps
- **83 isolated node(s):** `The application catalog. Prices and GPU classes are placeholders until the provi`, `The user's cloud drive.  shortcut: files live on local disk under CONTROL_STORAG`, `One path segment. Leading dots are reserved for our own folders (.trash, .tmp),`, `Trust boundary: turn a client path into a real path that is guaranteed to stay i`, `Cached totals: bytes used, bytes in trash, and per-project size, file count and` (+78 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `STEP` connect `test_core.py` to `useStore()`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Are the 11 inferred relationships involving `MockProvider` (e.g. with `TopUp` and `Launch`) actually correct?**
  _`MockProvider` has 11 INFERRED edges - model-reasoned connections that need verification._
- **Are the 9 inferred relationships involving `B6 MVP security checklist` (e.g. with `Threat model` and `Fresh VM per session`) actually correct?**
  _`B6 MVP security checklist` has 9 INFERRED edges - model-reasoned connections that need verification._
- **Are the 10 inferred relationships involving `B2 MVP scope` (e.g. with `Credit launch gate` and `Native app window per app`) actually correct?**
  _`B2 MVP scope` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `The application catalog. Prices and GPU classes are placeholders until the provi`, `The user's cloud drive.  shortcut: files live on local disk under CONTROL_STORAG`, `One path segment. Leading dots are reserved for our own folders (.trash, .tmp),` to the rest of the system?**
  _83 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `useStore()` be split into smaller, more focused modules?**
  _Cohesion score 0.06 - nodes in this community are weakly interconnected._
- **Should `test_core.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06 - nodes in this community are weakly interconnected._