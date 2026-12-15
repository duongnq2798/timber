# Timber · Mộc Bản

A bilingual, source-cited 3D reconstruction of Hà Nội's One Pillar Pagoda, with an AI guide powered by Fireworks Nexus.

<!-- Live demo: the owner adds the deployment URL here, e.g.
     [Live demo](https://timber-moc-ban.vercel.app) · -->
[Docs](docs/spec.md) · [Submission notes](docs/submission.md) · [License](LICENSE)

![Timber · Mộc Bản on the đêm rằm night stage](docs/shots/hero-desktop.jpg)

## Overview

Timber · Mộc Bản is a bilingual (Vietnamese/English) web app about **Chùa Một
Cột**, the One Pillar Pagoda in Hà Nội. Its guide answers questions in either
language, streaming from Fireworks Nexus and citing a curated fact file whose
`[Fxx]` chips open the underlying sources. A timeline walks from the 1049
founding to today, including the 1954 destruction and the 1955 rebuild, and
marks eras whose exact form is undocumented. Underneath, the pagoda itself is
generated procedurally from cited parameters — no 3D assets — which is the
technical foundation the rest of the app builds on.

## Features

- **Đêm rằm night stage** — the default look for every era: indigo sky, moon
  with a halo, lanterns at the roof corners, lotus candles on the pond.
- **"Dựng chùa" assembly** — a 20-second piece-by-piece build with play/pause,
  a scrubber, 0.5×–4× speed and a live piece counter; roof tiles are instanced
  and laid row by row.
- **Exploded joinery** — pull the pavilion apart; each part is labelled in both
  languages with its cited parameters.
- **Timeline 1049 → today** — ten eras from the Diên Hựu founding to the
  present, including 1954 (destroyed) and 1955 (rebuilt).
- **Cited bilingual guide** — streamed answers in VI/EN with `[Fxx]` citation
  chips, first-token and total latency, and an offline fallback.
- **"Tham quan" guided tour** — an about 72 s tour of 8 stops with cited
  captions, play/pause/skip, progress dots and Esc to exit; reduced motion
  cuts between stops instead of flying.

## Quick start

Prerequisites: **Node 24** (`.nvmrc`, `engines: ">=24"`) and npm.

```bash
git clone https://github.com/duongnq2798/timber.git
cd timber
npm ci
cp .env.example .env.local
npm run dev
```

Then open <http://localhost:3000>.

**The app runs fully without a key.** The 3D scene, the build animation, the
exploded view and the timeline all work, and the guide answers from its
offline, cited answers. Adding `NEXUS_API_KEY` switches the guide to live
Nexus answers.

## Environment variables

| Name             | Required | Default | Purpose                                                        |
| ---------------- | -------- | ------- | -------------------------------------------------------------- |
| `NEXUS_API_KEY`  | No       | —       | Fireworks Nexus key for the guide. Server-only: read in `src/app/api/guide/route.ts` and never sent to the browser. |
| `GUIDE_DAILY_CAP` | No      | `500`   | Global cap on guide calls per day across all visitors.         |

- Never give either variable a `NEXT_PUBLIC_` prefix: prefixed values are
  inlined into the browser bundle at build time.
- `.env.local` is git-ignored; keep real values there, not in the repo.
- The `.env.example` placeholder is intentionally empty — it must never look
  like a real key.

## Scripts

| Script               | What it does                                                              |
| -------------------- | ------------------------------------------------------------------------- |
| `npm run dev`        | Next.js dev server at `http://localhost:3000`.                             |
| `npm run build`      | Production build.                                                          |
| `npm run start`      | Serve the production build.                                                |
| `npm run lint`       | ESLint.                                                                    |
| `npm run typecheck`  | `tsc --noEmit`.                                                            |
| `npm test`           | Vitest unit tests (node + jsdom projects).                                 |
| `npm run test:e2e`   | Playwright end-to-end smoke, accessibility and screenshots.                |
| `npm run shot`       | Reuse or start a dev server, then capture 1280×800 and 390×844 screenshots into `docs/shots/` (`SHOT_BASE_URL`/`SHOT_PORT` override the target). |

## How it works

```mermaid
flowchart LR
  data["data/ — cited facts, parameters, timeline, sources"] --> geometry["src/geometry — procedural geometry"]
  geometry --> scene["src/scene — R3F scene: night stage, assembly, explode"]
  scene --> ui["src/ui — dock, timeline, build controls, guide"]
  ui -->|"POST /api/guide"| route["src/app/api/guide"]
  route --> server["src/server — prompt, facts, Nexus client, fallback"]
  server --> nexus["Fireworks Nexus — model: auto"]
  nexus -->|"stream + timings"| route
  route -->|"no key / timeout / error"| fallback["canned sourced answers"]
```

- `data/chua-mot-cot.json` holds the cited building parameters;
  `src/geometry/roofCurve.ts`, `struts.ts`, `pond.tsx` and friends turn them
  into pure specs, and the components in the same folder build the meshes.
- `src/scene/Scene.tsx` mounts the canvas; `Lighting.tsx` and `SkyDome.tsx`
  carry the đêm rằm stage, `Assembly.tsx` drives the build, and
  `ChuaMotCot.tsx` composes the parts and the exploded view.
- `src/lib/tour.ts` holds the 8-stop tour script, timings and cues;
  `src/scene/Tour.tsx` flies the camera and applies the timeline/explode cues,
  and `src/ui/TourControls.tsx` renders the caption card and controls.
- `src/lib/store.ts` (zustand) is the single source of UI state, including the
  shared `build` state the assembly and the lantern finale read.
- `src/ui/Dock.tsx` lays out the parts rail, timeline and guide card so they
  never overlap at 1280×800 or 390×844.
- The guide is independent of the scene: `src/ui/GuidePanel.tsx` talks only to
  the Next.js route.

| Exploded joinery | Mid-build |
| --- | --- |
| ![Exploded joinery at night](docs/shots/exploded-1280.jpg) | ![The build in progress](docs/shots/building-1280.jpg) |

## How Fireworks Nexus is used

### At runtime

`src/app/api/guide/route.ts` validates the question (1–500 chars, `vi`/`en`),
applies rate limits (5/min and 30/day per visitor, `GUIDE_DAILY_CAP` per day
globally), and builds the prompt from `src/server/guide/prompt.ts`:
`src/lib/guide.ts#selectFacts` retrieves the facts relevant to the question
(keyword/bigram scoring, always unioned with the core facts F01/F02/F11).
`src/server/guide/nexus.ts` then calls the Nexus **OpenAI-compatible** endpoint
through the `openai` SDK:

- base URL `https://api.fireworks.ai/inference/v1`
- model `auto`
- 20-second timeout (`TIMEOUT_MS`)

The answer **streams**. The route measures time to first token and total time,
returns the first as `x-guide-latency-ms` and the model label as
`x-guide-model` (`Fireworks Nexus`), and appends both timings in a trailer
framed with a per-request nonce (`x-guide-meta-nonce`) so model output cannot
forge them. The prompt treats the question as untrusted data and neutralises
delimiter tags. On a missing key, timeout or Nexus error, the route answers
from `src/server/guide/fallback.ts` (`data/qa-fallback.chua-mot-cot.json`)
with `x-guide-source: fallback`, and the panel shows the offline notice.

### At build time

Every line of product code in this repository was written by **Claude Code**
agents (Gas Town "polecats") routed through **Fireworks Nexus `auto`**, and a
separate Nexus reviewer agent reviewed every change before merge. See the
[AI assistance disclosure](#ai-assistance-disclosure).

## Measured numbers

Measured on a dev build (`next dev`) by the coordinator on real hardware:

- about **66 fps** at 1280×800 on an Intel UHD laptop;
- guide time-to-first-token **median about 1.1 s over 5 requests** with fact
  retrieval, through Nexus `auto`.

## Data and sources

- [`data/sources.json`](data/sources.json) — every source, with links.
- [`data/chua-mot-cot.json`](data/chua-mot-cot.json) — cited building
  parameters; estimated values carry a bilingual "ước tính / estimate" badge.
- [`data/timeline.chua-mot-cot.json`](data/timeline.chua-mot-cot.json) — the
  ten eras.
- [`data/facts.chua-mot-cot.md`](data/facts.chua-mot-cot.md) — the guide's fact
  file, one fact per line with its source ids.

The procedural model is an **interpretation of cited parameters, not a
survey**. No public measured drawing exists; the fact file records that the
total height and the pillar's buried depth are not published (F13), and the
guide will say so when asked.

## Project structure

```
data/          cited facts, parameters, timeline and sources (JSON + markdown)
docs/          submission draft, design spec, screenshots
src/app/       Next.js App Router: the page and the guide API route
src/geometry/  pure spec functions and procedural part components
src/scene/     R3F scene: lighting, sky, water, lanterns, assembly, tour, camera
src/ui/        dock, timeline, build controls, guide panel, tour controls, part lists
src/lib/       zustand store, theme, i18n strings, guide retrieval, tour script
src/server/    guide prompt, fact parsing, Nexus client, fallback, rate limit
tests/         Vitest unit tests (node + jsdom) and Playwright e2e
scripts/       shot.mjs, the screenshot helper used by the visual review
```

## Testing

```bash
npm test                        # Vitest: 375 tests in 43 files
npx playwright install chromium # one-time, before the e2e suite
npm run test:e2e                # Playwright smoke, axe, screenshots
```

- Unit tests cover the pure logic: geometry specs, assembly ordering and
  timing, tour timing, guide retrieval and stream parsing, i18n and store.
- `tests/unit/bundle-secrets.test.ts` scans the built client bundle for the
  `NEXUS_API_KEY` value; CI builds with a sentinel key first so the scan is
  never skipped.
- CI (`.github/workflows/ci.yml`) runs: `npm ci`, lint, typecheck, build with
  the sentinel key, unit tests, then Playwright with its Chromium install.

## Deployment (Vercel)

1. Push the repository to GitHub.
2. Import it into Vercel; the Next.js framework preset is detected.
3. Add `NEXUS_API_KEY` as a server environment variable (no `NEXT_PUBLIC_`
   prefix).
4. Deploy. The site works without the key — the guide answers offline.

## Troubleshooting

- **Node < 24 gives an `EBADENGINE` warning, then fails later** — the engines
  field requires Node 24. Without engine-strict, `npm ci` only warns; the
  failure shows up at `npm run dev` or `npm run build`. Use `nvm use`
  (`.nvmrc` is checked in).
- **A notice replaces the 3D scene** — the browser could not create a WebGL
  context; the timeline and the guide still work.
- **The scene feels slow** — phones and tablets start on the low quality tier,
  and any measured rate under 40 fps drops to it (ambient occlusion, bloom and
  reflections off, device pixel ratio capped at 1).
- **The guide says it is offline** — no `NEXUS_API_KEY`, a 20-second Nexus
  timeout, or a Nexus error; the answer shown is the canned, cited one.
- **Playwright fails to launch** — run `npx playwright install chromium` once.

## AI assistance disclosure

- **Product code:** written by Claude Code agents (Gas Town polecats) whose
  requests were routed through Fireworks Nexus `auto`, which selects among the
  models it routes — open-weight (for example Kimi, GLM and DeepSeek) and
  closed-weight Claude models.
- **Review:** a separate Claude Code reviewer agent, also routed through Nexus,
  reviewed each merge.
- **Coordination:** a separate desktop Claude Code session running **Claude
  Opus 5.5**, not routed through Nexus, acted as coordinator. It planned the
  tasks, captured the real-GPU screenshots, measured fps and guide latency, and
  merged reviewed branches. It wrote no product code.
- **No prior work:** this project started on **15 December 2026**; everything
  in the repository was produced for this submission.
- **Third-party libraries:** Next.js, React, three.js, React Three Fiber, drei,
  `@react-three/postprocessing`/postprocessing, zustand, zod, the OpenAI Node
  SDK (used only to call the Nexus API), and Tailwind CSS; tests use Vitest,
  Testing Library, Playwright and axe-core.

## Contributing

Issues and pull requests are welcome — open an issue first for anything larger
than a docs fix. CI runs lint, typecheck, the production build, the unit suite
and the e2e suite, so keep pull requests small enough to review.

## License

[MIT](LICENSE) © 2026 Duong Nguyen.
