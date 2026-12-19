# HackerSquad submission — Timber · Mộc Bản (v6.1.0)

Draft answers for the submission form. The owner records the demo video in
person; the outline below is speaking notes, not a generated script.

## Project overview

**User.** Visitors planning a trip to Việt Nam, students studying Vietnamese
architecture, and the diaspora who know monuments like Chùa Một Cột and Khuê
Văn Các by name but not how they stand up or what their record actually says.

**Problem.** Most online material about Vietnamese monuments is a photo gallery
plus unattributed retellings. It is hard to tell what is documented, what is
estimated, and what is synthesized — no public measured drawing exists for
Chùa Một Cột, and historical repairs are often undocumented.

**Approach.** Timber · Mộc Bản is a bilingual (English default, Vietnamese
toggle) heritage reconstruction platform. The `/` home page is an interactive
**VN-2000 Lambert Conformal Conic** atlas projected from real WGS-84 data, with
three live monuments — **Chùa Một Cột** (One Pillar Pagoda, 1049), **Khuê Văn
Các** (Constellation of Literature Pavilion, 1805) and **Tháp Rùa** (Turtle
Tower, 1886) — and three more in the roadmap (Ngọ Môn, Chùa Cầu, Chùa Giác
Lâm).

Each monument is generated procedurally from cited parameters in `data/` under
a warm Light Studio on giấy dó paper. A visitor opens a monument from the atlas
and switches the same CAD frame between three finish tabs:

- **Woodblock (`Mộc bản`)** — raw-wood CAD maquette in three basswood tones.
- **Materials (`Vật liệu`)** — the CAD frame under calibrated Stage 5 PBR maps.
- **Finished (`Hoàn thiện`)** — PBR materials plus Stage 6 sculpts and Stage 6.5
  craft details.

The interface is mobile responsive down to `375×667`, uses strict part-name
camera presets, and supports click-to-inspect with `[Fxx]` citations, assembly
and exploded view.

## What is new in v6.1.0

- **Evidence-driven Tháp Rùa rebuild**: reference photos were re-measured and
  the tower was rebuilt against them — Tier 2 arcade proportions corrected,
  pointed arches, plaster and quoins softened, and the Tier 3 skirt roof capped
  so it reads as a continuous tiled band. The release review is recorded in
  `data/research/thap-rua/review.json`.
- **`apertureGate` 32/32 PASS**: window apertures on the front and side
  elevations are checked against traced reference photographs — width, centre,
  crown, and the upper-to-lower storey ratio for every opening.
- **Four Meshy roof dragons**: `roofDragon.glb` (439 KB, 5,000 triangles),
  cobalt-blue and white ceramic-mosaic texture, instanced on all four hips of
  the double-curved roof at `castShadow: false`.
- **About sheet updates**: each monument's About sheet now shows its CAD
  Blueprint (inline SVG plus download) and the real archival front photograph
  with attribution.
- **Hardened audit gates and review process**: stricter component evidence
  checks and the per-part inspection process in
  [`docs/component-review.md`](component-review.md).

### Carried forward from v6.0.0

- **Third live monument — Tháp Rùa (Turtle Tower, 1886)**: ten Sculta parts on
  Gò Rùa in Hoàn Kiếm Lake — oval lake sheet, mossy grass-and-stone islet,
  stepped plinth, two Gothic pointed-arch arcade storeys, the third-storey
  sanctuary and belvedere drum, the double-curved four-hipped roof and the
  dragon-cloud *đầu đao* finials. The islet uses a dedicated matte mossy turf
  PBR set (`glazed_green`, roughness 0.88, dielectric, 57 KB), while the plinth
  and finials stay weathered grey limestone.
- **Zero-UI-code detail layer**: one component,
  `src/scene/ManifestDetailLayer.tsx`, renders every Stage 6.5 detail from
  `data/monuments/<slug>.overlays.json` (framed plaques, planar relief panels,
  instanced sculpts, couplet atlases, procedural lanterns). New details are
  data, not per-monument UI code.
- **Cleaner Inspector**: each part shows a clean **Reconstruction Basis**
  (epistemic tier and cited sources) and **Wikimedia Archival Visual Proofs**
  (verified CC-licensed reference photographs with author, license and source
  link).
- **Per-monument OG social cards and atlas thumbs**: `scripts/build-og-card.mjs`
  builds 1200×630 `public/og-<slug>.png` cards for Chùa Một Cột, Khuê Văn Các
  and Tháp Rùa (under 250 KB each), and `scripts/build-atlas-thumbs.mjs` keys
  clean studio hero shots onto a transparent background (soft feathered edges,
  subtle ground shadow, under 70 KB each) for `public/thumbs/<slug>.png`.
- **Optimized CI**: a single root `npm ci` installs every workspace, workspace
  lint and test suites run in order, and Playwright Chromium is cached between
  runs.

### Carried forward from v5.0.0

- **Reusable double-curved Vietnamese roof kernel** (`model-builder/src/roof-surface.ts`):
  asymmetric rational Bézier *jǔzhé* slope concavity, $C^2$ bi-directional
  wing-corner *qǐqiào* lift and *chōngchū* flare via Sculta `sheet()`, Darboux
  eave drip tiles, peaked *bờ chảy* hip ridges, $G^1$ tangential *đầu đao*
  seating, recessed timber soffit with `rui` rafters and `kẻ góc`, and upper
  *xiēshān* gables — every part watertight under `evalStrict`.
- **10-stage closed-loop agentic pipeline** (`orchestrator/`):
  `research` (with Yingxian photo quality and octant coverage screener) →
  `init` → `extract` → `cad` → `silhouette_gate` (Stage 3.5 deterministic EDT +
  3D GLB geometry audit) → `texture` → `sculpts` → `detail` (Stage 6.5 Nano
  Banana 3 + neural normal/AO + `D0..D8` gates) → `vlm_review` (live Fireworks
  Nexus multimodal critic) → `verify`. A closed-loop Escalation Router returns
  defects to Stage 0, a Stage 3 CAD rebuild or Stage 5, with
  `D6_no_base_geometry_blocker`, defect-fingerprint anti-oscillation halt and
  snapshot rollback.
- **3-tier epistemic provenance** mapped to Extended Matrix `US/USVs/USVn` and
  CIDOC-CRM/CRMdig: **Observed Geometry** (`#2E4A2B`), **Architectural
  Inference** (`#B48A44`) and **AI-Synthesized Detail** (`#8C4A5E`), visible on
  both CAD and Stage 6.5 meshes.
- **Performance & bundle discipline**: heritage payload `≤ 5 MB` per monument,
  instanced `con tiện` balusters, 3-layer 25 mm pierced frieze, single couplet
  atlas and calibrated PBR compression.

## Track and weights

- **Track:** Indie.
- **Weights:** Open + closed. Fireworks Nexus `auto` routes between open-weight
  models (for example Kimi, GLM and DeepSeek on Fireworks) and closed-weight
  models (Claude). Model mix evidence: TBD (owner attaches the Nexus dashboard
  screenshot).

## Coding agent and model

- **Coding agent:** Claude Code.
- **Model option:** Fireworks Nexus `auto`. Coding, review and visual critique
  requests from the build agents were routed through Nexus `auto`. The deployed
  app itself makes no model calls at runtime.
- **Coordination (not through Nexus):** a separate desktop Claude Code session
  planned the tasks, captured the real-GPU screenshots, measured scene-ready
  time and merged reviewed branches. It wrote no product code.
- **Optional local GPU helpers** (`scripts/gpu/`): Depth-Anything-V2-Large for
  depth-banded silhouettes and neural tangent-space normal/AO maps, and headless
  Blender 4.2+ Cycles CUDA high-to-low baking. Both are optional local
  accelerators; the committed CI pipeline is 100% deterministic on CPU.

## How the Nexus activity connects to the project

Nexus is used at build time, and its output is the repository itself:

1. **Implementation** — product code was written by Claude Code agents working
   one issue per branch through a merge queue, routed through Nexus `auto`.
2. **Review** — separate reviewer agents, also routed through Nexus `auto`,
   reviewed every merge with a fixed `VERDICT` format.
3. **Pipeline stages** — Stage 0 research judging and Stage 8 `vlm_review` use
   the live Fireworks Nexus vision critic and component-detail auditor.
4. **Texture critic loop** — multi-agent research, lookdev, build and visual
   critique rounds routed through Nexus `auto`, with real-GPU captures through
   the `?shot=` contract.

The deployed site has no runtime Nexus call: there is no API key, server route
or network dependency in the browser app.

## Demo video outline (about 3 minutes, speaking notes)

The owner records this personally. No AI voice or AI video.

### 1. The problem — 0:00–0:20

> "Vietnamese monuments like Chùa Một Cột are among the country's best-known
> buildings, and almost everything online about them is a photo with an
> unsourced story. I wanted a version where you can see how each one is built,
> check where every claim comes from, and see plainly which details are
> observed, inferred, or AI-synthesized."

### 2. Heritage atlas — 0:20–0:50

Show `/`: the VN-2000 Lambert Conformal Conic map with the three live monuments
(Chùa Một Cột, Khuê Văn Các and Tháp Rùa) and the three planned roadmap
entries.

> "Timber is a bilingual heritage atlas. All three live monuments are generated
> from procedural Sculta CAD geometry paired with budgeted Meshy hero sculpts
> for organic roof ornaments — and I built the pipeline with Claude Code agents
> routed through Fireworks Nexus `auto`, including a live multimodal VLM review
> stage."

### 3. Working demo with a real monument — 0:50–2:20

Screen recording, no cuts inside the interactions:

1. **Open Chùa Một Cột from the atlas** — show the full-bleed Light Studio on
   paper, the pagoda on its stone pillar in the lotus pond and the crisp shadow.
2. **Three finish tabs** — switch `Woodblock` → `Materials` → `Finished`. Say
   that only `Finished` mounts the Stage 6 sculpts and Stage 6.5 details.
3. **Inspect a part** — click a part in the 3D scene. Read the Inspector:
   dimensions, Reconstruction Basis (provenance tier and `[Fxx]` citation
   links) and the Wikimedia Archival Visual Proofs. Press `Esc`.
4. **About sheet** — open `Thông tin` and show the monument introduction, the
   archival front photograph and the CAD Blueprint.
5. **Roof close-up** — orbit to the double-curved roof: *jǔzhé* slope
   concavity, *qǐqiào* corner lift, Darboux drip tiles, *bờ chảy* hip ridges,
   tangential *đầu đao* seating and recessed soffit with `rui` rafters.
6. **Khuê Văn Các and Tháp Rùa** — return to the atlas and open the second and
   third live monuments to show the reusable kernel on different plans, the
   zero-code detail layer reading `<slug>.overlays.json`, and Tháp Rùa's four
   ceramic-mosaic roof dragons added in v6.1.0. Switch language and show the
   mobile layout if time allows.

### 4. Favorite thing about Fireworks Nexus — 2:20–2:50

> "My favorite thing about Fireworks Nexus is `auto`: every coding agent, every
> reviewer and the vision critic pointed at one model name and Nexus picked.
> The same route produced the code, the reviews and the visual critiques that
> shaped the models and textures."

### 5. Close — 2:50–3:00

> "Timber · Mộc Bản — a cited, buildable heritage atlas of Việt Nam. Open
> source, MIT."

## Links

- Repository: https://github.com/duongnq2798/timber
- Live demo: https://timber-pink.vercel.app
- Release: v6.1.0
- Screenshots: `docs/shots/`
- GPU helper scripts: `scripts/gpu/README.md`
- MVP spec: `docs/mvp-spec.md`
- Component review process: `docs/component-review.md`
- Texture credits: `public/textures/CREDITS.md`
