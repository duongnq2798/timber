# Timber — Project Instructions

Product scope and UI rules live in `AGENTS.md`. The guardrails below are permanent
rules from the v1.4 → v4.0.2 post-mortem.

## v4.1 Production Guardrails

1. **Zero-Freehand Cartography** — never hand-code map shapes or guess pin coordinates; project real GIS geometry and WGS-84 `(lat, lon)` data programmatically.
2. **Spatial Topology before CAD** — Stage 0 research must capture `entryAxis`, `columnLayout`, `clearanceNotes` and `gableClosure`, not scalar column counts; G8 enforces it on new runs.
3. **Gable Closure** — every roof gable closes (no see-through hollow) and beams sit flush inside the plaster, never piercing it.
4. **Top-Down Shadow Hygiene** — exactly one unclipped physical shadow per scene; no ghost shadows from another monument after switching, and no shadow cut by the frustum edge.
5. **Performance Budget** — no eager or idle heritage preloading on mount; decorative props (`lotus`, `shrine`) stay `InstancedMesh` and `castShadow={false}`.
6. **SEO/OG Contract** — `/` title is `"Mộc Bản"`; every page ships `openGraph.images` pointing at an existing file in `public/` plus a `summary_large_image` Twitter card.
7. **Anti-Clutter UI** — no `MonumentSwitcher` tabs, no `Mộc bản`/`Hoàn thiện` toggle on `/`, no dev badges or marketing/AI explainer cards; switching monuments goes through the atlas.

## v4.2 Three-Tab Finish & Stage 6.5 Component Detailing

1. **3-Tab Finish Contract** — finish tabs are exactly `Mộc bản | Vật liệu | Hoàn thiện` (`wooden | materials | heritage`). Tab 1 and Tab 2 never mount Stage 6 sculpts or Stage 6.5 details; only `heritage` renders them.
2. **Stage 6.5 Component Detailing** — missing craft details are found by comparing one Stage 5 component against Stage 0 reference photos and classified into three tiers: `plaque_decal` (flat plaques/calligraphy; never use Meshy 3D to generate Hán-Nôm characters), `modular_relief` (repeating carved panels; must be `instanced: true, castShadow: false`), and `hero_sculpt` (freestanding silhouettes). Every detail manifest stays within the 25,000 added-triangle budget and cites its reference photos; `evaluateDetailManifest` gates it.

## v4.3 Stage 6.5 Nano Banana 3 Automation

`make monument/detail/dry-run MONUMENT=<slug>` plans Stage 6.5 modular reliefs with Nano Banana 3 (`GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL`, auth via `x-goog-api-key` only) at $0; `make monument/detail MONUMENT=<slug>` generates and bakes PBR maps within the 6-call / $0.60 budget (plaques stay deterministic SVG calligraphy, hero sculpts stay Stage 6 Meshy).

## v4.3.1 Nine-Stage Pipeline

`STAGE_ORDER` now runs 9 stages — `research → init → extract → cad → texture → sculpts → detail → vlm_review → verify` — wiring Stage 6.5 (`detail`, Nano Banana 3 + PBR baker) into `runPipeline` behind HITL Gate 2 (`--approve-detail`, `maxNanoBananaCalls=6` / `maxDetailCostUsd=$0.60`). All 9/9 stages run live: `vlm_review` uses the Fireworks Nexus Vision critic and component detail auditor (`NEXUS_API_KEY`, `make monument/vlm-review`), with no stubbed stage left.
