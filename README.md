# Timber · Mộc Bản

A bilingual, source-cited procedural 3D reconstruction of Hà Nội's One Pillar Pagoda (Chùa Một Cột), built only from cited parameters.

[MVP spec](docs/mvp-spec.md) · [Texture workflow](docs/texture-workflow.md) · [Submission notes](docs/submission.md) · [License](LICENSE)

![Timber · Mộc Bản in Light Studio: the pagoda on its stone pillar above the square lotus pond, with the wooden stair rising from the gate on the left and the gable end of the roof facing right, on a warm giấy dó paper background](docs/shots/mvp-0.2/01-hero-light-studio.png)

## Overview

Timber · Mộc Bản is a bilingual (Vietnamese/English) web app about **Chùa Một
Cột**, the One Pillar Pagoda in Hà Nội. The building is generated procedurally
from parameters in [`data/chua-mot-cot.json`](data/chua-mot-cot.json) — 48
parameters across 13 named parts, with no 3D assets. The roof is modelled as a
single-tier hip-and-gable roof (*mái bốn mái, hai đầu hồi lộ hồi*) with open
gable triangles, flat overlapping scale tiles (*ngói vảy / ngói mũi hài*),
white plaster trim and dragon-head đầu đao, the *lưỡng long chầu nguyệt* ridge
ornament, and the open two-leaf carved wooden gate at the stair foot.

The data is honest about its own limits. Each parameter is marked `sourced` or
`estimated`: 12 of the 48 values come from cited sources, and 36 are estimates
derived from the rest of the building. No public measured drawing exists, and
the total height and the pillar's buried depth are not published (fact F13).
The app shows that distinction directly: every part has a provenance tier, and
the 3D scene can be shaded by it.

## Features

- **Procedural model in Light Studio** — Chùa Một Cột is generated in code from
  the cited parameters and lit with a single directional sun and soft warm fill
  on a giấy dó paper background (`#EFE6D3`). The PBR textures — weathered lim
  wood, terracotta roof tiles, pale limestone, lime plaster, glazed green pond
  panels — are matched to the real building's daytime appearance.
- **`Chất liệu | Nguồn dữ liệu`** — switch between the material look and a
  matte provenance shading with three tiers. Each tier has its own colour and
  a compact legend with counts: **Có nguồn · 5** (`sourced`), **Một phần · 5**
  (`partial`), **Ước lượng · 3** (`estimated`). Tiers are derived from the
  parameter statuses, not from a hard-coded part list.
- **`Xem | Dựng chùa | Tách kết cấu`** — three mutually exclusive modes:
  `Xem` is the clean orbit view; `Dựng chùa` assembles the pagoda piece by piece
  over 20 seconds with play/pause, replay, a scrubber, 0.5×–4× speed and a live
  piece counter; `Tách kết cấu` separates all 13 parts vertically with a
  continuous 0–100% slider.
- **Click-to-inspect with `[Fxx]` citations** — hover and click a part in the
  3D scene, or pick it from the **`Bộ phận`** drawer. The inspector shows the
  part's name in both languages, its provenance tier, its structural role, each
  dimension marked sourced or estimated, and `[Fxx]` citation links resolved
  through `data/sources.json`. `Esc` or a click on empty space closes it.
- **`Việt / English`** — full interface in both languages, including
  Vietnamese diacritics.
- **Shortcuts** — `H` hides or shows the whole UI, `Esc` closes the inspector
  or drawer and clears the selection, `Space` plays or pauses in `Dựng chùa`,
  and `R` resets the camera to the default framing.
- **`Thông tin`** — a closed-by-default text sheet with a short introduction
  and the 1049 → today historical events as plain text, not attached to a 3D
  slider.

## Screenshots

Captured at 1280×800 on a real Intel UHD GPU through `scripts/capture.mjs` and
the `?shot=` contract.

| Close-up: struts and stone pillar | Close-up: roof tiles |
| --- | --- |
| ![Close-up of the curved wooden struts seated in the stone pillar and rising to the under-floor timber frame, with the carved balustrade and plank floor above](docs/shots/mvp-0.2/02-closeup-struts-pillar.png) | ![Close-up of the hip-and-gable roof with flat overlapping terracotta scale tiles, a white-bordered gable triangle, plaster dragon-head đầu đao corners and the lưỡng long chầu nguyệt ridge ornament](docs/shots/mvp-0.2/03-closeup-roof-tiles.png) |

| `Tách kết cấu` at 100% | `Nguồn dữ liệu` with the legend |
| --- | --- |
| ![The thirteen building parts separated vertically above the pond in exploded view](docs/shots/mvp-0.2/04-exploded-structure.png) | ![The pagoda shaded in the three provenance colours — green for sourced, ochre for partial, warm grey for estimated — with the legend showing 5, 5 and 3](docs/shots/mvp-0.2/05-provenance-mode.png) |

## Quick start

Prerequisites: **Node 24** (`.nvmrc`, `engines: ">=24"`) and npm.

```bash
git clone https://github.com/duongnq2798/timber.git
cd timber
npm ci
npm run dev
```

Then open <http://localhost:3000>. No API key or `.env` file is needed.

## Environment variables

**The app uses no environment variables and no API key.** The scene, the
three modes, click-to-inspect, provenance and the text history all run locally
in the browser.

The capture script accepts two optional overrides: `SHOT_BASE_URL` and
`SHOT_PORT` (default `http://localhost:3000`).

## Scripts

| Script               | What it does                                                              |
| -------------------- | ------------------------------------------------------------------------- |
| `npm run dev`        | Next.js dev server at `http://localhost:3000`.                             |
| `npm run build`      | Production build.                                                          |
| `npm run start`      | Serve the production build.                                                |
| `npm run lint`       | ESLint.                                                                    |
| `npm run typecheck`  | `tsc --noEmit`.                                                            |
| `npm test`           | Vitest unit tests (node + jsdom projects).                                 |
| `npm run test:e2e`   | Playwright end-to-end smoke and accessibility tests.                       |
| `npm run shot`       | Run `scripts/capture.mjs`: reuse or start a dev server, render the five `?shot=` poses at 1280×800, and save them into `docs/shots/mvp-0.2/`. It reads `WEBGL_debug_renderer_info` and refuses to save on SwiftShader/llvmpipe or when the renderer cannot be identified, unless `--allow-software` is passed (then files get a `-software` suffix). |

### Re-baking textures

Every map in `public/textures/` is pre-baked by `scripts/bake-textures.mjs`, so
the browser never runs synchronous noise generation on the main thread.

```bash
# Regenerate the procedural maps only (terracotta tile, brick, glazed screen,
# lacquer, gold, painted red, water ripple, moss mask):
node scripts/bake-textures.mjs

# Also regenerate the CC0-derived maps from downloaded 1K JPG sources:
node scripts/bake-textures.mjs --sources <dir-of-cc0-jpgs>

# Other options: --skip-cc0, --out <dir>, --seed-offset <n>
```

The CC0 source images (Poly Haven `rough_wood`, `worn_mossy_plasterwall`;
ambientCG `Rock032`) are looked up by basename, recursively, and only image
magic bytes are accepted. Without `--sources` the CC0 outputs are skipped and
only the procedural maps are rewritten. Sources and derivations are listed in
[`public/textures/CREDITS.md`](public/textures/CREDITS.md).

## How it works

```mermaid
flowchart LR
  data["data/chua-mot-cot.json — cited parameters"] --> specs["src/geometry — pure spec functions"]
  specs --> meshes["procedural part components"]
  meshes --> merge["mergeStatic — one mesh per material per part"]
  merge --> scene["src/scene — Light Studio, Assembly, ChuaMotCot, CameraRig"]
  store["src/lib/store.ts — single Zustand store"] --> scene
  store --> ui["src/ui — mode bar, controls, parts drawer, inspector, info"]
  scene --> ui
  provenance["src/lib/provenance.ts — tiers from parameter status"] --> scene
```

- **Data → geometry → `mergeStatic`.** `data/chua-mot-cot.json` holds the
  parameters; pure functions such as `src/geometry/roofCurve.ts`,
  `src/geometry/dimensions.ts` and the part modules turn them into numbers, and
  the components in `src/geometry/` build the meshes from primitives. Each of
  the 13 parts is built from many small boxes, cylinders, lathes and curves.
  `src/scene/mergeStatic.ts` collapses each part's visible single-material
  meshes into one geometry per material in a `useLayoutEffect` on mount,
  cutting draw calls while keeping each part group clickable and movable. The
  original meshes are hidden, not removed, so React and HMR keep working.
- **Single store.** `src/lib/store.ts` is the one Zustand store for all UI
  state: mode, shading, selected part, drawer/sheet visibility, build progress
  and speed, explode progress, language and UI visibility. No component queries
  another component's DOM; every transition goes through the store.
- **Provenance derived from data.** `src/lib/provenance.ts#partProvenance`
  reads each part's parameter keys in `PARTS`, collects their `status` values
  and returns `sourced` (all sourced), `estimated` (all estimated) or `partial`
  (a mix). `provenanceCounts` yields the legend's 5 / 5 / 3.
- **Imperative material swap.** Because static meshes are merged once,
  switching shading cannot rely on re-rendering materials through React.
  `src/scene/partMaterials.ts` traverses every mesh in a part group (merged
  static, `InstancedMesh` and `noMerge` alike), saves the original material in
  `mesh.userData.__origMaterial` and swaps in a cached matte material for the
  tier. Roof-tile `instanceColor` variation is temporarily replaced with white
  so the tiles read as one flat tier colour, then restored. The selection
  highlight layers a warm emissive clone on top of whichever base material is
  active, so it works in both shading modes.
- **Light Studio lighting and shadows.** `src/scene/Lighting.tsx` uses one
  warm directional sun (azimuth 230°, elevation 40°) with a 2048 px shadow map
  and a tight orthographic frustum fitted around the building and the exploded
  stack, plus a soft warm hemisphere and ambient fill. The background is the
  paper colour `#EFE6D3`; `src/scene/Ground.tsx` is a transparent shadow-catcher
  plane, so shadows land on the paper with no horizon seam. There is no fog,
  sky dome, bloom, vignette or post-processing. `Scene.tsx` freezes the shadow
  map (`shadowMap.autoUpdate = false`) and `ShadowUpdater` re-requests it while
  the build plays or whenever build/explode progress or shading changes.
- **Textures.** 30 pre-baked WebP maps totalling about 908 KB (930,208 bytes),
  each at most 1024 px. Three material families derive from CC0 sources (Poly
  Haven `rough_wood` for lim wood and the soffit, Poly Haven
  `worn_mossy_plasterwall` for lime plaster, ambientCG `Rock032` for the stone
  pillar); the rest are original procedural maps pre-baked to WebP by
  `scripts/bake-textures.mjs`.
  `src/geometry/textures.ts` loads them asynchronously through
  `THREE.TextureLoader` with caching, sRGB for albedo and linear for normal,
  roughness, AO and mask maps.
- **UV grain fix.** The CC0 wood map's fibre runs along image V, so every
  timber member maps its long axis to V. `src/geometry/uv.ts` rewrites UVs on
  the geometry buffers, not on the shared texture: `alignBoxUV` for beams and
  frame members (long axis → V, scaled at 0.8 m per repeat), `alignTubeUV`
  swaps the tube's U/V so grain runs along the strut, `alignLatheUV` and
  `scaleCylinderUV` scale turned balusters and columns to metres,
  `alignBracketUV` maps extruded brackets along their arm, and
  `alignBoxFacesUV` keeps V vertical for plaster so rain streaks run down the
  walls.

## How Fireworks Nexus is used

**The app does not call Nexus at runtime.** There are no server routes, API
keys or network calls in the app.

**Nexus is used at build time.** Every line of product code, every review and
every visual critique was produced by Claude Code agents running on Fireworks
Nexus `auto` from a WSL box:

- **Implementation** — Gas Town polecats, each working one assigned issue in
  its own git worktree and submitting through the merge queue.
- **Review** — `claude -p` reviewer agents with a fixed `VERDICT` format
  checked each change before merge.
- **Texture workflow** — a multi-agent loop in two rounds: material research →
  lookdev spec (`material-spec.json`) → texture and material builder → capture
  on a real GPU through `?shot=` → visual critic with a six-criterion rubric
  that sent concrete fixes back to the builder.

Token counts and cost figures for this work are not measured here.

## Measured numbers

Coordinator measurements on an Intel UHD Graphics GPU via ANGLE D3D11 at
1280×800 on the dev server:

- **60 FPS** sustained while orbiting, with **0 frames over 33 ms in 4 s**.
- Scene ready in about **2.5 s**.
- **30 WebP textures**, about **908 KB** in total (930,208 bytes).
- Production build: `npm run build` succeeds and emits a static `/` route.
  Next.js 16.5.1 does not print a first-load JS size, so none is reported here.

Measured by this session:

- `npm test`: **303 tests in 37 files**, all passing.

## Data and sources

- [`data/sources.json`](data/sources.json) — the bibliography: 18 sources with
  links.
- [`data/chua-mot-cot.json`](data/chua-mot-cot.json) — 48 building parameters
  (12 sourced, 36 estimated); estimated values carry a bilingual note.
- [`data/facts.chua-mot-cot.md`](data/facts.chua-mot-cot.md) — 37 curated fact
  lines (`[F01]`–`[F37]`) with source ids; the inspector's `[Fxx]` citations
  resolve through these and `data/sources.json`.
- [`data/timeline.chua-mot-cot.json`](data/timeline.chua-mot-cot.json) — the
  ten historical events shown as text in `Thông tin`.
- [`public/textures/CREDITS.md`](public/textures/CREDITS.md) — every texture
  map, its CC0 source and the derivation applied to it.

The procedural model is an **interpretation of cited parameters, not a
survey**. No public measured drawing exists; the fact file records that the
total height and the pillar's buried depth are not published (F13), and where
sources disagree or the historical form is undocumented, the data says so.

## Project structure

```
data/             cited parameters, sources, fact lines and historical events
docs/             MVP spec, texture workflow, submission notes, reference images
docs/shots/       real-GPU captures (mvp-0.2/)
public/textures/  pre-baked WebP maps (30 files) and CREDITS.md
scripts/          capture.mjs (?shot= capture contract), bake-textures.mjs
src/app/          Next.js App Router: layout, page, global styles, favicon
src/geometry/     pure spec functions, procedural part components, materials, textures, UV helpers
src/scene/        R3F canvas: Lighting, Ground, ChuaMotCot, Assembly, CameraRig,
                  mergeStatic, partMaterials, quality, shot state
src/ui/           ModeBar, BuildControls, ExplodeControls, PartsDrawer, Inspector,
                  ProvenanceToggle, LangToggle, InfoSheet, WebGLNotice, useShortcuts
src/lib/          Zustand store, provenance, citations, facts, i18n, shortcuts,
                  shot contract, theme, data loaders and schemas
tests/unit/       Vitest unit tests (node + jsdom)
tests/e2e/        Playwright smoke and accessibility tests
```

## Testing

```bash
npm test                        # Vitest: 303 tests in 37 files
npx playwright install chromium # one-time, before the e2e suite
npm run test:e2e                # Playwright smoke and axe checks
```

- Unit tests cover the pure logic: data loading and schemas, geometry specs,
  assembly ordering and timing, provenance tiers, part material swaps,
  `mergeStatic`, UV alignment, textures and bake script, the shot contract,
  shortcuts, i18n, the store and the UI components (including DOM-hack guards).
- `tests/e2e/smoke.spec.ts` checks the page loads with no panel open and no
  console errors, switches the three modes, opens the inspector from the parts
  drawer and closes it with `Esc`, toggles provenance and sees the legend, and
  runs an axe accessibility scan.
- CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run lint`,
  `npm run typecheck`, `npm run build`, `npm test`, then Playwright with its
  Chromium install.

## Deployment (Vercel)

1. Push the repository to GitHub.
2. Import it into Vercel; the Next.js framework preset is detected.
3. Deploy. There are no environment variables to set.

No live deployment URL exists yet.

## Troubleshooting

- **Node < 24 gives an `EBADENGINE` warning, then fails later** — the engines
  field requires Node 24. Without engine-strict, `npm ci` only warns; the
  failure shows up at `npm run dev` or `npm run build`. Use `nvm use`
  (`.nvmrc` is checked in).
- **A notice replaces the 3D scene** — the browser could not create a WebGL
  context. The interface and the `Thông tin` sheet still render.
- **The scene feels slow** — phones and tablets start on the low quality tier,
  and any measured rate under 40 fps drops to it. The high tier caps device
  pixel ratio at 1.5× and the low tier at 1×.
- **`npm run shot` refuses to save** — the capture script detected SwiftShader
  or llvmpipe (software rendering) and will not pass it off as a GPU capture.
  Run on a machine with a real GPU, or pass `--allow-software` to write
  `-software.png` files for inspection.
- **Playwright fails to launch** — run `npx playwright install chromium` once.

## Scope note: what was cut and why

The MVP 0.2 reset (`docs/mvp-spec.md`) cut everything that did not serve
observing the 3D structure and checking its sources: the AI guide (`Hỏi`) and
its `/api/guide` route, `NEXUS_API_KEY` and rate limits, the `Tham quan` guided
tour, the `Đêm rằm` night stage with lanterns, the 3D timeline slider and
post-processing. What remains is the procedural model, provenance shading,
the three modes, click-to-inspect with `[Fxx]` citations, bilingual UI,
shortcuts and the text history in `Thông tin`.

## AI assistance disclosure

- **Product code:** written by Claude Code agents (Gas Town polecats) whose
  requests were routed through Fireworks Nexus `auto`, which selects among the
  models it routes — open-weight (for example Kimi, GLM and DeepSeek) and
  closed-weight Claude models.
- **Review:** separate `claude -p` Claude Code reviewer agents, also routed
  through Nexus `auto`, reviewed each merge with a fixed `VERDICT` format.
- **Texture workflow:** a multi-agent loop of Claude Code agents routed through
  Nexus `auto` (material research, lookdev spec, builder, real-GPU capture and
  visual critic, two rounds).
- **Coordination:** a separate desktop Claude Code session running **Claude
  Opus 5.5**, not routed through Nexus, acted as coordinator. It planned the
  tasks, captured the real-GPU screenshots, measured FPS and scene-ready time,
  and merged reviewed branches. It wrote no product code.
- **No prior work:** this project started on **15 December 2026**; everything
  in the repository was produced for this submission.
- **Third-party libraries:** Next.js, React, three.js, React Three Fiber, drei,
  zustand, zod and Tailwind CSS; `sharp` for the build-time texture bake; tests
  use Vitest, Testing Library, Playwright and axe-core. CC0 textures from Poly
  Haven and ambientCG are credited in `public/textures/CREDITS.md`.

## Contributing

Issues and pull requests are welcome — open an issue first for anything larger
than a docs fix. CI runs lint, typecheck, the production build, the unit suite
and the e2e suite, so keep pull requests small enough to review.

## License

[MIT](LICENSE) © 2026 Duong Nguyen.
