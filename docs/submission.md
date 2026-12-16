# HackerSquad submission — Timber · Mộc Bản

Draft answers for the submission form. The owner records the demo video in
person; the outline below is speaking notes, not a generated script.

## Project overview

**User.** Visitors planning a trip to Hà Nội, students studying Lý-dynasty
architecture, and the Vietnamese diaspora who know Chùa Một Cột by name but not
how it stands up or what its record actually says.

**Problem.** Most online material about the pagoda is a photo gallery plus
unattributed retellings. It is hard to tell what is documented, what is
estimated, and what is disputed — including the 1954 destruction and the 1955
rebuild. No public measured drawing exists.

**Approach.** Timber · Mộc Bản is a bilingual (Vietnamese/English) procedural
3D reconstruction of Chùa Một Cột built only from cited parameters in
`data/chua-mot-cot.json`. The building is generated in code — no 3D assets —
under a warm Light Studio on a giấy dó paper background, with PBR textures
matched to the real building. A visitor can orbit the model, assemble it piece
by piece in `Dựng chùa`, pull all 12 parts apart in `Tách kết cấu`, click any
part to read its dimensions and `[Fxx]` citations, switch to `Nguồn dữ liệu` to
see which parts rest on sources and which are estimated (5 sourced, 5 partial,
2 estimated), and read the history as text in `Thông tin`. Every parameter is
marked sourced or estimated in the data, and the provenance shading is derived
from those statuses rather than hard-coded.

## Track and weights

- **Track:** Indie.
- **Weights:** Open + closed. Fireworks Nexus `auto` routes between open-weight
  models (for example Kimi, GLM and DeepSeek on Fireworks) and closed-weight
  models (Claude). The exact mix of models used is shown in the Nexus dashboard
  screenshot attached to the submission.

## Coding agent and model

- **Coding agent:** Claude Code.
- **Model option:** Fireworks Nexus `auto`. Every coding, review and visual
  critique request from the build agents was routed through Nexus `auto`. The
  app itself makes no model calls at runtime.
- **Coordination (not through Nexus):** a separate desktop Claude Code session
  (Claude Opus 5.5) planned the tasks, captured the real-GPU screenshots,
  measured FPS and scene-ready time, and merged reviewed branches. It wrote no
  product code.

## How the Nexus activity connects to the project

Nexus is used at build time, and its output is the repository itself:

1. **Implementation** — all product code was written by Claude Code agents in
   Gas Town (polecats), routed through Nexus `auto`, working one issue per
   branch and submitting through a merge queue.
2. **Review** — separate `claude -p` Claude Code reviewer agents, also routed
   through Nexus `auto`, reviewed every merge with a fixed `VERDICT` format.
3. **Texture critic loop** — a multi-agent workflow in two rounds, all routed
   through Nexus `auto`: material research → lookdev spec → texture and
   material builder → real-GPU capture through the `?shot=` contract → visual
   critic scoring six criteria and returning concrete fixes to the builder.

The app has no runtime Nexus call: there is no API key, server route or
network dependency in the deployed site.

## Demo video outline (about 3 minutes, speaking notes)

The owner records this personally. No AI voice or AI video.

### 1. The problem — 0:00–0:20

> "Chùa Một Cột is one of Việt Nam's best-known buildings, and almost
> everything online about it is a photo with an unsourced story. I wanted a
> version where you can see how it is built and check where every claim comes
> from — and see plainly which parts are estimates."

### 2. Hero and how it was built — 0:20–0:50

Show the app in `Xem`: the full-bleed Light Studio on paper, the pagoda on its
stone pillar in the lotus pond, the crisp shadow on the paper.

> "Timber · Mộc Bản is a bilingual 3D reconstruction generated in code from
> cited parameters in `data/` — no 3D assets. I built it with Claude Code
> agents in Gas Town, all routed through Fireworks Nexus `auto`, with separate
> Nexus reviewer agents checking every merge and a multi-agent texture workflow
> that researched the real building, baked the maps and critiqued the renders."

Show the repository briefly: the `data/` folder, `src/geometry`, and a merge
review note.

### 3. Working demo with a real input — 0:50–2:20

Screen recording, no cuts inside the interactions:

1. **`Tách kết cấu`** — click the mode and drag the slider to 100%. The twelve
   parts separate vertically above the pond, showing the load path from the
   stone pillar through the struts to the floor frame, columns, roof frame,
   tiles and ridge ornament.
2. **Inspect a part with `[Fxx]`** — click **Cột đá** (or open `Bộ phận` and
   choose it). Read the inspector: 1.2 m diameter, 4 m tall, two stacked stone
   blocks, each parameter marked sourced or estimated, and the `[Fxx]`
   citation links opening the underlying sources. Press `Esc` to close.
3. **`Nguồn dữ liệu`** — switch the toggle from `Chất liệu` to `Nguồn dữ liệu`.
   The scene recolours into three matte tiers and the legend appears:
   **Có nguồn · 5**, **Một phần · 5**, **Ước lượng · 2**. Say that the tiers
   come from the per-parameter statuses in `data/chua-mot-cot.json`, and that
   the record admits no measured drawing exists (F13). Switch back to
   `Chất liệu`.
4. **`Dựng chùa`** — click the mode. It opens on the finished pagoda, paused.
   Press play, pause mid-build to show the piece counter and stage name, scrub
   to the middle, and let it finish. Mention the 20-second sequence and the
   0.5×–4× speeds.
5. **Close-ups** — orbit or use `R` to reset the camera, then zoom into the
   struts and stone pillar and into the terracotta roof tiles and upturned đầu
   đao. Mention the UV fix that runs the lim-wood grain along each member and
   the 30 pre-baked WebP textures (~908 KB).
6. **`Việt / English`** — switch language to show the bilingual interface, and
   open `Thông tin` to show the 1049 → today history as plain text. Press `H`
   to hide the UI and `H` again to bring it back.

### 4. Favorite thing about Fireworks Nexus — 2:20–2:50

> "My favorite thing about Fireworks Nexus is `auto`: I could point every
> coding agent, every reviewer and every texture-workflow agent at one model
> name and let Nexus pick. The same `auto` route produced the code, the
> reviews and the visual critiques that shaped the textures."

### 5. Close — 2:50–3:00

> "Timber · Mộc Bản — a cited, buildable Chùa Một Cột. Open source, MIT."

## Links

- Repository: TBD (owner adds the public URL)
- Live demo: TBD (owner adds the deployment URL)
- Screenshots: `docs/shots/mvp-0.2/`
- MVP spec: `docs/mvp-spec.md`
- Texture credits: `public/textures/CREDITS.md`
