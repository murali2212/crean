# Graph Report - A:/cura-app  (2026-11-13)

## Corpus Check
- 33 files · ~99,999 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 434 nodes · 977 edges · 17 communities (15 shown, 2 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 57 edges (avg confidence: 0.72)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_B2 MVP scope table|B2 MVP scope table]]
- [[_COMMUNITY_Production Plan (Evify)|Production Plan (Evify)]]
- [[_COMMUNITY_core.py|core.py]]
- [[_COMMUNITY_test_core.py|test_core.py]]
- [[_COMMUNITY_Projects.tsx|Projects.tsx]]
- [[_COMMUNITY_drive.py|drive.py]]
- [[_COMMUNITY_store.tsx|store.tsx]]
- [[_COMMUNITY_ui.tsx|ui.tsx]]
- [[_COMMUNITY_Renders.tsx|Renders.tsx]]
- [[_COMMUNITY_FileBrowser.tsx|FileBrowser.tsx]]
- [[_COMMUNITY_Provider|Provider]]
- [[_COMMUNITY_Account.tsx|Account.tsx]]
- [[_COMMUNITY_Safety|Safety]]
- [[_COMMUNITY_Brand-neutral code|Brand-neutral code]]

## God Nodes (most connected - your core abstractions)
1. `Production Plan (Evify)` - 43 edges
2. `useStore()` - 31 edges
3. `B2 MVP scope table` - 23 edges
4. `MockProvider` - 21 edges
5. `rupees()` - 20 edges
6. `Cloud drive (drive letter)` - 17 edges
7. `Multi-cloud provider adapter` - 14 edges
8. `B6 MVP security checklist` - 14 edges
9. `bytes()` - 13 edges
10. `GateError` - 13 edges

## Surprising Connections (you probably didn't know these)
- `Prepaid wallet` --conceptually_related_to--> `B8 Cost shape`  [INFERRED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md
- `Correction 7: no-lag depends on user internet` --references--> `Spike: Stream`  [INFERRED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md
- `Assumptions to verify` --references--> `Spike: Stream`  [INFERRED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md
- `India DPDP basics` --references--> `B6 MVP security checklist`  [EXTRACTED]
  docs/PRODUCTION_PLAN.md → docs/MVP_PLAN.md
- `GlobalSearch()` --calls--> `useStore()`  [EXTRACTED]
  apps/desktop/src/Shell.tsx → apps/desktop/src/store.tsx

## Hyperedges (group relationships)
- **Click-to-pixels launch flow** — production_plan_launch_gate, production_plan_broker, production_plan_health_gate, production_plan_node_agent, production_plan_moonlight, production_plan_four_step [EXTRACTED 0.95]
- **Runaway-bill protection set** — production_plan_wallet, production_plan_meter, production_plan_deadman, production_plan_idle, production_plan_launch_gate [EXTRACTED 0.90]
- **Week-1 de-risking spikes** — mvp_plan_spike_gpu, mvp_plan_spike_stream, mvp_plan_spike_drive, mvp_plan_spike_resolve [EXTRACTED 0.95]

## Communities (17 total, 2 thin omitted)

### Community 0 - "B2 MVP scope table"
Cohesion: 0.05
Nodes (89): B1 What the MVP proves, B2 MVP scope table, B4 MVP architecture, B5 12-week build sequence, B6 MVP security checklist, Code-signing certificate, Free trial minutes with verified phone, Day-one long-lead items (+81 more)

### Community 1 - "Production Plan (Evify)"
Cohesion: 0.05
Nodes (74): B3 Week 0-1 risk removal, B7 Success and kill criteria, B8 Cost shape, Blender-only fallback, MVP Plan (Evify), Metric: 60% complete drop-edit-export, Metric: install to drive under 3 min, Metric: positive margin per hour (+66 more)

### Community 2 - "core.py"
Cohesion: 0.06
Nodes (52): The application catalog. Prices and GPU classes are placeholders until the provi, audit(), balance(), _charge(), credit(), debit(), ensure_user(), _finish() (+44 more)

### Community 3 - "test_core.py"
Cohesion: 0.06
Nodes (28): BaseModel, AppChoice, create_app(), Launch, MoveBody, NewProject, NewRender, PathBody (+20 more)

### Community 4 - "Projects.tsx"
Cohesion: 0.2
Nodes (27): Billing(), Drive(), Settings(), ActivityList(), AppCard(), Applications(), Home(), ProjectDetail() (+19 more)

### Community 5 - "drive.py"
Cohesion: 0.18
Nodes (24): check_name(), DriveError, empty_trash(), entry(), _files(), invalidate(), listdir(), mkdir() (+16 more)

### Community 6 - "store.tsx"
Cohesion: 0.11
Nodes (17): ApiError, downloadMbps(), Entry, Ledger, MESSAGES, Metrics, pingMs(), Settings (+9 more)

### Community 7 - "ui.tsx"
Cohesion: 0.22
Nodes (15): Activity, api(), GlobalSearch(), NAV, Tick(), ago(), describe(), hashPath() (+7 more)

### Community 8 - "Renders.tsx"
Cohesion: 0.13
Nodes (12): LABEL, TONE, Connection, ENDED, STAGE_AT, STAGES, CloudApp, Render (+4 more)

### Community 9 - "FileBrowser.tsx"
Cohesion: 0.15
Nodes (14): fileUrl(), upload(), Dialog, ICONS, kindOf(), KINDS, MoveDialog(), Preview() (+6 more)

### Community 10 - "Provider"
Cohesion: 0.15
Nodes (5): Protocol, NodeStatus, Provider, The one interface every GPU cloud implements. One file per provider next to this, TypedDict

### Community 11 - "Account.tsx"
Cohesion: 0.25
Nodes (7): BILLING_TABS, KIND, SECTIONS, explain(), clock(), RupeeInput(), Toggle()

## Knowledge Gaps
- **76 isolated node(s):** `Claude API (P5 AI)`, `Temporal (GA orchestration)`, `Parsec`, `Stripe (abroad, later)`, `panel/ project (UI skills reuse)` (+71 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Production Plan (Evify)` connect `Production Plan (Evify)` to `B2 MVP scope table`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Why does `B2 MVP scope table` connect `B2 MVP scope table` to `Production Plan (Evify)`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Why does `MVP Plan (Evify)` connect `Production Plan (Evify)` to `B2 MVP scope table`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._
- **Are the 11 inferred relationships involving `MockProvider` (e.g. with `TopUp` and `Launch`) actually correct?**
  _`MockProvider` has 11 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Claude API (P5 AI)`, `Temporal (GA orchestration)`, `Parsec` to the rest of the system?**
  _76 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `B2 MVP scope table` be split into smaller, more focused modules?**
  _Cohesion score 0.05 - nodes in this community are weakly interconnected._
- **Should `Production Plan (Evify)` be split into smaller, more focused modules?**
  _Cohesion score 0.05 - nodes in this community are weakly interconnected._