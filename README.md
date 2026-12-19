# Timber · Mộc Bản

**Real-world Architecture Reconstruction Engine** — a **3D Atlas of Vietnamese Heritage Architecture** built from archival evidence.

[Live Atlas](https://timber-pink.vercel.app) · [Release v6.1.0](https://github.com/duongnq2798/timber/releases/tag/v6.1.0) · [Submission Notes](docs/submission.md) · [License](LICENSE)

![Timber · Mộc Bản heritage atlas home page with the VN-2000 map of Việt Nam and three live monument entries](docs/shots/v6.1/atlas-home.jpg)

## Why Reconstruction Breaks Generative AI

Generative AI is built to *invent*, not to *reconstruct*. Because generative models sample probability distributions rather than copying reality, asking them to preserve real-world architecture inevitably introduces hallucination and geometric drift.

| Paper | Finding | How Timber counters it |
| --- | --- | --- |
| Kalai & Vempala (*STOC 2024*) — *Calibrated Language Models Must Hallucinate* | Statistical calibration guarantees hallucination on rare facts | Dimensions are grounded in cited archival records (`[Fxx]`) with explicit epistemic tiers |
| Shumailov et al. (*Nature 2024*) — *AI models collapse when trained on recursively generated data* | Iterative generation erases rare tail details into bland averages | Deterministic CAD and original Wikimedia CC references stay as ground truth; no training on synthetic loops |
| Tov, Cohen-Or et al. (*SIGGRAPH 2021*) — *Distortion–Editability Trade-off* | Latent spaces trade geometric fidelity for smooth editability | Parametric Sculta CAD keeps dimensions mathematically exact under every edit |
| Mokady, Cohen-Or et al. (*CVPR 2023*) — *Null-text Inversion for Editing Real Images* | Diffusion inversion accumulates drift on real imagery | Deterministic silhouette and aperture gates (`apertureGate 32/32`) must pass before craft layers mount |
| Doshi & Hauser (*Science Advances 2024*) — *Generative AI enhances individual creativity but reduces collective diversity* | Generative output converges toward statistical sameness | Vietnamese architectural grammar (*jǔzhé*, *qǐqiào*, *ngói*, *đầu đao*) is encoded in code to preserve distinct cultural identity |

Timber flips the workflow: deterministic parametric CAD and hard geometric gates sit at the core, while AI operates inside a **bounded, audited engineering loop** rather than hallucinating whole buildings.

## 3D Atlas of Vietnamese Heritage Architecture

Three live monuments, each reconstructed procedurally from cited parameters and rendered in three inspectable finishes. Open any card from the atlas or follow its direct link.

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

**Roadmap:** Ngọ Môn (Huế), Chùa Cầu (Hội An), and Chùa Giác Lâm (TP. HCM) are the next planned entries on the atlas.

The atlas map is projected from real WGS-84 coordinates onto VN-2000; geometry and pin positions come from GIS data, never hand-placed. Switching monuments happens through the atlas, keeping the viewer free of tab bars and toggle clutter.

Every monument shares one CAD frame rendered in exactly three finishes. Generative ornaments and Stage 6.5 craft details mount only in Tab 3.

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
      <p>The same CAD frame under calibrated Stage 5 PBR materials.</p>
    </td>
    <td width="33%" valign="top">
      <img src="docs/shots/v6.1/khue-van-cac-tab3-finished.jpg" alt="Khuê Văn Các roof close-up in the Finished tab with sculpts and craft details" />
      <h4>3 · Finished (Hoàn thiện)</h4>
      <p>PBR materials plus Stage 6 sculpts and Stage 6.5 craft details.</p>
    </td>
  </tr>
</table>

The interface defaults to English with a one-click Vietnamese toggle and stays responsive down to `375×667` (iPhone SE), with mobile sheets that keep the 3D scene visible. Camera presets are strict: `hero` is always `{ vi: "Toàn cảnh", en: "Overview" }`, and every other preset names an existing `parts[].id` and copies that part's label verbatim — the manifest schema rejects invented preset names. Heritage assets load lazily; nothing is preloaded on mount.

Stage 6.5 details fall into three tiers: `plaque_decal` (deterministic SVG calligraphy — Hán-Nôm characters never pass through a 3D model), `modular_relief` (instanced, `castShadow: false`, within the 25,000-triangle budget), and `hero_sculpt` (freestanding silhouettes). Every detail manifest cites its reference photos and is gated by `evaluateDetailManifest`.

### Evidence-Driven Audit Proof — Tháp Rùa v6.0 → v6.1.0

v6.1.0 was not a styling pass. Reference photos were re-measured, the CAD was rebuilt against them, and every part was re-reviewed before release.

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

- **Four Meshy roof dragons** — `roofDragon.glb` (439 KB, 5,000 triangles), cobalt-blue and white ceramic-mosaic texture, instanced on all four hips at `castShadow: false`.
- **`apertureGate` 32/32 PASS** — window apertures measured from two oblique reference photographs against the rendered arcades: width, centre, crown, and storey ratio, per opening.
- **Tier 2 proportional rebuild and capped skirt roof** — the upper arcade was resized to the traced reference proportions, with pointed arches, cleaner plaster and quoins, and roof ribs capped so the skirt reads as a continuous tiled band.
- **Component coverage audit** — every part in a monument manifest carries a `C1..C6` acceptance record; `evaluateComponentCoverage` fails `D0_exhaustive_part_coverage` unless every part is audited exactly once, and `D5_criteria_completeness` requires zero failing criteria before a part can be `accepted`.

> [!IMPORTANT]
> Every part in the Inspector surfaces its **Reconstruction Basis** — *Observed Geometry*, *Architectural Inference*, or *AI-Synthesized Detail* — alongside **Wikimedia Archival Visual Proofs** (author, license, source link) and a generated **CAD Blueprint**. Nothing inferred or synthesized is ever presented as observed. The viewer is responsive down to `375×667` (iPhone SE).
>
> <details>
> <summary>Mobile layout preview (375×667)</summary>
>
> ![Timber viewer at 375×667 mobile width with the mobile inspector sheet open](docs/shots/v6.1/mobile-responsive.jpg)
>
> </details>

## Architecture

![Timber · Mộc Bản Architecture](docs/diagrams/architecture-v6.1.png)

- **Reusable double-curved Vietnamese roof kernel** — [`model-builder/src/roof-surface.ts`](model-builder/src/roof-surface.ts) builds monument-agnostic roofs on Sculta `sheet()` surfaces: *jǔzhé* slope concavity, $C^2$ *qǐqiào* corner lift, Darboux eave drip tiles, *bờ chảy* hip ridges, *đầu đao* seating, recessed soffits, and *xiēshān* gables that close every roof end. Every part passes strict watertight evaluation (`evalStrict`).
- **Declarative zero-UI-code detail layer** — [`src/scene/ManifestDetailLayer.tsx`](src/scene/ManifestDetailLayer.tsx) renders plaques, relief panels, pierced friezes, instanced sculpts and couplet atlases from [`data/monuments/`](data/monuments/) `*.overlays.json`. Adding a detail is a data change, not new React or three.js code. Repeating elements stay instanced with `castShadow: false`, and exactly one unclipped physical shadow exists per scene.
- **Closed-loop Escalation Router** — [`orchestrator/`](orchestrator/) runs `STAGE_ORDER` (`research → init → extract → cad → texture → sculpts → detail → vlm_review → verify`) with checkpointed state and routes failed reviews back to the owning stage: missing evidence to Stage 0, geometry blockers to Stage 3 CAD, material defects to Stage 5. Defect fingerprints prevent oscillation and paid loops are bounded (`maxNanoBananaCalls = 6`, `maxDetailCostUsd = $0.60`).
- **Static `≤ 5 MB` heritage bundles, 0 runtime API keys** — GLB, pre-baked WebP PBR maps, blueprints and JSON manifests ship from `public/` on Vercel CDN. The browser makes no model calls and needs no API key; every model call happens at build time.

## Project Structure

| Directory | Component | Description |
| --- | --- | --- |
| `data/` | Monument data | `monuments.json`, per-monument manifests, overlays, detail manifests, research records |
| `source-scraper/` | Stage 0 research | Crawl → clean text → parameter extraction → validation → report |
| `model-builder/` | Stage 3 CAD | Sculta CAD kernel, `roof-surface.ts`, parts, hypergraph, strict watertight eval |
| `texture-pipeline/` | Stage 5 lookdev | CC0 fetch, calibrate, pack, 6-gate eval, sculpt normalize, sync |
| `orchestrator/` | Pipeline loop | Stage runner, escalation router, silhouette gate, detail stage, VLM critic |
| `src/` | Viewer runtime | Next.js 16 App Router + React Three Fiber atlas, 3-tab viewer, Inspector |
| `scripts/` | Tooling | Asset builders, capture contracts, new-monument scaffolder, GPU helpers |
| `public/` | Static bundles | Synced GLBs, sculpts, PBR maps, blueprints, proofs, OG images, thumbs |
| `docs/` | Documentation | Submission notes, component-review process, specs, screenshots, architecture diagram |
| `tests/` | Test suites | Vitest unit tests and Playwright E2E tests |

## Models, Fireworks Nexus & AI Disclosure

Every model call is build-time only. Fireworks Nexus is the single model router, always addressed as **`auto`** (the Nexus Pro plan requires `auto`; named models return HTTP 403).

| Stage / Role | Model / Tool | Code Path & Responsibility |
| --- | --- | --- |
| Stage 8 multimodal critic | Fireworks Nexus `auto` | [`orchestrator/src/vlm-client.ts`](orchestrator/src/vlm-client.ts) — sends renders and reference photos to Nexus `auto`; grades silhouettes, materials and contacts |
| Stage 0 planner | Fireworks Nexus `auto` | [`orchestrator/src/research/planner.ts`](orchestrator/src/research/planner.ts) — decomposes a monument into parts, bilingual queries and target parameters |
| Stage 0 photo review | Fireworks Nexus `auto` | [`orchestrator/src/research/photo-review.ts`](orchestrator/src/research/photo-review.ts) — names each photo's camera angle and drops photos that do not show the monument |
| Scraper client | Fireworks Nexus `auto` | [`source-scraper/src/nexus.ts`](source-scraper/src/nexus.ts) — OpenAI-compatible client pinned to `auto` with retries, token accounting and latency logs |
| Parameter extraction | Fireworks Nexus `auto` | [`source-scraper/src/extract.ts`](source-scraper/src/extract.ts) — extracts cited dimensions and facts, marking estimates explicitly |
| Texture critic | Fireworks Nexus `auto` | [`texture-pipeline/src/vlm-eval.ts`](texture-pipeline/src/vlm-eval.ts) — grades generated materials against real photo crops on a six-axis rubric |
| Build and review agents | Fireworks Nexus `auto` | Claude Code agents, one issue per branch through a merge queue, plus separate reviewer agents with a fixed `VERDICT` format |
| Organic roof hero sculpts | Meshy | Roof ornaments such as the four Tháp Rùa dragons (`roofDragon.glb`), normalized and budgeted before shipping |
| Modular heritage reliefs | Nano Banana 3 | Stage 6.5 reliefs within a six-call, $0.60 budget; flat plaques and calligraphy stay deterministic SVG |
| Thesis, curation, review | Human (`khanhtiet`) | Product direction, choice of monuments, visual review of every render, architectural corrections, source and license curation, releases |

Stage 8 findings are graded against explicit gates — `evalStrict` watertightness, `silhouette_gate`, `apertureGate`, and the `D0–D8` component coverage audit. Any failure blocks artifact export and routes back through the Escalation Router to the owning build stage.

> [!TIP]
> Fireworks Nexus `auto` routes build-time AI calls only. The deployed viewer is static: no Nexus call, no server route, no API key in the browser. That means instant browser load, no runtime hallucination, and deterministic CI that makes no paid API calls. Dry-runs make zero paid calls; missing keys fall back to deterministic local checks.

## Local Development & Verification

**Prerequisites:** Node 24+ (`engines.node >= 24`, `.nvmrc` pinned to 24) and npm. Running the viewer needs **no API key and no `.env` file**.

1. Clone the repository: `git clone https://github.com/duongnq2798/timber.git && cd timber`
2. Install dependencies: `npm ci`
3. Start the viewer: `npm run dev` → http://localhost:3000
4. Verify before contributing: `npm run lint && npm run typecheck && npm test`

| Command | Purpose |
| --- | --- |
| `npm run build` / `npm run start` | Production build and local serve |
| `npm run test:e2e` | Playwright smoke, mobile and axe checks |
| `npm run shot` | Real-GPU screenshot capture |
| `npm run sync:models` | Sync built GLBs and blueprints into `public/` |
| `make monument/check-all` | Validate every monument manifest, coverage and gates |
| `make monument/auto-dry-run MONUMENT=<slug>` | Plan a full pipeline run at $0 |

Workspace suites run with `npm --workspace <name> run lint && npm --workspace <name> test` for `source-scraper`, `model-builder`, `texture-pipeline` and `orchestrator`. For the full pipeline, `make install` runs `npm ci` across every workspace and `make viewer/dev` starts the dev server. Build-time stages read keys from the environment only (`NEXUS_API_KEY`, `GEMINI_API_KEY` / `GEMINI_IMAGE_MODEL`, `MESHY_API_KEY`, optional `TINYFISH_API_KEY`); they are never committed and never reach the browser.

Deterministic geometry, procedural CAD, manifest validation and the audit gates are plain TypeScript; every inferred or synthesized element is labelled in the epistemic provenance system.

**Tests:** **1,443 passing tests** — root viewer 582, orchestrator 610, texture-pipeline 124, model-builder 95, source-scraper 32. CI runs on every push to `main` and every pull request: lint and tests for all workspaces, `make monument/check-all`, root lint, typecheck and production build, root unit tests, then Playwright E2E with cached Chromium. CI uses no GPU and makes no paid API calls.

**Troubleshooting:** if the browser cannot create a WebGL context, a notice replaces the 3D scene while the atlas and Inspector still render. `npm run shot` refuses software renderers — run it on a real GPU or pass `--allow-software`. Playwright needs `npx playwright install chromium` once. Paid stages require their key plus an explicit approval flag; dry-runs make zero paid calls.

**Credits & License:** [MIT](LICENSE) © 2026 khanhtiet. Texture and photo credits in [public/textures/CREDITS.md](public/textures/CREDITS.md); the per-component evidence process in [docs/component-review.md](docs/component-review.md).
