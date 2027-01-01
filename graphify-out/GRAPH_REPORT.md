# Graph Report - A:/crean-app  (2026-11-14)

## Corpus Check
- 35 files · ~99,999 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 520 nodes · 1106 edges · 25 communities (22 shown, 3 thin omitted)
- Extraction: 90% EXTRACTED · 10% INFERRED · 0% AMBIGUOUS · INFERRED: 115 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_ui.tsx|ui.tsx]]
- [[_COMMUNITY_core.py|core.py]]
- [[_COMMUNITY_useStore()|useStore()]]
- [[_COMMUNITY_Architecture A2|Architecture A2]]
- [[_COMMUNITY_test_core.py|test_core.py]]
- [[_COMMUNITY_Competition analysis|Competition analysis]]
- [[_COMMUNITY_drive.py|drive.py]]
- [[_COMMUNITY_B6 MVP security checklist|B6 MVP security checklist]]
- [[_COMMUNITY_B2 MVP scope|B2 MVP scope]]
- [[_COMMUNITY_Additions beyond the documents|Additions beyond the documents]]
- [[_COMMUNITY_P2 Beta|P2 Beta]]
- [[_COMMUNITY_Cloud app mode|Cloud app mode]]
- [[_COMMUNITY_Provider|Provider]]
- [[_COMMUNITY_app.py|app.py]]
- [[_COMMUNITY_Prepaid wallet (S7)|Prepaid wallet (S7)]]
- [[_COMMUNITY_MockProvider|MockProvider]]
- [[_COMMUNITY_Positioning upgrade for your laptop|Positioning: upgrade for your laptop]]
- [[_COMMUNITY_Multi-cloud provider adapter (S6)|Multi-cloud provider adapter (S6)]]
- [[_COMMUNITY_Cloud drive (S2)|Cloud drive (S2)]]
- [[_COMMUNITY_Launch flow (S4)|Launch flow (S4)]]
- [[_COMMUNITY_Safety|Safety]]
- [[_COMMUNITY_Assumptions to verify|Assumptions to verify]]

## God Nodes (most connected - your core abstractions)
1. `useStore()` - 50 edges
2. `rupees()` - 23 edges
3. `bytes()` - 16 edges
4. `B6 MVP security checklist` - 15 edges
5. `App()` - 14 edges
6. `rupeesShort()` - 14 edges
7. `GateError` - 14 edges
8. `B2 MVP scope` - 13 edges
9. `Architecture A2` - 12 edges
10. `runway()` - 12 edges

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
- **Crean PC surfaces over background service** — production_plan_bg_service, production_plan_tray_panel, production_plan_overlay, production_plan_control_center [EXTRACTED 0.95]

## Communities (25 total, 3 thin omitted)

### Community 0 - "ui.tsx"
Cohesion: 0.05
Nodes (79): BILLING_TABS, BillingTab, KIND, SECTIONS, AppCard(), CATEGORIES, Category, STATUS_CHIP() (+71 more)

### Community 1 - "core.py"
Cohesion: 0.06
Nodes (54): The application catalog. Prices and GPU classes are placeholders until the provi, audit(), balance(), _charge(), credit(), debit(), ensure_user(), _finish() (+46 more)

### Community 2 - "useStore()"
Cohesion: 0.1
Nodes (56): Billing(), Drive(), Settings(), Applications(), Home(), CCApplications(), CCNetwork(), CCOverview() (+48 more)

### Community 3 - "Architecture A2"
Cohesion: 0.06
Nodes (43): B4 MVP architecture, Code-signing certificate, electron-builder + electron-updater, Razorpay business KYC, Repo layout crean-app, Day-one long-lead items, India GPU quota and provider accounts, Reuse instead of writing (+35 more)

### Community 4 - "test_core.py"
Cohesion: 0.09
Nodes (16): create_app(), api(), boot(), Clock, env(), run(), test_auto_kill_at_zero_never_goes_negative_and_destroys_node(), test_idle_stop_after_20_minutes_but_not_while_gpu_is_busy() (+8 more)

### Community 5 - "Competition analysis"
Cohesion: 0.08
Nodes (29): Closed alpha 10 users, B7 Success and kill criteria, B8 Cost shape, Metric: 60% complete drop-edit-export, Metric: install to drive under 3 min, Metric: positive margin per hour, Metric: time to pixels p50 under 4 min, Metric: 3 of 10 top up in 30 days (+21 more)

### Community 6 - "drive.py"
Cohesion: 0.17
Nodes (26): check_name(), DriveError, empty_trash(), entry(), _files(), invalidate(), listdir(), mkdir() (+18 more)

### Community 7 - "B6 MVP security checklist"
Cohesion: 0.18
Nodes (18): B6 MVP security checklist, Test: fresh node marker file, Test: RLS cross-user zero rows, Test: forged webhooks credit nothing, Week 11: hardening, Compliance roadmap, Tokens in Windows Credential Manager, DPDP and CERT-In basics (+10 more)

### Community 8 - "B2 MVP scope"
Cohesion: 0.2
Nodes (16): B2 MVP scope, Weeks 4-5: Crean desktop, Background service (S8), CC section: Applications, CC section: Network, CC section: Overview, CC section: Resources, CC section: Cloud Storage (+8 more)

### Community 9 - "Additions beyond the documents"
Cohesion: 0.13
Nodes (16): Test: interrupted upload keeps local file, Additions beyond the documents, Agent-native API / MCP server (P5), Brand-neutral code, Licence: games streaming, Licence: Sunshine/Moonlight GPL, Licence: NVIDIA data-centre, Licensing track (+8 more)

### Community 10 - "P2 Beta"
Cohesion: 0.16
Nodes (14): Metric: stream rating 4 of 5, Connection broker, Correction: Parsec does not fit, Honest limits vs local app, Project manifest and lockfile (P2), Moonlight, Own stream client fork, P0 Foundations (+6 more)

### Community 11 - "Cloud app mode"
Cohesion: 0.17
Nodes (13): B1 What the MVP proves, Week 8: DaVinci Resolve, Blender, Broker engine, Cloud app mode, Three engines, Drive / graph store engine, Hybrid proxies (+5 more)

### Community 12 - "Provider"
Cohesion: 0.15
Nodes (5): Protocol, NodeStatus, Provider, The one interface every GPU cloud implements. One file per provider next to this, TypedDict

### Community 13 - "app.py"
Cohesion: 0.29
Nodes (11): BaseModel, AppChoice, Launch, MoveBody, NewProject, NewRender, PathBody, HTTP surface of the control plane. Run with: uvicorn control.app:create_app --fa (+3 more)

### Community 14 - "Prepaid wallet (S7)"
Cohesion: 0.31
Nodes (11): Test: killing agent does not stop billing, Week 9: wallet, CC section: Usage and Billing, Credit launch gate, Dead-man lease, Idle 20 minutes shutdown, 60-second control-plane meter, UPI top-up (+3 more)

### Community 16 - "Positioning: upgrade for your laptop"
Cohesion: 0.2
Nodes (10): Advantage: app not desktop, Advantage: multi-cloud cost floor, Advantage: drive gravity, Advantage: India-native money, Advantage: same drive both sides, Automatic one-time pairing, Kiosk shell, Node agent (+2 more)

### Community 17 - "Multi-cloud provider adapter (S6)"
Cohesion: 0.24
Nodes (10): Week 10: provider adapter 2, Weeks 2-3: control plane, Correction: no Iceland/Europe fallback for live sessions, Correction: live drive over zip-on-close, Seven corrections, Node health gate, Latency-gated routing, Principles A1 (+2 more)

### Community 18 - "Cloud drive (S2)"
Cohesion: 0.28
Nodes (9): MVP limits 100 GB and 1080p60, Spike: Drive, Cloud drive (S2), Crean (formerly Evify), Licence: WinFsp bundling, Cloudflare R2, rclone, Risk: drive too slow (+1 more)

### Community 19 - "Launch flow (S4)"
Cohesion: 0.53
Nodes (6): Weeks 6-7: launch pipeline with Blender, Close dialog: Save and stop or Keep running, 5-minute reconnect grace, Launch flow (S4), Native app window per app, No Creative Workspace inside Crean

## Knowledge Gaps
- **96 isolated node(s):** `Shadow PC`, `GeForce NOW India`, `LucidLink`, `GarageFarm`, `RebusFarm` (+91 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Competition analysis` connect `Competition analysis` to `Positioning: upgrade for your laptop`, `Architecture A2`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Why does `B2 MVP scope` connect `B2 MVP scope` to `P2 Beta`, `Cloud app mode`, `Prepaid wallet (S7)`, `Positioning: upgrade for your laptop`, `Multi-cloud provider adapter (S6)`, `Cloud drive (S2)`, `Launch flow (S4)`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Why does `P2 Beta` connect `P2 Beta` to `Additions beyond the documents`, `Cloud app mode`, `Competition analysis`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `B6 MVP security checklist` (e.g. with `Threat model` and `Fresh VM per session`) actually correct?**
  _`B6 MVP security checklist` has 9 INFERRED edges - model-reasoned connections that need verification._
- **Are the 12 inferred relationships involving `App()` (e.g. with `Shell()` and `Notifications()`) actually correct?**
  _`App()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Shadow PC`, `GeForce NOW India`, `LucidLink` to the rest of the system?**
  _96 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `ui.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05 - nodes in this community are weakly interconnected._