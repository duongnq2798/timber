# Timber · Mộc Bản

A bilingual, source-cited 3D heritage atlas of Vietnamese monuments, built from real archival evidence with Fireworks Nexus Auto.

[![Release v6.1.0](https://img.shields.io/badge/release-v6.1.0-b48a44)](https://github.com/duongnq2798/timber/releases)
[![Live Atlas](https://img.shields.io/badge/live-timber--pink.vercel.app-2e4a2b)](https://timber-pink.vercel.app)
[![Next.js 16 / R3F](https://img.shields.io/badge/Next.js%2016-React%20Three%20Fiber-000000)](package.json)
[![License MIT](https://img.shields.io/badge/license-MIT-8c4a5e)](LICENSE)

**[Live Atlas](https://timber-pink.vercel.app)** · [Showcase](#monument-showcase) · [Architecture](#system-architecture) · [How Fireworks Nexus Is Used](#how-fireworks-nexus-is-used) · [Quick Start](#quick-start) · [AI Disclosure](#ai-assistance-disclosure) · [Submission Notes](docs/submission.md)

![Timber · Mộc Bản heritage atlas home page with the VN-2000 map of Việt Nam and three live monument entries](docs/shots/v6.1/atlas-home.jpg)

## Table of Contents

- [Monument Showcase](#monument-showcase)
- [Three-Tab Finish Architecture](#three-tab-finish-architecture)
- [Evidence-Driven Audit Proof — Tháp Rùa v6.0 → v6.1.0](#evidence-driven-audit-proof--tháp-rùa-v60--v610)
- [System Architecture](#system-architecture)
- [Core Technical Highlights](#core-technical-highlights)
- [How Fireworks Nexus Is Used](#how-fireworks-nexus-is-used)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Project Structure](#project-structure)
- [Testing](#testing)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [AI-Assistance Disclosure](#ai-assistance-disclosure)
- [Credits & License](#credits--license)

## Monument Showcase

Three live monuments, each generated procedurally from cited parameters and rendered in three inspectable finishes. Open any card from the atlas or follow its direct link.

<table>
  <tr>
    <td width="33%" valign="top">
      <a href="https://timber-pink.vercel.app/monument/khue-van-cac">
        <img src="docs/shots/v6.1/khue-van-cac-hero.jpg" alt="Khuê Văn Các in the Finished tab with its double-curved tiled roof" />
      </a>
      <h3><a href="https://timber-pink.vercel.app/monument/khue-van-cac">Khuê Văn Các</a></h3>
      <p><strong>1805 · Hà Nội</strong><br/>10-part square pavilion with eight curved roofs at Văn Miếu – Quốc Tử Giám.</p>
    </td>
    <td width="33%" valign="top">
      <a href="https://timber-pink.vercel.app/monument/thap-rua">
        <img src="docs/shots/v6.1/thap-rua-after-v6.1.jpg" alt="Tháp Rùa on Gò Rùa in Hoàn Kiếm Lake after the v6.1.0 evidence-driven rebuild" />
      </a>
      <h3><a href="https://timber-pink.vercel.app/monument/thap-rua">Tháp Rùa</a></h3>
      <p><strong>1886 · Hà Nội · v6.1.0</strong><br/>10-part tower on Gò Rùa in Hoàn Kiếm Lake with Gothic arcades and four ceramic-mosaic roof dragons.</p>
    </td>
    <td width="33%" valign="top">
      <a href="https://timber-pink.vercel.app/monument/chua-mot-cot">
        <img src="docs/shots/v6.1/chua-mot-cot-hero.jpg" alt="Chùa Một Cột on its stone pillar in Linh Chiểu Pond" />
      </a>
      <h3><a href="https://timber-pink.vercel.app/monument/chua-mot-cot">Chùa Một Cột</a></h3>
      <p><strong>1049 · Hà Nội</strong><br/>13-part timber shrine on a single stone pillar rising from Linh Chiểu Pond.</p>
    </td>
  </tr>
</table>

**Roadmap monuments:** Ngọ Môn (Huế), Chùa Cầu (Hội An), and Chùa Giác Lâm (TP. HCM) appear as planned entries on the atlas. Switching monuments happens through the atlas — there is no tab bar or toggle clutter in the viewer.

## Three-Tab Finish Architecture

Every monument shares one CAD frame rendered in exactly three finishes. Tabs 1 and 2 never mount Stage 6 sculpts or Stage 6.5 details; only **Finished** renders them.

<table>
  <tr>
    <td width="33%" valign="top">
      <img src="docs/shots/v6.1/khue-van-cac-tab1-woodblock.jpg" alt="Khuê Văn Các in the Woodblock tab as a raw-wood CAD maquette" />
      <h4>1 · Woodblock (Mộc bản)</h4>
      <p>Raw-wood CAD maquette in three basswood tones with grain.</p>
    </td>
    <td width="33%" valign="top">
      <img src="docs/shots/v6.1/khue-van-cac-tab2-materials.jpg" alt="Khuê Văn Các in the Materials tab with calibrated PBR maps" />
      <h4>2 · Materials (Vật liệu)</h4>
      <p>The CAD frame under calibrated Stage 5 PBR materials.</p>
    </td>
    <td width="33%" valign="top">
      <img src="docs/shots/v6.1/khue-van-cac-tab3-finished.jpg" alt="Khuê Văn Các roof close-up in the Finished tab with sculpts and craft details" />
      <h4>3 · Finished (Hoàn thiện)</h4>
      <p>PBR materials plus Stage 6 sculpts and Stage 6.5 craft details.</p>
    </td>
  </tr>
</table>

The interface defaults to English with a one-click Vietnamese toggle and stays responsive down to `375×667` (iPhone SE), with mobile sheets that keep the 3D scene visible. Camera presets are strict: `hero` is always `{ vi: "Toàn cảnh", en: "Overview" }`, and every other preset names an existing `parts[].id` and copies that part's label verbatim — the manifest schema rejects invented preset names.

<details>
<summary>Mobile layout preview (375×667)</summary>

![Timber viewer at 375×667 mobile width with the mobile inspector sheet open](docs/shots/v6.1/mobile-responsive.jpg)

</details>

## Evidence-Driven Audit Proof — Tháp Rùa v6.0 → v6.1.0

The v6.1.0 release was not a styling pass. Reference photos were re-measured, the CAD was rebuilt against them, and every part was re-reviewed before release.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/shots/v6.1/thap-rua-before-v6.0.jpg" alt="Tháp Rùa before the audit: oversized upper tier and plain roof hips" />
      <h4>Before — v6.0</h4>
      <p>Upper arcade too wide for the lower storey; roof hips carried simplified ornaments.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/shots/v6.1/thap-rua-after-v6.1.jpg" alt="Tháp Rùa after the v6.1.0 rebuild: proportional tiers, clean plaster and dragons on all four hips" />
      <h4>After — v6.1.0</h4>
      <p>Proportional tier rebuild, softened plaster and quoins, capped skirt roof, four sculpted roof dragons.</p>
    </td>
  </tr>
</table>

![Close-up of the four sculpted cobalt-blue ceramic-mosaic roof dragons seated on the Tháp Rùa roof hips](docs/shots/v6.1/thap-rua-dragons-closeup.jpg)

- **`apertureGate` 32/32 PASS** — window apertures measured from two oblique reference photographs against the rendered arcades: width, centre, crown, and upper-to-lower storey ratio, per opening.
- **Tier 2 proportional rebuild** — the upper arcade was resized against the traced reference proportions, with pointed arches, cleaner plaster and quoins.
- **Capped Tier 3 skirt roof** — roof ribs were capped so the skirt reads as a continuous tiled band rather than an open comb.
- **Four Meshy roof dragons** — `roofDragon.glb` (439 KB, 5,000 triangles), cobalt-blue and white ceramic-mosaic texture, instanced on all four hips at `castShadow: false` and tucked into the hip band.

## System Architecture

### 10-Stage Closed-Loop Agentic Pipeline & Escalation Router

```mermaid
flowchart LR
  R["research (Stage 0)"] --> I["init"] --> E["extract"] --> C["cad (Stage 3)"] --> G["silhouette_gate (Stage 3.5)"] --> T["texture (Stage 5)"] --> S["sculpts"] --> D["detail (Stage 6.5)"] --> V["vlm_review (Stage 8)"] --> VF["verify (Stage 9)"]
  V -- "evidence gap" --> ER{"Escalation Router"}
  D -- "D0..D8 defect" --> ER
  ER -- "re-research" --> R
  ER -- "D6 geometry blocker" --> C
  ER -- "material defect" --> T
```

`STAGE_ORDER` runs all ten stages inside a sandbox, checkpointing state and artifacts at every stage. Failed reviews are not a dead end: the Escalation Router routes missing evidence back to Stage 0, geometry blockers (`D6_no_base_geometry_blocker`) to a Stage 3 CAD rebuild, and material defects to Stage 5. Defect fingerprints prevent oscillation between stages, every stage keeps a snapshot for rollback, and paid loops are bounded (`maxNanoBananaCalls = 6`, `maxDetailCostUsd = $0.60`, coverage re-research `maxRounds = 2`).

### Build-Time vs. Zero-API-Key Runtime

```mermaid
flowchart LR
  subgraph BUILD["Build time — API keys stay outside the repo"]
    NX["Fireworks Nexus auto: coding agents, reviewers, VLM critic"] --> ART["Static assets: GLB + PBR WebP + JSON manifests"]
    MS["Meshy: organic roof hero sculpts"] --> ART
    NB["Nano Banana 3: modular heritage reliefs"] --> ART
  end
  ART -- "<= 5 MB per monument" --> APP["Next.js 16 + React Three Fiber viewer"]
  APP --> CDN["Vercel CDN"]
  CDN --> BR["Browser — 0 runtime API keys"]
```

Every model call happens at build time. The deployed site serves static GLBs, pre-baked PBR maps, blueprints and JSON manifests from `public/`; the browser makes no model calls and needs no API key.

## Core Technical Highlights

- **Reusable double-curved Vietnamese roof kernel** — [`model-builder/src/roof-surface.ts`](model-builder/src/roof-surface.ts) builds monument-agnostic roofs on Sculta `sheet()` surfaces: asymmetric rational Bézier *jǔzhé* slope concavity, $C^2$ wing-corner *qǐqiào* lift and *chōngchū* flare, Darboux eave drip tiles, peaked *bờ chảy* hip ridges, $G^1$ tangential *đầu đao* seating, recessed timber soffit with `rui` rafters and `kẻ góc` framing, and upper *xiēshān* gables that close every roof end. Every part passes strict watertight evaluation (`evalStrict`).
- **Declarative Stage 6.5 detail layer** — [`src/scene/ManifestDetailLayer.tsx`](src/scene/ManifestDetailLayer.tsx) renders plaques, relief panels, pierced friezes, instanced sculpts and couplet atlases from [`data/monuments/`](data/monuments/) `*.overlays.json`. Adding a detail is a data change, not new React or three.js code.
- **Inspector Reconstruction Basis** — each selected part shows its epistemic tier (Observed Geometry `#2E4A2B`, Architectural Inference `#B48A44`, AI-Synthesized Detail `#8C4A5E`) and cited `[Fxx]` sources, mapped to Extended Matrix `US / USVs / USVn` and CIDOC-CRM / CRMdig.
- **Wikimedia Archival Visual Proofs** — verified CC-licensed reference photographs with author, license and source link, shown beside the Reconstruction Basis in the Inspector.
- **About sheet** — per-monument CAD Blueprint (inline SVG plus download) and the real archival front photograph with attribution.
- **Performance and bundle discipline** — `≤ 5 MB` heritage payload per monument, instanced repeating elements (`castShadow: false`), 3-layer 25 mm pierced frieze, a single shared couplet atlas, pre-baked WebP PBR maps, one unclipped physical shadow per scene, and no eager heritage preloading on mount.

## How Fireworks Nexus Is Used

Fireworks Nexus is the single model router for every build-time AI call, always addressed as model **`auto`** (the Nexus Pro plan requires `auto`; named models return HTTP 403). One route serves open-weight and closed-weight models behind the same endpoint.

| Where | File | Role |
| --- | --- | --- |
| Stage 8 multimodal critic | [`orchestrator/src/vlm-client.ts`](orchestrator/src/vlm-client.ts) | Renders and reference photos are sent to Nexus `auto` through the Anthropic-compatible `/messages` endpoint; the critic grades silhouettes, materials and contacts. |
| Stage 0 planner and shared client | [`orchestrator/src/research/planner.ts`](orchestrator/src/research/planner.ts) | Decomposes a monument into parts, bilingual queries and target parameters, validated by `ResearchPlanSchema`. |
| Stage 0 photo review | [`orchestrator/src/research/photo-review.ts`](orchestrator/src/research/photo-review.ts) | Vision review names each downloaded photo's camera angle and drops photos that do not show the monument. |
| Scraper client | [`source-scraper/src/nexus.ts`](source-scraper/src/nexus.ts) | OpenAI-compatible Nexus client pinned to `auto` with retries, token accounting and latency logs. |
| Parameter extraction | [`source-scraper/src/extract.ts`](source-scraper/src/extract.ts) | Extracts cited dimensions and facts from crawled text, marking estimates explicitly. |
| Texture critic | [`texture-pipeline/src/vlm-eval.ts`](texture-pipeline/src/vlm-eval.ts) | Grades generated materials against real photo crops on a six-axis rubric. |

**Coding and review agents.** Product code, tests, reviews and visual-critique rounds were written by Claude Code agents working one issue per branch through a merge queue, routed through Nexus `auto`. Separate reviewer agents, also on `auto`, reviewed every merge with a fixed `VERDICT` format.

**Zero runtime dependency.** The deployed app has no Nexus call, no API key, no server route and no network dependency on any model provider. If build-time keys are absent, the pipeline falls back to deterministic local checks and dry-runs make zero paid calls.

## Quick Start

**Prerequisites:** Node 24+ (`engines.node >= 24`, `.nvmrc` pinned to 24) and npm. Running the viewer needs **no API key and no `.env` file**.

```bash
git clone https://github.com/duongnq2798/timber.git
cd timber
npm ci
npm run dev        # http://localhost:3000
```

For the full pipeline, `make install` runs `npm ci` across every workspace and `make viewer/dev` starts the dev server.

## Configuration

The deployed viewer uses **no environment variables and no API key**. Keys are only needed for build-time agentic stages and are never committed.

| Variable | Used by |
| --- | --- |
| `NEXUS_API_KEY` | Stage 0 extraction and Stage 8 live VLM review |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` | Stage 6.5 Nano Banana 3 (`x-goog-api-key` only) |
| `MESHY_API_KEY` | Stage 6 hero sculpt generation |
| `TINYFISH_API_KEY` | Optional Tier 3 deep research escalation |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE` | Optional orchestrator tracing |
| `SHOT_BASE_URL`, `SHOT_PORT` | `npm run shot` capture contract |

## Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `next dev` | Start the Next.js dev server |
| `npm run build` | `next build` | Production build |
| `npm run start` | `next start` | Serve the production build |
| `npm run lint` | `eslint` | Lint the viewer and tests |
| `npm run typecheck` | `tsc --noEmit` | Type-check the root project |
| `npm test` | `vitest run` | Root Vitest unit suite |
| `npm run test:e2e` | `playwright test` | Playwright smoke, mobile and axe checks |
| `npm run shot` | `node scripts/capture.mjs` | Real-GPU screenshot capture |
| `npm run sync:models` | `make -C model-builder sync` | Sync built GLBs and blueprints into `public/` |

Workspace suites run with `npm --workspace <name> run lint && npm --workspace <name> test` for `source-scraper`, `model-builder`, `texture-pipeline` and `orchestrator`. Pipeline Make targets (`make monument/auto-dry-run MONUMENT=<slug>`, `make monument/evidence MONUMENT=<slug>`, `make monument/check-all`, `make verify/all`) are defined in [`Makefile`](Makefile).

## Project Structure

```
data/                 monuments.json, per-monument manifests, overlays, detail, research
source-scraper/       crawl → clean-text → extract → validate → report
model-builder/        Sculta CAD kernel, roof-surface.ts, parts, hypergraph, strict eval
texture-pipeline/     CC0 fetch, calibrate, pack, 6-gate eval, sculpt normalize, sync
orchestrator/         ten-stage pipeline: research, silhouette gate, detail, VLM review
src/                  Next.js App Router + React Three Fiber atlas, viewer and Inspector
scripts/              asset builders, capture contracts, new-monument scaffolder, gpu/
public/               synced GLBs, sculpts, PBR maps, blueprints, proofs, OG images, thumbs
docs/                 submission notes, component-review process, specs, shots
tests/                Vitest unit tests and Playwright e2e tests
```

## Testing

| Suite | Tests |
| --- | --- |
| Root viewer (`npm test`) | 582 |
| `orchestrator` | 610 |
| `texture-pipeline` | 124 |
| `model-builder` | 95 |
| `source-scraper` | 32 |
| **Total** | **1,443 passing** |

CI runs on every push to `main` and every pull request: one root `npm ci`, lint and tests for all four workspaces, `make monument/check-all`, root lint, typecheck and production build, root unit tests, then Playwright e2e with cached Chromium. CI uses no GPU and makes no paid API calls. The per-component evidence process is documented in [`docs/component-review.md`](docs/component-review.md).

## Deployment

1. Push the repository to GitHub.
2. Import it into Vercel; the Next.js preset is detected.
3. Deploy. There are no runtime environment variables — models, textures, blueprints, proofs and OG images ship as static assets under `public/`.

## Troubleshooting

<details>
<summary>Common issues and fixes</summary>

- **Node version** — the workspace requires Node 24+ (`engines.node >= 24`, `.nvmrc` pinned to 24).
- **A notice replaces the 3D scene** — the browser could not create a WebGL context; the atlas and Info sheet still render.
- **`npm run shot` refuses to save** — it detected a software renderer (SwiftShader/llvmpipe). Run on a real GPU or pass `--allow-software`.
- **A paid stage stops** — stages needing `NEXUS_API_KEY`, `GEMINI_API_KEY` or `MESHY_API_KEY` require the key and the explicit approval flag; dry-runs make zero paid calls.
- **Playwright fails to launch** — run `npx playwright install chromium` once.
- **GPU helper import error** — install the optional Python dependencies in [`scripts/gpu/README.md`](scripts/gpu/README.md); the CPU pipeline does not need them.

</details>

## AI-Assistance Disclosure

Timber is an AI-assisted project with a human owner in the loop for every product decision.

| Contributor | What it did |
| --- | --- |
| **Fireworks Nexus `auto`** | Routed Claude Code coding agents and separate reviewer agents that wrote and reviewed the codebase, plus the Stage 8 multimodal VLM critic and Stage 0 research/photo judges that grade renders and reference photos. |
| **Meshy** | Generated organic hero sculpts for roof ornaments, including the four cobalt-blue ceramic-mosaic Tháp Rùa roof dragons (`roofDragon.glb`), normalized and budgeted before shipping. |
| **Nano Banana 3** | Generated modular heritage relief textures in Stage 6.5 within a six-call, $0.60 budget; flat plaques and calligraphy stay deterministic SVG. |
| **Human (khanhtiet)** | Product direction, choice of monuments, visual review of every render, architectural corrections to geometry and proportions, source and license curation, and all release decisions. |

Deterministic geometry, procedural CAD, manifest validation and the audit gates are plain TypeScript code; every inferred or synthesized element is labelled in the epistemic provenance system.

## Credits & License

- **License:** [MIT](LICENSE) © 2026 khanhtiet.
- **Texture and photo credits:** [public/textures/CREDITS.md](public/textures/CREDITS.md).
- **Process and specs:** [docs/component-review.md](docs/component-review.md), [docs/mvp-spec.md](docs/mvp-spec.md), [docs/texture-workflow.md](docs/texture-workflow.md), [docs/submission.md](docs/submission.md).
- **Optional GPU helpers:** [scripts/gpu/README.md](scripts/gpu/README.md).
