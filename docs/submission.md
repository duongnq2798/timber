# HackerSquad submission — Timber · Mộc Bản

Draft answers for the submission form. The owner records the demo video in
person; the outline below is speaking notes, not a generated script.

## Project overview

**User.** Visitors planning a trip to Hà Nội, students studying Lý-dynasty
architecture, and the Vietnamese diaspora who know Chùa Một Cột by name but not
its story.

**Problem.** Most online material about the pagoda is a photo gallery plus
unattributed retellings. It is hard to tell what is documented, what is
estimated, and what is disputed — especially the 1954 destruction and the 1955
rebuild.

**Approach.** Timber · Mộc Bản is a bilingual (VI/EN) 3D reconstruction built
from cited parameters. A visitor can assemble the pagoda piece by piece on a
moonlit stage, pull the joinery apart, walk the timeline from 1049 to today,
and ask a guide that answers only from a curated, sourced fact file. Every
claim carries a source id; estimated parameters are labelled, the timeline
marks eras whose form is undocumented, and the guide flags points the record
leaves disputed. The 3D model is procedural — no third-party assets.

## Track and weights

- **Track:** Indie.
- **Weights:** Open + closed. Fireworks Nexus `auto` routes between open-weight
  models (for example Kimi, GLM and DeepSeek on Fireworks) and closed-weight
  models (Claude). The exact mix of models used is shown in the Nexus dashboard
  screenshot attached to the submission.

## Coding agent and model

- **Coding agent:** Claude Code.
- **Model option:** Fireworks Nexus `auto`. Every coding and review request from
  the build agents was routed through Nexus `auto`; the app's runtime guide
  calls Nexus `auto` as well.
- **Coordination (not through Nexus):** a separate desktop Claude Code session
  (Claude Opus 5.5) planned the tasks, captured the real-GPU screenshots,
  measured fps and guide latency, and merged reviewed branches. It wrote no
  product code.

## How the Nexus activity connects to the project

Nexus is used on both sides of the project:

1. **Build time** — all product code was written by Claude Code agents in Gas
   Town, routed through Nexus `auto`, and a separate Nexus reviewer agent
   reviewed every merge. The code, tests and docs in the repository are the
   direct output of that activity.
2. **Runtime** — the in-app guide streams answers from Nexus `auto`, grounded
   in the cited fact file, and reports first-token and total latency to the
   user.

## Demo video outline (about 3 minutes, speaking notes)

The owner records this personally. No AI voice or AI video.

### 1. The problem — 0:00–0:20

> "Chùa Một Cột is one of Việt Nam's best-known buildings, and almost
> everything online about it is a photo with an unsourced story. I wanted a
> version where you can see how it is built and check where every claim comes
> from."

### 2. Walkthrough and how it was built — 0:20–1:05

> "Timber · Mộc Bản is a bilingual 3D reconstruction. The model is generated
> from cited parameters in `data/` — no 3D assets. I built it with Claude Code
> agents in Gas Town, all routed through Fireworks Nexus `auto`, with a
> separate Nexus reviewer agent checking every merge. At runtime the guide also
> calls Nexus `auto`."

Show the repository briefly: the `data/` folder, `src/geometry`, and a merge
review note.

### 3. Working demo with a real input — 1:05–2:15

Screen recording, no cuts inside the interactions:

1. Open the app. It assembles itself on the đêm rằm night stage — pause the
   build with the counter visible, scrub to the middle, then let it finish.
2. Press **Tách kết cấu** to explode the joinery; click **Cột đá** and read its
   cited parameters.
3. Move the timeline to **1954** (destroyed) and then **1955** (rebuilt); say
   that who set the 1954 charges is disputed, and ask the guide about it.
4. Open **Hướng dẫn viên** and type a real question: *"Cột đá cao bao nhiêu?"*
   Let the answer stream. Click the `[F15]` chip to open its sources, then read
   the latency line ("Chữ đầu sau … s · Fireworks Nexus").
5. Switch to **EN** and ask *"When was it rebuilt?"* to show the bilingual
   answer and the 1955 citation.

### 4. Favorite thing about Fireworks Nexus — 2:15–2:50

> "My favorite thing about Fireworks Nexus is `auto`: I could point every
> coding agent and the runtime guide at one model name and let Nexus pick.
> A concrete example — the coordinator measured the guide's first-token time
> from the browser. It was about 1.5 to 1.9 seconds before we added retrieval,
> and about 1.1 seconds after, because only the relevant facts go into the
> prompt now. The latency line in the app makes that visible."

### 5. Close — 2:50–3:00

> "Timber · Mộc Bản — a cited, buildable Chùa Một Cột. Open source, MIT."

## Links

- Repository: TBD (owner adds the public URL)
- Live demo: TBD (owner adds the deployment URL)
- Screenshots: `docs/shots/`
