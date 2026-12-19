<h2 align="center">Timber · Mộc Bản: 3D Atlas of Vietnamese Heritage Architecture</h2>

<h3 align="center">[ <a href="https://timber-pink.vercel.app">🌐 Live 3D Atlas</a> ]</h3>

![Timber · Mộc Bản: Khuê Văn Các reconstructed in 3D](docs/shots/v6.1/hero-khue-van-cac.jpg)

Welcome to the **Timber · Mộc Bản** repository. Timber (Mộc Bản) is a **Real-world Architecture Reconstruction Engine** powering a **3D Atlas of Vietnamese Heritage Architecture**. Starting from the name of a real monument in plain text, automated agents research historical records and photographs, measure real proportions, write parametric 3D CAD code, verify the structure against archival photos, and publish an interactive 3D room on the web.

Generative AI excels at inventing new visuals, not faithfully rebuilding real places. Because generative models predict probabilities rather than copying physical reality, they hallucinate rare historical details (Kalai & Vempala, STOC 2024), smooth away distinctive craft over repeated passes (Shumailov et al., Nature 2024), distort real geometry under edits (Tov et al., SIGGRAPH 2021; Mokady et al., CVPR 2023), and converge toward generic sameness (Doshi & Hauser, Science Advances 2024). Timber takes the opposite path: deterministic parametric CAD defines the structure, automated geometric checks verify accuracy against real photographs, and AI handles research, code generation, visual review, and small decorative ornaments.

## Reconstruction Workflow

1. **Archival Research (`source-scraper/`)**: Given a monument name in text, agents gather historical records, dimensions, and CC-licensed Wikimedia photographs with citations.
2. **Parametric CAD (`model-builder/`)**: Generates watertight 3D structural geometry in code, including a reusable curved-roof kernel (`roof-surface.ts`) verified against reference photos (`apertureGate` 32/32 on Tháp Rùa).
3. **Materials & Sculpted Craft (`texture-pipeline/`)**: Calibrates realistic PBR wood, tile, and stone materials and mounts bounded decorative ornaments (such as Meshy roof dragons and small carved reliefs) strictly inside the Finished stage, keeping each web bundle under 5 MB.
4. **Closed-Loop Orchestration (`orchestrator/`)**: Runs the 10-stage pipeline and multimodal visual review through Fireworks Nexus `auto`, routing any evidence gap, geometry blocker, or material defect back to the owning stage until every check passes.
5. **Interactive 3D Atlas (`src/`)**: Publishes the verified static bundle to a bilingual (English and Vietnamese) web atlas where visitors explore monuments on a map and inspect each building across Woodblock, Materials, and Finished stages with zero runtime API keys.

![Timber Architecture](docs/diagrams/architecture-v6.1.png)

The ecosystem is released under the MIT License for both non-commercial and commercial use.

## News

  - [2026-12-19]: [v6.1.0](https://github.com/duongnq2798/timber/releases/tag/v6.1.0) released. Rebuilt [Tháp Rùa](https://timber-pink.vercel.app/monument/thap-rua) from archival photos, passing all 32 window-proportion checks, and added four sculpted ceramic-mosaic roof dragons. Each monument page now also shows its archival proofs and a generated CAD blueprint.
  - [2026-12-18]: [v6.0.0](https://github.com/duongnq2798/timber/releases/tag/v6.0.0) released. Added a data-driven detail layer that renders new ornaments without UI changes, a Reconstruction Basis panel in the 3D inspector, and shareable preview cards for each monument.
  - [2026-12-17]: [v5.0.0](https://github.com/duongnq2798/timber/releases/tag/v5.0.0) released. Introduced the reusable curved-roof CAD kernel for traditional Vietnamese roofs and a 10-stage pipeline that routes every defect back to the stage that can fix it.

## Reconstructed Monuments

<table>
  <tr>
    <td width="33%" valign="top">
      <a href="https://timber-pink.vercel.app/monument/khue-van-cac">
        <img src="docs/shots/v6.1/card-khue-van-cac.jpg" alt="Khuê Văn Các reconstructed in 3D" />
      </a>
      <h3><a href="https://timber-pink.vercel.app/monument/khue-van-cac">Khuê Văn Các</a></h3>
      <p><strong>1805 · Hà Nội</strong><br/>Square eight-roof pavilion at Văn Miếu, Hà Nội.</p>
    </td>
    <td width="33%" valign="top">
      <a href="https://timber-pink.vercel.app/monument/thap-rua">
        <img src="docs/shots/v6.1/card-thap-rua.jpg" alt="Tháp Rùa reconstructed in 3D" />
      </a>
      <h3><a href="https://timber-pink.vercel.app/monument/thap-rua">Tháp Rùa</a></h3>
      <p><strong>1886 · Hà Nội · v6.1.0</strong><br/>Three-tier Gothic-Vietnamese tower on Hoàn Kiếm Lake with four ceramic-mosaic roof dragons.</p>
    </td>
    <td width="33%" valign="top">
      <a href="https://timber-pink.vercel.app/monument/chua-mot-cot">
        <img src="docs/shots/v6.1/card-chua-mot-cot.jpg" alt="Chùa Một Cột reconstructed in 3D" />
      </a>
      <h3><a href="https://timber-pink.vercel.app/monument/chua-mot-cot">Chùa Một Cột</a></h3>
      <p><strong>1049 · Hà Nội</strong><br/>Timber lotus pavilion rising on a single stone pillar in Linh Chiểu Pond.</p>
    </td>
  </tr>
</table>

**Roadmap:** Ngọ Môn (Huế), Chùa Cầu (Hội An), and Chùa Giác Lâm (Ho Chi Minh City) are next on the atlas.

## Repository Structure

```text
timber/
├── src/                    # Web atlas and 3D monument viewer
├── model-builder/          # Parametric 3D CAD and curved-roof engine
├── orchestrator/           # Automated 10-stage reconstruction workflow
├── texture-pipeline/       # Materials, ornaments, and texture calibration
├── source-scraper/         # Automated archival research and photo collection
├── data/                   # Monument specs, citations, and evidence records
├── public/                 # Built 3D models, textures, and archival proofs
├── scripts/                # Screenshot, asset, and optional GPU tools
├── docs/                   # Architecture diagrams, review guide, and shots
├── tests/                  # Automated unit and browser tests
├── Makefile                # Shortcuts for running pipeline and checks
├── package.json            # Workspace dependencies and npm scripts
└── README.md               # Project overview and quick start
```

## Installation

### 1. Environment

Timber requires **Node.js 24+** (`.nvmrc` is pinned to 24) and npm. Confirm that your shell resolves Node.js 24 or newer:

```bash
node -v
```

### 2. Runtime Prerequisites

The web atlas runs locally and on Vercel with zero API keys and no `.env` file: every model call happens at build time and the built bundles ship from `public/`. Only the optional build-time pipeline stages read `NEXUS_API_KEY`, `MESHY_API_KEY`, `GEMINI_API_KEY`, or `TINYFISH_API_KEY` from the environment. They are never committed and never reach the browser. Optional CUDA helpers live in [`scripts/gpu/README.md`](scripts/gpu/README.md); the committed CI pipeline is deterministic on CPU.

### 3. Install Timber

Clone the repository and start the viewer:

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

If you use any part of Timber · Mộc Bản in your work, please consider citing the project:

```bibtex
@misc{timber2026mocban,
  title={Timber · Mộc Bản: Real-world Architecture Reconstruction Engine},
  author={Tiet, K.},
  year={2026},
  url={https://github.com/duongnq2798/timber},
}
```

## Contributing

We welcome patches and contributions. See [docs/component-review.md](docs/component-review.md) for the per-component evidence process every reconstruction follows.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file and [public/textures/CREDITS.md](public/textures/CREDITS.md) for details.
