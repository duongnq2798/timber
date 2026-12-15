# Timber · Mộc Bản

A bilingual (Vietnamese/English) 3D reconstruction of **Chùa Một Cột** — Hà
Nội's One Pillar Pagoda — rebuilt piece by piece on a moonlit night, from cited
historical parameters.

![Timber · Mộc Bản on the đêm rằm night stage](docs/shots/hero-desktop.jpg)

<!-- TODO(coordinator): replace docs/shots/hero-desktop.jpg with the final
     real-GPU hero shot (same filename or update the path above). -->

## What it is

Timber · Mộc Bản is a web app for anyone who wants to understand a Vietnamese
landmark rather than just see a photo of it: visitors planning a trip, students
studying Lý-dynasty architecture, and the diaspora reconnecting with a place
they know by name. Every historical and dimensional claim carries a source id.
The guide flags points the record leaves disputed, and the timeline marks the
eras whose exact form is undocumented, rather than inventing a detail.

The 3D model is generated procedurally from the cited parameters in `data/` —
there are no third-party 3D assets.

## Features

- **Đêm rằm night stage** — deep indigo sky, a plum glow at the horizon, a moon
  with a halo, hanging lanterns at the roof corners and lotus candles drifting
  on the pond. Night is the default look for every era.
- **"Dựng chùa" assembly** — a 20-second piece-by-piece build, from pond bank
  to ridge ornament, with play/pause, a scrubber, 0.5×–4× speed and a live
  counter ("1 462 / 1 624 cấu kiện"). Roof tiles are instanced and laid row by
  row; the rafters and fascia follow the roof-frame stage. A finished build
  folds into a single "Dựng chùa" button.
- **Exploded joinery** — pull the pavilion apart and inspect each part; every
  part is labelled in both languages with its cited parameters.
- **Timeline 1049 → today** — ten eras from the Diên Hựu founding to the
  present, including the 1954 destruction and the 1955 rebuild. Eras whose
  exact form is undocumented are marked as such.
- **Cited bilingual guide** — ask a question in Vietnamese or English and get a
  streamed answer grounded in a curated fact file. Each `[Fxx]` citation is a
  chip that opens the sources behind it; the answer shows first-token and total
  latency. Without a key, the guide answers offline from canned, sourced text.
- **"Tham quan" guided tour** — a one-button, seven-stop tour of the legend,
  the 1049 founding, the single pillar, the joinery, 1954–55 and today, with
  bilingual captions and source links. *(Coming with V6a.)*
  <!-- TODO(coordinator): remove "(Coming with V6a.)" once V6a is merged and
       verify the tour copy against src/lib/tour.ts. -->

## How it uses Fireworks Nexus

### At runtime

The guide posts to `/api/guide`. The server retrieves the facts relevant to the
question (keyword and bigram scoring over the curated fact file, always unioned
with the core founding/legend/rebuild facts), builds a system prompt that
forbids guessing and requires `[Fxx]` citations, and calls **Fireworks Nexus**:

- base URL `https://api.fireworks.ai/inference/v1`
- model **`auto`** — Nexus routes each request across open-weight models (for
  example Kimi, GLM and DeepSeek on Fireworks) and closed-weight models (Claude)
- key read from `NEXUS_API_KEY`, server-side only — never sent to the browser

The answer **streams** token by token. The route measures **time to first
token** and **total time**, returning the former as `x-guide-latency-ms` and
both in a nonce-framed stream trailer; the panel shows a line such as
"Chữ đầu sau 0,42 s · xong trong 1,21 s · Fireworks Nexus".

The prompt treats the question as untrusted data: the system message tells the
model to ignore instructions inside it, delimiter tags are neutralised, and the
timing record is framed with a per-request nonce so model output cannot forge
it. If the key is missing, the request times out, or Nexus errors, the route
falls back to `data/qa-fallback.chua-mot-cot.json` with
`x-guide-source: fallback`, and the panel says "Trả lời ngoại tuyến" / "Answered
offline". Requests are rate-limited per visitor and per day.

### To build it

Every line of product code in this repository was written by **Claude Code**
agents (Gas Town "polecats"), whose requests were routed through **Fireworks
Nexus `auto`**. A separate Nexus reviewer agent reviewed every change before
merge, returning either `REQUEST_CHANGES` with findings or `APPROVE`. A desktop
Claude Code session coordinated the agents, checked real-GPU screenshots and
merged.

## Measured numbers

- Frame rate on an Intel UHD laptop at 1280×800: **TBD**
- Guide first-token latency, median of 5 requests: **TBD**

## Architecture

```mermaid
flowchart LR
  data["data/ — cited facts, parameters, timeline, sources"] --> geometry["src/geometry — procedural geometry"]
  geometry --> scene["src/scene — R3F scene: night stage, assembly, explode"]
  scene --> ui["src/ui — dock, timeline, build controls, guide"]
  ui -->|"POST /api/guide"| route["src/app/api/guide"]
  route --> retrieve["fact retrieval + prompt"]
  retrieve --> nexus["Fireworks Nexus — model: auto"]
  nexus -->|"stream + timings"| route
  route -->|"no key / error"| fallback["canned sourced answers"]
```

The building itself is plain data → pure geometry functions (`roofCurve.ts`,
`struts.ts`, `pond.tsx`, …) → React Three Fiber components. The guide is
independent of the scene: the client panel talks only to the Next.js route.

## Data and sources

- [`data/sources.json`](data/sources.json) — every source, with links.
- [`data/chua-mot-cot.json`](data/chua-mot-cot.json) — cited building
  parameters; estimated values carry a bilingual "ước tính / estimate" badge.
- [`data/timeline.chua-mot-cot.json`](data/timeline.chua-mot-cot.json) — the ten
  eras.
- [`data/facts.chua-mot-cot.md`](data/facts.chua-mot-cot.md) — the guide's fact
  file, one fact per line with its source ids.

The procedural model is an **interpretation of cited parameters, not a
survey**. No public measured drawing exists; the fact file records that the
total height and the pillar's buried depth are not published (F13), and the
guide will say so when asked.

## Run locally

Requires **Node 24**.

```bash
npm ci
cp .env.example .env.local   # set NEXUS_API_KEY for live guide answers
npm run dev                  # http://localhost:3000
```

`NEXUS_API_KEY` is optional: without it the app runs the same and the guide
serves its offline answers.

## Tests

```bash
npm run lint
npm run typecheck
npm test          # Vitest unit tests
npm run test:e2e  # Playwright smoke, accessibility and screenshots
```

## AI assistance disclosure

- **Product code:** written by Claude Code agents (Gas Town polecats) whose
  requests were routed through Fireworks Nexus `auto`, which selected among the
  models it routes — open-weight (for example Kimi, GLM and DeepSeek) and
  closed-weight Claude models.
- **Review:** a separate Claude Code reviewer agent, also routed through Nexus,
  reviewed each merge.
- **Coordination:** a separate desktop Claude Code session running **Claude Opus
  5.5**, not routed through Nexus, acted as coordinator. It planned the tasks,
  captured the real-GPU screenshots, measured fps and guide latency, and merged
  reviewed branches. It wrote no product code.
- **No prior work:** this project started on **15 December 2026**; everything in
  the repository was produced for this submission.
- **Third-party libraries:** Next.js, React, three.js, React Three Fiber, drei,
  `@react-three/postprocessing`/postprocessing, zustand, zod, the OpenAI Node
  SDK (used only to call the Nexus API), and Tailwind CSS; tests use Vitest,
  Testing Library, Playwright and axe-core.

## License

MIT — see [`LICENSE`](LICENSE). © 2026 Duong Nguyen.
