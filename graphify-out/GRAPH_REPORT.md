# Graph Report - A:/cura-app  (2026-11-13)

## Corpus Check
- 34 files · ~99,999 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 434 nodes · 860 edges · 15 communities (13 shown, 2 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 52 edges (avg confidence: 0.71)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_ui.tsx|ui.tsx]]
- [[_COMMUNITY_B2 MVP scope table|B2 MVP scope table]]
- [[_COMMUNITY_Production Plan (Evify)|Production Plan (Evify)]]
- [[_COMMUNITY_test_core.py|test_core.py]]
- [[_COMMUNITY_core.py|core.py]]
- [[_COMMUNITY_api.ts|api.ts]]
- [[_COMMUNITY_drive.py|drive.py]]
- [[_COMMUNITY_work.py|work.py]]
- [[_COMMUNITY_B6 MVP security checklist|B6 MVP security checklist]]
- [[_COMMUNITY_Provider|Provider]]
- [[_COMMUNITY_Safety|Safety]]
- [[_COMMUNITY_Brand-neutral code|Brand-neutral code]]

## God Nodes (most connected - your core abstractions)
1. `Production Plan (Evify)` - 43 edges
2. `B2 MVP scope table` - 23 edges
3. `MockProvider` - 21 edges
4. `Cloud drive (drive letter)` - 17 edges
5. `rupees()` - 16 edges
6. `Multi-cloud provider adapter` - 14 edges
7. `B6 MVP security checklist` - 14 edges
8. `GateError` - 13 edges
9. `B5 12-week build sequence` - 11 edges
10. `DriveError` - 11 edges

## Surprising Connections (you probably didn't know these)
- `MoveDialog()` --calls--> `parentOf()`  [EXTRACTED]
  FileBrowser.tsx → ui.tsx
- `Shell()` --calls--> `rupees()`  [EXTRACTED]
  Shell.tsx → ui.tsx
- `Notifications()` --calls--> `rupees()`  [EXTRACTED]
  Shell.tsx → ui.tsx
- `Billing()` --calls--> `rupees()`  [EXTRACTED]
  pages/Account.tsx → ui.tsx
- `AppTile()` --calls--> `rupees()`  [EXTRACTED]
  pages/Home.tsx → ui.tsx

## Hyperedges (group relationships)
- **Click-to-pixels launch flow** — production_plan_launch_gate, production_plan_broker, production_plan_health_gate, production_plan_node_agent, production_plan_moonlight, production_plan_four_step [EXTRACTED 0.95]
- **Runaway-bill protection set** — production_plan_wallet, production_plan_meter, production_plan_deadman, production_plan_idle, production_plan_launch_gate [EXTRACTED 0.90]
- **Week-1 de-risking spikes** — mvp_plan_spike_gpu, mvp_plan_spike_stream, mvp_plan_spike_drive, mvp_plan_spike_resolve [EXTRACTED 0.95]

## Communities (15 total, 2 thin omitted)

### Community 0 - "ui.tsx"
Cohesion: 0.07
Nodes (60): Billing(), Drive(), KIND, Settings(), ActivityList(), AppTile(), Home(), ProjectDetail() (+52 more)

### Community 1 - "B2 MVP scope table"
Cohesion: 0.06
Nodes (74): B1 What the MVP proves, B2 MVP scope table, B4 MVP architecture, B5 12-week build sequence, B7 Success and kill criteria, B8 Cost shape, MVP Plan (Evify), Free trial minutes with verified phone (+66 more)

### Community 2 - "Production Plan (Evify)"
Cohesion: 0.05
Nodes (65): B3 Week 0-1 risk removal, Blender-only fallback, Metric: stream rating 4/5, Metric: time to pixels, Spike: Resolve, Spike: Stream, Stop-and-replan rule if stream spike fails, Assumptions to verify (+57 more)

### Community 3 - "test_core.py"
Cohesion: 0.06
Nodes (28): BaseModel, AppChoice, create_app(), Launch, MoveBody, NewProject, NewRender, PathBody (+20 more)

### Community 4 - "core.py"
Cohesion: 0.1
Nodes (32): audit(), balance(), _charge(), credit(), debit(), ensure_user(), _finish(), get_session() (+24 more)

### Community 5 - "api.ts"
Cohesion: 0.08
Nodes (26): Activity, api(), ApiError, CloudApp, downloadMbps(), Entry, explain(), Ledger (+18 more)

### Community 6 - "drive.py"
Cohesion: 0.18
Nodes (24): check_name(), DriveError, empty_trash(), entry(), _files(), invalidate(), listdir(), mkdir() (+16 more)

### Community 7 - "work.py"
Cohesion: 0.13
Nodes (20): The application catalog. Prices and GPU classes are placeholders until the provi, GateError, A refusal the client should show to the user. `status` is the HTTP code., cancel_render(), create_project(), delete_project(), duplicate_project(), _end_render() (+12 more)

### Community 8 - "B6 MVP security checklist"
Cohesion: 0.14
Nodes (24): B6 MVP security checklist, Code-signing certificate, Day-one long-lead items, Spike: Windows GPU node, Week 10: provider adapter #2, AIC Cloud, AWS Mumbai, Correction 4: no out-of-India live fallback (+16 more)

### Community 9 - "Provider"
Cohesion: 0.15
Nodes (5): Protocol, NodeStatus, Provider, The one interface every GPU cloud implements. One file per provider next to this, TypedDict

## Knowledge Gaps
- **79 isolated node(s):** `Claude API (P5 AI)`, `Temporal (GA orchestration)`, `Parsec`, `Stripe (abroad, later)`, `panel/ project (UI skills reuse)` (+74 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Production Plan (Evify)` connect `Production Plan (Evify)` to `B6 MVP security checklist`, `B2 MVP scope table`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Why does `B2 MVP scope table` connect `B2 MVP scope table` to `B6 MVP security checklist`, `Production Plan (Evify)`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Why does `MVP Plan (Evify)` connect `B2 MVP scope table` to `B6 MVP security checklist`, `Production Plan (Evify)`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._
- **Are the 11 inferred relationships involving `MockProvider` (e.g. with `TopUp` and `Launch`) actually correct?**
  _`MockProvider` has 11 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Claude API (P5 AI)`, `Temporal (GA orchestration)`, `Parsec` to the rest of the system?**
  _79 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `ui.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.07 - nodes in this community are weakly interconnected._
- **Should `B2 MVP scope table` be split into smaller, more focused modules?**
  _Cohesion score 0.06 - nodes in this community are weakly interconnected._