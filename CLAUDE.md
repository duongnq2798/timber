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
8. **Camera Preset Part-Name Rule** — never invent decorative camera preset names (`Mái chồng diêm`, `Nóc rồng`, `Cửa mặt trời`, …). Except `hero`, which is always `{ vi: "Toàn cảnh", en: "Overview" }`, every `cameraPresets` entry must set `partId` to an existing `parts[].id` and copy `label.vi` / `label.en` verbatim from that part's `label`; `MonumentManifestSchema` rejects any mismatch.

## Kiểm định trước khi merge

Đọc [quy trình kiểm định từng bộ phận](docs/component-review.md) trước khi nghiên cứu và dựng công trình. Mỗi phần cần ảnh thật, render, kết quả scan riêng và nhận xét của người duyệt. Không điền điểm thủ công vào `componentCoverage`. Chạy `make monument/check-all` trước khi merge. Các mô tả theo phiên bản bên dưới chỉ ghi lại lịch sử.

## v4.2 Three-Tab Finish & Stage 6.5 Component Detailing

1. **3-Tab Finish Contract** — finish tabs are exactly `Mộc bản | Vật liệu | Hoàn thiện` (`wooden | materials | heritage`). Tab 1 and Tab 2 never mount Stage 6 sculpts or Stage 6.5 details; only `heritage` renders them.
2. **Stage 6.5 Component Detailing** — missing craft details are found by comparing one Stage 5 component against Stage 0 reference photos and classified into three tiers: `plaque_decal` (flat plaques/calligraphy; never use Meshy 3D to generate Hán-Nôm characters), `modular_relief` (repeating carved panels; must be `instanced: true, castShadow: false`), and `hero_sculpt` (freestanding silhouettes). Every detail manifest stays within the 25,000 added-triangle budget and cites its reference photos; `evaluateDetailManifest` gates it.

## v4.3 Stage 6.5 Nano Banana 3 Automation

`make monument/detail/dry-run MONUMENT=<slug>` plans Stage 6.5 modular reliefs with Nano Banana 3 (`GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL`, auth via `x-goog-api-key` only) at $0; `make monument/detail MONUMENT=<slug>` generates and bakes PBR maps within the 6-call / $0.60 budget (plaques stay deterministic SVG calligraphy, hero sculpts stay Stage 6 Meshy).

## v4.3.1 Nine-Stage Pipeline

`STAGE_ORDER` now runs 9 stages — `research → init → extract → cad → texture → sculpts → detail → vlm_review → verify` — wiring Stage 6.5 (`detail`, Nano Banana 3 + PBR baker) into `runPipeline` behind HITL Gate 2 (`--approve-detail`, `maxNanoBananaCalls=6` / `maxDetailCostUsd=$0.60`). All 9/9 stages run live: `vlm_review` uses the Fireworks Nexus Vision critic and component detail auditor (`NEXUS_API_KEY`, `make monument/vlm-review`), with no stubbed stage left.

## v4.5 Exhaustive 100% Component Coverage & Targeted Re-Research

1. **6-Criteria Acceptance Schema (`C1..C6`)** — every component gets a `ComponentAuditRecord` grading all six canonical criteria (`C1_photo_sufficiency`, `C2_silhouette_fidelity`, `C3_surface_relief_and_patina`, `C4_inscriptions_and_motifs`, `C5_cad_alignment_and_contacts`, `C6_budget_and_perf`). A failed `C1` forces `coverageStatus: "needs_research"` with a valid `researchGap` (`queriesVi` + `queriesEn`); `accepted` requires zero failing criteria and `overallScore >= 8.0`.
2. **Exhaustive Gates (`D0`, `D5`)** — `evaluateComponentCoverage` fails `D0_exhaustive_part_coverage` unless every `partIds[]` entry in `data/monuments.json` is audited exactly once, and `D5_criteria_completeness` enforces the criteria/status rules. `evaluateDetailManifest` runs both automatically when `componentCoverage` is present.
3. **Automatic Stage 6.5 → Stage 0 Re-Research Loop** — `runCoverageReResearchLoop` feeds every `researchGap` into `runTargetedPartResearch`, which re-queries Wikimedia Commons with bilingual part queries, filters open-license photos `>= 800px`, deduplicates against existing photos and downloads with SHA-256 proofs at $0, bounded to `maxRounds = 2` and 3 photos per part. CLI: `detail <monument> --audit-coverage [--re-research] [--dry-run] [--require-all-accepted]`.
4. **Category-Specific Checklists (`COMPONENT_CATEGORY_CHECKLISTS`)** — `ComponentAuditRecord` accepts optional `category` (`roof | column | wall | railing | base | ornament`) and `categoryChecks`; when `category` is set, `D5_criteria_completeness` requires every mandatory item in `COMPONENT_CATEGORY_CHECKLISTS[category]` to be graded, and `accepted` records may carry no failing category check.
