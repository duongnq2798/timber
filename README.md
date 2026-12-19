# Timber · Mộc Bản — v6.0.0

A bilingual, source-cited heritage reconstruction platform for Vietnamese
monuments. Timber combines a deterministic procedural CAD kernel, a
closed-loop agentic reconstruction pipeline with epistemic provenance, and a
Next.js / React Three Fiber heritage atlas that renders every monument in three
inspectable finishes.

[Live atlas](https://timber-pink.vercel.app) · [Submission notes](docs/submission.md) · [Texture workflow](docs/texture-workflow.md) · [MVP spec](docs/mvp-spec.md) · [License](LICENSE)

## The Heritage Atlas

The home page (`/`) is an interactive **VN-2000 Lambert Conformal Conic** map of
Việt Nam projected from real WGS-84 `(lat, lon)` coordinates. Three monuments
are live with full 3D models, textures and manifests; three more are in the
roadmap as planned atlas entries.

| Status | Monument | Location | Notes |
| --- | --- | --- | --- |
| **Live** | **Chùa Một Cột** — One Pillar Pagoda (1049) | Hà Nội | 13-part timber shrine on its stone pillar in Linh Chiểu Pond |
| **Live** | **Khuê Văn Các** — Constellation of Literature Pavilion (1805) | Hà Nội | 10-part square eight-roof pavilion at Văn Miếu – Quốc Tử Giám |
| **Live** | **Tháp Rùa** — Turtle Tower (1886) | Hà Nội | 10-part tower on Gò Rùa in Hoàn Kiếm Lake, Gothic arcades under a double-curved roof |
| Planned | Ngọ Môn — Ngo Mon Gate | Huế | Roadmap |
| Planned | Chùa Cầu — Japanese Covered Bridge | Hội An | Roadmap |
| Planned | Chùa Giác Lâm — Giac Lam Pagoda | TP. HCM | Roadmap |

Switching monuments happens through the atlas — there is no tab bar or toggle
clutter in the viewer. Every page ships its own SEO/OG metadata with a
`summary_large_image` Twitter card and a per-monument `public/og-<slug>.png`
card (1200×630, built by `scripts/build-og-card.mjs`); atlas thumbnails
`public/thumbs/<slug>.png` are transparent-background RGBA PNGs keyed from the
studio hero shots by `scripts/build-atlas-thumbs.mjs`.

### Declarative Stage 6.5 detail layer

Stage 6.5 craft details (plaques, relief panels, pierced friezes, instanced
sculpts, couplet atlases) are rendered by one data-driven component,
`src/scene/ManifestDetailLayer.tsx`, from `data/monuments/<slug>.overlays.json`.
Adding a detail to a monument is a data change, not new React or three.js code.
The Inspector shows each selected part's clean **Reconstruction Basis** (its
epistemic tier and cited sources) alongside **Wikimedia Archival Visual
Proofs** — verified CC-licensed photographs with author, license and a link to
the source file.

## Three-Tab Finish Architecture

Every live monument shares one CAD frame rendered in exactly three finishes:

| Tab | Vietnamese | What it shows |
| --- | --- | --- |
| **Woodblock** | `Mộc bản` | Raw-wood CAD maquette in three basswood tones with grain |
| **Materials** | `Vật liệu` | The CAD frame under calibrated Stage 5 PBR materials |
| **Finished** | `Hoàn thiện` | PBR materials plus Stage 6 sculpts and Stage 6.5 craft details |

The interface defaults to English with a one-click Vietnamese toggle. Layouts
are responsive down to `375×667` (iPhone SE), with mobile sheets that keep the
scene visible. Camera presets are strict: `hero` is always
`{ vi: "Toàn cảnh", en: "Overview" }`, and every other preset names an existing
`parts[].id` and copies that part's `label` verbatim — the manifest schema
rejects any invented preset name.

## Reusable Double-Curved Vietnamese Roof Kernel

`model-builder/src/roof-surface.ts` is a monument-agnostic roof kernel built on
Sculta `sheet()` surfaces:

- **Asymmetric rational Bézier *jǔzhé* slope concavity** for the characteristic
  Vietnamese roof curve.
- **$C^2$ bi-directional wing-corner *qǐqiào* lift and *chōngchū* flare**, so the
  eave corners sweep up and out continuously without a crease.
- **Darboux eave drip tiles** aligned to the surface frame.
- **Peaked *bờ chảy* hip ridges** and **$G^1$ tangential *đầu đao* seating**, so
  corner ornaments sit flush on the roof rather than piercing it.
- **Recessed timber soffit** with **`rui` rafters** and **`kẻ góc`** corner
  framing under the eaves.
- **Upper *xiēshān* gables** that close every roof end — no see-through hollow.

Every generated part passes strict watertight evaluation (`evalStrict`), and
gable closure is enforced as a topology invariant rather than a visual check.

## 10-Stage Closed-Loop Agentic Pipeline (`orchestrator/`)

`STAGE_ORDER` runs ten stages for one monument inside a sandbox, checkpointing
state and artifacts at every stage:

```
research → init → extract → cad → silhouette_gate → texture → sculpts → detail → vlm_review → verify
```

| Stage | What it does |
| --- | --- |
| `research` | Stage 0 source discovery, bilingual queries, authority and relevance judging, and a Yingxian photo quality + octant coverage screener that captures `entryAxis`, `columnLayout`, `clearanceNotes` and `gableClosure`. |
| `init` | Scaffolds monument data, manifests and provenance records. |
| `extract` | Extracts cited parameters from the collected sources with status and citations. |
| `cad` | Generates the Sculta parts, hypergraph contacts, watertight checks and blueprint. |
| `silhouette_gate` (Stage 3.5) | Deterministic EDT silhouette comparison plus a 3D GLB geometry audit before any texture spend. |
| `texture` | CC0 fetch, calibration, packing and the six-gate quantitative PBR eval. |
| `sculpts` | Budgeted Meshy hero sculpt normalization (freestanding silhouettes only). |
| `detail` (Stage 6.5) | Nano Banana 3 modular reliefs, deterministic SVG calligraphy plaques, PBR baker, and the `D0..D8` component-coverage gates including `D6_no_base_geometry_blocker`. |
| `vlm_review` (Stage 8) | Live Fireworks Nexus multimodal VLM critic and component-detail auditor. |
| `verify` (Stage 9) | Final artifact, budget, manifest and contract checks. |

**Closed-loop escalation.** A failed review is not a dead end. The
**Escalation Router** routes defects back to the stage that can actually fix
them: `Stage 6.5 → Stage 0` for missing evidence, `Stage 6.5 → Stage 3 CAD
Rebuild` for geometry blockers (`D6_no_base_geometry_blocker`), or `Stage 6.5 →
Stage 5` for texture/material defects. Defect fingerprints prevent oscillation
between stages, and every stage keeps a snapshot for rollback. Research and
detail loops are bounded (for example `maxNanoBananaCalls = 6`,
`maxDetailCostUsd = $0.60`, coverage re-research `maxRounds = 2`).

## 3-Tier Epistemic Provenance

Timber never pretends an inferred or generated detail is observed. Every
geometry decision and mesh carries one of three provenance tiers, mapped to the
Extended Matrix `US / USVs / USVn` model and CIDOC-CRM / CRMdig:

| Tier | Colour | Meaning |
| --- | --- | --- |
| **Observed Geometry** | `#2E4A2B` | Directly evidenced by cited sources or measured references |
| **Architectural Inference** | `#B48A44` | Derived from structural logic and the documented record |
| **AI-Synthesized Detail** | `#8C4A5E` | Craft detail synthesized in Stage 6.5 and grounded in cited reference photos |

Provenance shading is available in both the CAD view and the Stage 6.5 detail
meshes, and every component audit record (`C1..C6`) is stored alongside the
monument data.

## Performance & Bundle Discipline

- Heritage payload budget: **`≤ 5 MB`** per monument (models + PBR maps).
- Instanced `con tiện` balusters and other repeating elements stay
  `InstancedMesh` with `castShadow={false}`.
- The pierced frieze is built as a **3-layer 25 mm** relief rather than dense
  geometry.
- Calligraphy plaques share a **single couplet atlas** instead of one texture
  per panel.
- PBR maps ship pre-baked in calibrated WebP compression; the viewer performs
  no runtime texture synthesis and no eager heritage preloading on mount.
- Top-down shadow hygiene: exactly one unclipped physical shadow per scene, no
  ghost shadows after switching monuments, and no frustum-cut shadow edges.

## Quick Start

Prerequisites: **Node 24** (`engines: ">=24"`) and npm. Building and running
the viewer needs no API key and no `.env` file.

```bash
git clone https://github.com/duongnq2798/timber.git
cd timber
make install          # npm ci for viewer, scraper, model-builder, texture-pipeline, orchestrator
make viewer/dev       # Next.js dev server at http://localhost:3000
```

### Pipeline commands

| Make target | What it does |
| --- | --- |
| `make install` | Install dependencies for the viewer and every workspace. |
| `make monument/init MONUMENT=<slug>` | Scaffold a new monument's data and source templates without overwriting. |
| `make monument/research MONUMENT=<slug>` | Run Stage 0 research only (discovery, extraction, judging, 7-gate eval). |
| `make monument/auto-dry-run MONUMENT=<slug>` | Plan all ten stages and call no paid API. |
| `make monument/auto MONUMENT=<slug>` | Run the full ten-stage sandboxed pipeline (paid stages need explicit approval flags). |
| `make monument/detail/dry-run MONUMENT=<slug>` | Plan Stage 6.5 Nano Banana 3 calls and cost at $0. |
| `make monument/detail MONUMENT=<slug>` | Generate Stage 6.5 details and bake PBR maps within the budget. |
| `make monument/vlm-review/dry-run MONUMENT=<slug>` | List renders and references for Stage 8 with 0 API calls. |
| `make monument/vlm-review MONUMENT=<slug>` | Run the live Fireworks Nexus multimodal review. |
| `make monument/build MONUMENT=<slug>` | Run model + texture + sculpt builds and sync into `public/`. |
| `make model/build MONUMENT=<slug>` | Generate, build and check CAD parts and sync GLBs + blueprint. |
| `make texture/build MONUMENT=<slug>` | Fetch, calibrate, pack, evaluate and sync heritage PBR maps. |
| `make sculpts/build MONUMENT=<slug>` | Normalize Meshy sculpts and sync heritage GLBs. |
| `make viewer/dev` | Start the Next.js dev server (`PORT=3000` by default). |
| `make viewer/build` | Production build. |
| `make verify/all` | Lint, typecheck, unit tests, build, e2e, and every workspace lint/test suite. |

Viewer scripts: `npm run dev`, `npm run build`, `npm run start`, `npm run lint`,
`npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run shot`,
`npm run sync:models`.

## Optional GPU Helpers

Two parameterized local-GPU accelerators live in [`scripts/gpu/`](scripts/gpu/README.md).
They are optional authoring tools: the committed CI pipeline is 100%
deterministic on CPU and never imports them.

- **`scripts/gpu/neural-depth-relief.py`** — Depth-Anything-V2-Large on
  CUDA/MPS/CPU for depth-banded monument silhouettes and neural OpenGL `+Y`
  tangent-space normal maps plus multi-radius local AO.
- **`scripts/gpu/blender-cycles-bake.py`** — headless Blender 4.2+ Cycles CUDA
  (CPU fallback) high-to-low normal + AO bake with `remove_doubles`,
  `smart_project`, decimation and GLB export with `export_tangents=True`.

Verified timings on RTX 3090 24 GB: **0.16–0.34 s/image** for
Depth-Anything-V2-Large and **3–7 s** per Blender Cycles bake. See
[`scripts/gpu/README.md`](scripts/gpu/README.md) for every flag and output.

## Architecture

```
data/                 monuments.json + per-monument parameters, facts, timelines, manifests
source-scraper/       crawl → clean-text → extract → validate → report
model-builder/        Sculta CAD kernel, roof-surface.ts, parts, hypergraph, strict eval
texture-pipeline/     CC0 fetch, calibrate, pack, 6-gate eval, sculpt normalize, sync
orchestrator/         ten-stage pipeline: research, silhouette gate, detail, VLM review, escalation
src/                  Next.js App Router + React Three Fiber atlas and viewer
scripts/              asset builders, capture contracts, new-monument scaffolder, gpu/ helpers
public/               synced GLBs, heritage sculpts/details, PBR maps, blueprints, OG images
docs/                 submission notes, specs, research, real-GPU captures
tests/                Vitest unit tests and Playwright e2e tests
```

- **Data** — `data/monuments.json` is the monument registry; each monument has
  parameters, sources, fact lines, timeline and a manifest validated against
  `MonumentManifestSchema`.
- **Model builder** — procedural Sculta parts with semantic material slots,
  hypergraph contact lint and strict watertight evaluation.
- **Texture pipeline** — seven semantic PBR slots, calibrated maps and a
  six-gate quantitative eval (`albedo_luminance`, `seamless_tiling`,
  `physical_roughness`, `normal_opengl`, `color_delta_e`, `pot_budget`).
- **Viewer** — Next.js App Router + React Three Fiber. The atlas projects the
  real VN-2000 geometry; the viewer swaps parts and materials from a Zustand
  store, supports click-to-inspect with `[Fxx]` citations, assembly, exploded
  view and provenance shading.
- **Orchestrator** — typed stage runner with budgets, HITL gates, snapshots,
  Sentry tracing, closed-loop escalation and anti-oscillation halt.

## Environment Variables

The deployed viewer uses **no environment variables and no API key**. Keys are
only needed for build-time agentic stages and are never committed:

| Variable | Used by |
| --- | --- |
| `NEXUS_API_KEY` | Stage 0 extraction and Stage 8 live VLM review |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` | Stage 6.5 Nano Banana 3 (`x-goog-api-key` only) |
| `MESHY_API_KEY` | Stage 6 hero sculpt generation |
| `TINYFISH_API_KEY` | Optional Tier 3 deep research escalation |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE` | Optional orchestrator tracing |
| `SHOT_BASE_URL`, `SHOT_PORT` | `npm run shot` capture contract |

## Testing & CI

```bash
make verify/all                  # every check in one target
npm test                         # Vitest unit tests (node + jsdom)
npx playwright install chromium  # one-time before e2e
npm run test:e2e                 # Playwright smoke, mobile 375×667 and axe checks
cd orchestrator && npm run lint && npm test
```

`make verify/all` runs viewer lint, typecheck, unit tests, production build and
Playwright e2e, plus lint and tests for `source-scraper`, `model-builder`,
`texture-pipeline` and `orchestrator`. CI installs every workspace in one root
`npm ci`, runs the workspace lint and test suites, then caches Playwright
Chromium so the e2e job skips re-downloading the browser on repeat runs. CI
runs on every push and pull request with no GPU and no paid API calls.

## Deployment

1. Push the repository to GitHub.
2. Import it into Vercel; the Next.js preset is detected.
3. Deploy. There are no runtime environment variables; models, textures,
   blueprints and OG images ship as static assets under `public/`.

## Troubleshooting

- **Node < 24** — the workspace requires Node 24 (`.nvmrc` is checked in).
- **A notice replaces the 3D scene** — the browser could not create a WebGL
  context; the atlas and `Thông tin` sheet still render.
- **`npm run shot` refuses to save** — it detected a software renderer
  (SwiftShader/llvmpipe). Run on a real GPU or pass `--allow-software`.
- **A paid stage stops** — stages requiring `NEXUS_API_KEY`, `GEMINI_API_KEY`
  or `MESHY_API_KEY` need the key and the explicit approval flag; dry-runs make
  zero paid calls.
- **Playwright fails to launch** — run `npx playwright install chromium` once.
- **GPU helper import error** — install the optional Python dependencies listed
  in [`scripts/gpu/README.md`](scripts/gpu/README.md); the CPU pipeline does not
  need them.
