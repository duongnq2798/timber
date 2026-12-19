<h1 align="center">Timber · Mộc Bản: Real-world Architecture Reconstruction Engine</h1>

<h3 align="center">[ <a href="https://timber-pink.vercel.app">🌐 Live 3D Atlas</a> ] · [ <a href="docs/submission.md">📄 Submission Notes</a> ]</h3>

![Timber · Mộc Bản Teaser](docs/shots/v6.1/atlas-home.jpg)

Welcome to the **Timber · Mộc Bản** repository. Timber (known in Vietnamese as *Mộc Bản*, meaning woodblock) is a **Real-world Architecture Reconstruction Engine** powering a **3D Atlas of Vietnamese Heritage Architecture**.

Generative AI excels at invention, not at faithful reconstruction. Because generative models sample probability distributions rather than copying physical reality, they hallucinate rare historical details (Kalai & Vempala, STOC 2024), and recursive generation collapses distinctive craft into statistical averages (Shumailov et al., Nature 2024). Latent-space editing trades geometric fidelity for editability (Tov et al., SIGGRAPH 2021; Mokady et al., CVPR 2023), while generative outputs converge toward collective sameness (Doshi & Hauser, Science Advances 2024). Timber flips this paradigm by placing a deterministic parametric CAD kernel and hard geometric gates at the core, confining AI to a closed-loop, evidence-audited engineering stack.

Our roadmap includes a nationwide 3D atlas of Vietnamese heritage monuments, with upcoming reconstructions of Ngọ Môn (Huế), Chùa Cầu (Hội An), and Chùa Giác Lâm (Ho Chi Minh City). Our open-source release currently includes three live Hanoi landmarks (**Chùa Một Cột**, **Khuê Văn Các**, and **Tháp Rùa**), our reusable double-curved Vietnamese roof CAD kernel, and our 10-stage closed-loop reconstruction pipeline orchestrated with Fireworks Nexus `auto`.

The ecosystem is released under the MIT permissive license suitable for both non-commercial and commercial applications.

## News

  - [2026-12-19]: [v6.1.0](https://github.com/duongnq2798/timber/releases/tag/v6.1.0) released with an evidence-driven [Tháp Rùa](https://timber-pink.vercel.app/monument/thap-rua) rebuild, 32/32 `apertureGate` pass, four ceramic-mosaic roof dragons, and About archival proofs with CAD Blueprint.
  - [2026-12-18]: [v6.0.0](https://github.com/duongnq2798/timber/releases/tag/v6.0.0) released with the zero-UI-code `ManifestDetailLayer`, the Inspector Reconstruction Basis, and per-monument OG cards.
  - [2026-12-17]: [v5.0.0](https://github.com/duongnq2798/timber/releases/tag/v5.0.0) released with the reusable double-curved Vietnamese roof kernel and the 10-stage Escalation Router.

## Timber Ecosystem Packages

Here we list all the available Timber packages:

| Package | Description | Status | Teaser |
| :---: | :--- | :---: | :---: |
| **[Heritage Atlas Viewer (`src/`)](https://timber-pink.vercel.app)** | Bilingual (English default, Vietnamese toggle) Next.js 16 and React Three Fiber atlas projected from real WGS-84 coordinates onto VN-2000. Renders each monument across three finishes (Woodblock, Materials, Finished) with an Inspector showing Reconstruction Basis, Wikimedia CC archival proofs, and CAD Blueprints. Ships static bundles under 5 MB per monument with zero runtime API keys. | `Live on Vercel`<br>`582/582 tests` | ![Khuê Văn Các finished view](docs/shots/v6.1/khue-van-cac-hero.jpg) |
| **[Parametric CAD Kernel (`model-builder/`)](model-builder/)** | Deterministic Sculta CAD library and reusable double-curved Vietnamese roof kernel (`roof-surface.ts`) modeling *jǔzhé* slope concavity, *qǐqiào* corner lift, *bờ chảy* hip ridges, and watertight gables (`evalStrict`). Enforces geometric accuracy against reference photographs (`apertureGate` 32/32 pass on Tháp Rùa v6.1.0). | `95/95 tests`<br>`32/32 apertureGate` | ![Tháp Rùa v6.1.0 rebuild](docs/shots/v6.1/thap-rua-after-v6.1.jpg) |
| **[Closed-Loop Orchestrator (`orchestrator/`)](orchestrator/)** | 10-stage agentic reconstruction pipeline (`research` through `verify`) with an Escalation Router that sends evidence gaps, `D6` geometry blockers, and material defects back to the owning build stage. Routes build-time coding agents, reviewers, Stage 0 research judges, and Stage 8 VLM critics through **Fireworks Nexus `auto`** (`orchestrator/src/vlm-client.ts`, `orchestrator/src/research/planner.ts`, `orchestrator/src/research/photo-review.ts`, `source-scraper/src/nexus.ts`, `texture-pipeline/src/vlm-eval.ts`). | `610/610 tests`<br>`Nexus auto` | ![Timber Architecture](docs/diagrams/architecture-v6.1.png) |
| **[Lookdev & Research Stack (`texture-pipeline/` & `source-scraper/`)](texture-pipeline/)** | Archival source discovery, calibrated CC0 PBR materials, bounded Meshy hero sculpts (such as the four 439 KB cobalt-blue ceramic-mosaic Tháp Rùa roof dragons), and Nano Banana 3 modular reliefs capped at $0.60 and mounted only in the Finished tab. | `156/156 tests`<br>`<= 5 MB bundle` | ![Tháp Rùa ceramic roof dragons](docs/shots/v6.1/thap-rua-dragons-closeup.jpg) |

## Repository Structure

```text
timber/
├── src/                    # Heritage atlas viewer (Next.js 16 + React Three Fiber)
├── model-builder/          # Deterministic Sculta CAD kernel and double-curved roof kernel
├── orchestrator/           # 10-stage closed-loop pipeline and Escalation Router
├── texture-pipeline/       # Lookdev, calibrated PBR materials, sculpts and detail bakes
├── source-scraper/         # Stage 0 archival research and parameter extraction
├── data/                   # Monument manifests, research records and citations
├── public/                 # Static heritage bundles, PBR maps, proofs, OG cards and thumbs
├── scripts/                # Asset builders, capture contracts and optional GPU helpers
├── docs/                   # Submission notes, component review process, diagrams and shots
├── tests/                  # Vitest unit tests and Playwright E2E tests
├── Makefile                # Pipeline, detail and monument validation targets
├── package.json            # Root workspace configuration and scripts
└── README.md               # Ecosystem overview and installation guide
```

## Installation

### 1. Environment

Timber requires **Node.js 24+** (`.nvmrc` is pinned to 24) and npm. Before
installing, confirm that your shell resolves Node.js 24 or newer:

```bash
node -v
```

### 2. Runtime Prerequisites (Build-Time Keys and Optional GPU Helpers)

The web viewer runs locally and on Vercel with **zero API keys and no `.env`
file**: every model call happens at build time and static bundles ship from
`public/`.

*   **Build-time keys (optional):** only the pipeline stages that call external
    services read these from the environment: `NEXUS_API_KEY` for Fireworks
    Nexus `auto`, `MESHY_API_KEY` for hero sculpts, `GEMINI_API_KEY` for Nano
    Banana 3 modular reliefs, and optional `TINYFISH_API_KEY` for archival
    source discovery. They are never committed and never reach the browser.
*   **GPU helpers (optional):** Depth-Anything-V2 silhouettes, neural
    normal/AO maps, and Blender Cycles baking live in `scripts/gpu/`. Setup
    instructions are in [`scripts/gpu/README.md`](scripts/gpu/README.md); the
    committed CI pipeline is deterministic on CPU.

### 3. Install Timber

Install the workspace and start the viewer with the commands below:

```bash
git clone https://github.com/duongnq2798/timber.git
cd timber
npm ci
npm run dev
```

Before contributing, verify lint, type checking, and unit tests:

```bash
npm run lint && npm run typecheck && npm test
```

The full unit suite reports **1,443 passing tests** across all workspaces.

## Citation
If you use any part of Timber · Mộc Bản in your work, please consider citing
the project:

```bibtex
@misc{timber2026mocban,
  title={Timber · Mộc Bản: Real-world Architecture Reconstruction Engine},
  author={Tiet, K.},
  year={2026},
  url={https://github.com/duongnq2798/timber},
}
```

## Contributing
We'd love to accept your patches and contributions to this project! See
[docs/component-review.md](docs/component-review.md) for the per-component
evidence process and [docs/submission.md](docs/submission.md) for the human
review and AI-assistance disclosure.

## License
This project is licensed under the MIT License. See the [LICENSE](LICENSE) file and [public/textures/CREDITS.md](public/textures/CREDITS.md) for details.
