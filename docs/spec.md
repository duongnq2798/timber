> Superseded by docs/mvp-spec.md (MVP 0.2).

# Design: Timber (Mộc Bản) — 3D showcase of Vietnamese heritage architecture

Date: 2026-12-15 · Event: Fireworks Ultra-fast Buildathon, Indie track, Open + closed weights · Solo builder
Status: APPROVED by the user on 2026-12-15

## 1. Intent and the why

A browser experience that lets someone who has never been to Hà Nội understand, in about five minutes, **what makes a famous Vietnamese building Vietnamese, and what it has lived through**. The first building is **Chùa Một Cột** (One Pillar Pagoda). A second, **Khuê Văn Các** in Văn Miếu – Quốc Tử Giám, is added only if time allows.

The idea is the builder's own: to show Vietnamese culture and architecture to the world. It goes in as a buildathon entry, and the aim is 1st place.

**Judging weights (Indie, kickoff slides):** User value 40%, Technical execution 30%, Presentation and demo 25%, Documentation 5%. Verified Nexus use is required.

## 2. Users and their five minutes (default; the user may change it)

- **Primary user:** foreigners and Vietnamese students who want to understand Vietnamese architecture. Examples are a tourist planning a Hà Nội visit and a student studying Lý-dynasty history.
- **What they should leave with:**
  1. the story: founded in 1049, damaged and rebuilt over the centuries, destroyed in 1954, rebuilt in 1955;
  2. why it looks the way it does: one stone pillar standing in a lotus pond, with the shrine on top like a lotus flower;
  3. how it is built: wooden joinery without nails, and the curled roof corners (đầu đao);
  4. answers to their own questions, from a guide that cites its sources.

## 3. Goals, non-goals, anti-goals

**Goals**
- A faithful, beautiful, procedurally built 3D model of Chùa Một Cột: the pond, the pillar, the struts, the pavilion, the roof with its đầu đao, and the ridge decoration. Dimensions come from cited sources.
- **Three signature interactions:**
  1. **The building's timeline.** A slider across eras changes the scene. Each era shows a caption and its source. Where the shape of a past era is not documented, the caption says so in words.
  2. **The exploded joinery.** One action pulls the pavilion apart into its named parts: stone pillar, wooden struts, floor frame, columns, beams, roof frame and tiles. Each part is labelled, and the parts fit back together.
  3. **The AI guide.** You ask a question in Vietnamese or English. The answer comes from Nexus `auto` at runtime and uses only a curated, cited fact file. If the facts don't cover the question, the guide says it doesn't know.
- Bilingual interface (Vietnamese and English).
- Runs smoothly on an ordinary laptop: 60 fps target, at least 30 fps. Loads in under 5 s on broadband.
- A public repository with setup steps, dependencies and model settings, so judges can reproduce it. Documentation is worth 5%.

**Non-goals:** photorealism, VR/AR, user accounts, more than two buildings, a content management system, mobile-first polish (mobile only has to render acceptably).

**Anti-goals** (the entry fails if any of these happens, even when everything runs):
- It looks like a copy or fork of another project. In particular, no evidence-colour mode, no step-by-step construction scrubbing, and no "nothing renders without a citation" slogan.
- It states historical claims that are wrong or unsourced as fact.
- The AI guide makes up facts.
- It stutters during the recorded demo.

## 4. Constraints

- **Deadline:** our target is Sun Dec 20, 22:00 VN; the official deadline is Mon Dec 21, 14:59 VN. The form opens Dec 18. Today is Dec 15, early afternoon.
- **Nexus:** the coding work runs in a Claude Code session started at the project root, which routes through Nexus `auto` via the gitignored `.claude/settings.local.json`. Never use `nexus claude` or the Desktop toggle. For the guide's runtime calls, the Pro plan accepts only `model: "auto"`.
- **Secrets:**
  - The Nexus key never goes into the repo or the browser bundle.
  - The guide calls the model from a server-side route only, and the key comes from an environment variable on the host.
- **Code:** written fresh. No code, structure or algorithms are copied from other projects. Only the libraries listed in the dependency file are used. Third-party assets need a permissive licence and are credited.
- **Demo video:** recorded by the builder. AI-generated video and voices are banned.
- **Evidence:** Nexus Analytics and Savings screenshots every evening (a scheduled task already does this).

## 5. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | **Procedural geometry in code** (React Three Fiber, parameters in JSON with sources) | Full control and a small download. Every part is a named object, which makes the exploded view and labels easy. Making the roof curve beautiful takes effort. |
| B | Model in Blender and load a GLB file | Detail could look better, but there is no Blender skill in the loop, and it is hard to explode or label. It is also a slower loop for an AI coding agent. |
| C | Photogrammetry or AI image-to-3D | Fast and impressive at first sight, but it can't be exploded into structure, its accuracy is unknown, and the licences of the source photos are unclear. |

**Chosen: A.** The user wants to "follow the common way of building it, without over-inventing". A is also the only approach that makes the joinery view and the cited parts straightforward.

## 6. The how (decided)

- **Stack:** Next.js (App Router) with TypeScript, React Three Fiber, `@react-three/drei`, Zustand for view state, and Tailwind for UI. Deployed on Vercel, where the guide runs as one server route.
- **Data:**
  - `data/<building>.json` holds the measured parameters. Each parameter has a value, a unit and a source id.
  - `data/sources.json` holds the bibliography.
  - `data/timeline.json` holds the eras, each with its scene state, captions in VN/EN and sources.
  - `data/facts.<building>.md` holds the curated facts the guide is allowed to use.
- **Geometry:** one module per component (pond, pillar, struts, floor frame, pavilion body, roof with đầu đao, ridge ornament, tiles), built from primitives, extrusions, lathes and curves. Each part is a named group, so the exploded view can move it outwards along its own offset.
- **Look:** a warm dusk or golden-hour preset and a day preset. The pond is a water surface with lotus pads. Materials are stone, aged lim wood and terracotta tiles, using procedural or CC0 textures. Subtle post-processing at most.
- **The guide:**
  - A server route sends the user's question and the curated facts to Nexus `auto` (OpenAI-compatible endpoint, as in the Day-1 probe) and streams the answer back.
  - The prompt rules are: answer only from the facts, cite the fact ids, and say "I don't know" otherwise.
  - Each IP is rate-limited.
  - With no key, a fallback shows a small set of canned Q&A.
- **Tests:**
  - unit tests for parameter loading and validation, where every parameter must have a source id;
  - a Playwright smoke test that renders the scene, moves the timeline, explodes and reassembles;
  - screenshots at three widths;
  - an axe check on the UI.

## 7. Left to the builder

- The exact roof curve maths, the post-processing choice, and the UI layout and typography. Follow the premium-product-ui standard.
- How each era looks, within what the sources support.
- Whether Khuê Văn Các is built: only after Chùa Một Cột is done end to end.

## 8. Order of work (calendar days are an order, not a timetable)

1. Data and sources for Chùa Một Cột. Research is running on Dec 15; the output goes to `research-heritage/`.
2. Scaffold, scene, pond and pillar, pavilion, roof with đầu đao. Make it beautiful first.
3. The exploded joinery view.
4. The timeline.
5. The AI guide (server route and fact file), and bilingual UI.
6. Polish, performance, tests, README.
7. Khuê Văn Các (stretch).
8. Demo video (recorded by the user), evidence, submission text.

## 9. Repository and project layout

- Public repository `github.com/duongnq2798/timber` (MIT), created on 2026-12-15.
- Agents work on it inside the isolated WSL distro `timber` (Gas Town rig `timber` at `~/gt/timber`). A Windows clone at `E:\1Hackathon2026\ultra-fast-buildathon\timber\` (ignored by the parent folder) is used only to push docs.
- Lessons, mistakes and playbooks go to the private repository `github.com/duongnq2798/timber-kb`.
- The Saboteur repository stays as it is. It is paused and not submitted.

## 10. Name and wordmark

- Name: **Timber · Mộc Bản**, the English word followed by the Vietnamese name in Quốc ngữ. This is the user's choice.
- Wordmark: "Timber" in a serif display face, then "Mộc Bản" in the same line at the same height.
- No Chinese characters (chữ Hán) in the wordmark. They would make it look Chinese and mirror the reference project's styling too closely.

## 10b. Theme: "Đồng lúa" (user's choice, Dec 15)

The look is taken from a photo the user chose: green rice fields, a red-earth path, nón lá, soft hazy daylight. This palette is used for the UI and the scene's surroundings. The building keeps its own true materials (stone, lim wood, red lacquer, terracotta tiles). The real site is in central Hà Nội, so the scene does **not** place rice fields around the pagoda as if they were fact. The palette sets the colour of the light, the lawn, the sky haze and the UI.

| Token | Name | Hex | Use |
|---|---|---|---|
| `haze` | Sương sớm | #F3F1E4 | page background, sky haze, fog |
| `straw` | Nón lá | #EADBB8 | cards, panels, caption card |
| `riceRipe` | Lúa chín | #CFC75A | highlights, active timeline track |
| `riceYoung` | Lúa non | #86B43C | primary colour, lawn around the pond |
| `bank` | Bờ cỏ | #3E6E2B | borders, green text, secondary wordmark |
| `earth` | Đất đỏ | #C4865C | buttons, timeline stops |
| `earthDeep` | Đất thẫm | #9A5F40 | hover and pressed, white text on it |
| `plum` | Áo tím | #6A2D5C | selection, focus ring, selected part |
| `ink` | Mực | #26281C | body text |

- **Default lighting:** soft, hazy daylight ("ngày sương"), not dusk. The sun is warm (#FFF3D6) and not harsh, and the fog takes the `haze` colour. Dusk stays as an option.
- **Style:** airy, natural and calm, with generous space. Flat surfaces with thin borders in `bank` at low opacity. Corners are 10–12 px. Avoid glossy effects.
- **Contrast:** `ink` on `haze`, `straw` or `riceYoung`; white on `earthDeep`; `haze` on `plum`. All reach WCAG AA.

## 10c. Visual direction: "Nắng sớm" (Dec 15)

**Why.** The user saw the first full render and said it is not yet "wow" and that its colour and colour harmony fall short of Tekton. They want the look to be clearly better than Tekton. They left the direction to Claude.

**Approaches considered.**
- **A. Cinematic "Nắng sớm" (chosen).** Low golden morning sun through haze, real-looking lim wood, stone and tiles, a pond that reflects the pagoda, lotus and trees, and a film-like colour grade. It keeps the Đồng lúa theme and wins on visual quality. The cost is performance work.
- **B. Lacquer painting (sơn mài).** Black, red lacquer and gold leaf. Very distinctive, but it drops the theme the user chose.
- **C. Silk ink painting.** Soft and calm, but less striking.

Claude chose A because it keeps the user's theme, matches the photo the user picked, and gives the biggest jump in perceived quality.

**Diagnosis of the first render.** Materials were single flat colours. There was no image-based lighting or soft occlusion, and no colour grade. The water was a flat dark plane. UI panels covered nearly half the scene.

**Rules.**
- **Colour script.** The red lacquer (warm) sits against jade water and green trees (cool). Highlights are warm gold (#FFD9A0); shadows are cool blue-green, never black. Saturation is highest on the pagoda and drops with distance through warm haze.
- **Light.** Golden morning sun at about 25° elevation from the stair side (back-left of the camera), so the đầu đao cut a rim light. Image-based fill comes from procedural light formers, not an HDRI file. The static scene uses accumulated soft shadows.
- **Materials.** All procedural, generated in code with no texture files:
  - lim wood with grain and a normal map;
  - lacquer with clearcoat;
  - stone with variation and moss at the waterline;
  - ngói mũi hài tile courses;
  - brick with a mortar pattern.
- **Water.** A reflective pond showing the pagoda and sky, tinted jade, with lotus leaves of varied size and a few pink lotus flowers.
- **Landscape.** Low-poly tree clusters (đa, bàng) around the site fading into the haze. No rice fields, because the real site is in Hà Nội.
- **Post-processing.** Ambient occlusion, a subtle bloom on the sun and highlights, AgX tone mapping, a gentle warm-shadow/cool-light grade, a vignette and SMAA.
- **Composition.**
  - The pagoda is the hero, on the thirds.
  - The camera slowly orbits when idle, except under reduced motion.
  - The camera re-frames for the exploded view and for portrait screens.
  - UI sits in a compact dock that never overlaps itself and covers at most about 25% of a 1280×800 view.
- **Performance.** Quality tiers via a performance monitor. On the low tier, AO and reflections are off and the DPR is capped. Targets are 60 fps on a mid laptop and 30 fps on a mid phone.
- **Check.** Fixed-camera screenshots, at desktop and mobile size, are reviewed by eye after each merge.

## 11. Build toolchain (final)

The coding agent routes every model call through Fireworks Nexus `auto`, and the implementer never grades its own work.

| Layer | Tool | Notes |
|---|---|---|
| Planning | superpowers brainstorming → writing-plans | This document, then a task plan with tests per task. |
| Research | Claude Code subagents (web research) | Output goes to `research-heritage/` with cited tables. |
| Management | **Paperclip AI** (paperclipai, MIT) | Holds the goal "Timber · Mộc Bản", the budget cap and the backlog. A PM agent writes the PRD and epics; the user approves them. |
| Orchestration | **Gas Town** (`gt` + beads `bd` + Dolt + tmux) | The Mayor turns the approved plan into beads and convoys and slings them to 2–3 polecats (git worktrees). The Refinery merges and the Witness watches. Each task gets an implementer, then an independent reviewer. |
| Hand-off | Manual, no custom adapter | Paperclip and Gas Town are not wired together: the approved backlog is turned into beads by the Mayor. Only Gas Town assigns engineering work, so the two never pull from the same queue. |
| Coding agent | Claude Code CLI inside the WSL distro | Launched by Gas Town and Paperclip. |
| Isolation | A dedicated WSL2 Ubuntu 24.04 distro used only for this hackathon | `/etc/wsl.conf` turns off automount of Windows drives and Windows interop, so agents running with skipped permissions cannot reach any other project. The repo is cloned from GitHub into the distro. Nexus is configured in the distro's own `~/.claude/settings.json`, which is global only inside this distro, so every spawned agent and worktree inherits it. |
| Model routing | Fireworks Nexus Auto | On the Pro plan only `auto` is accepted. |
| Product stack | Next.js + TypeScript, React Three Fiber, drei, Zustand, Tailwind | Geometry is procedural; the data lives in JSON. |
| Verification | Vitest for unit tests; Playwright for smoke tests and screenshots; axe | GitHub Actions on every push. A visual check at three widths. |
| Delivery | GitHub (public), Vercel | The user creates the Vercel project and sets `NEXUS_API_KEY` server-side. |
| Runtime AI | A Next.js route handler that calls Nexus `auto` | It answers only from the cited fact file, with a daily cap and a canned fallback. |
| Evidence | The scheduled task `nexus-evidence-nightly` | Saves Analytics and Savings screenshots to `evidence/private/`. |

**Decided by the user (Dec 15):** use Gas Town and Paperclip AI, installing whatever is missing.

**Setup rules:**
- Time-box the setup to half a day. If a Nexus-routed polecat has not finished one real task by then, fall back to Claude Code subagents for that day and keep the WSL setup for later.
- Run Paperclip in WSL, not on Windows: on Windows it gives every local request board access.
- Keep Paperclip bound to loopback only (no `--bind lan`).
- Run at most 5 polecats at once (raised from 3 on Dec 15 after waves of 4 ran without quota pauses).

**Not used, and why:**
- **Codex AutoRunner:** doesn't drive Claude Code. It is only useful if Codex were the main agent.
- **Agent Swarm:** most likely the desplega-ai/agent-swarm project. It needs Docker with 8 GB of RAM, and its containers would bypass the Nexus config.
- **Codex CLI and OpenCode:** both are official Nexus harnesses. Keep them as an optional second reviewer only. Codex on Windows 10 is "best effort", and Nexus writes its config globally; it can be scoped only with a project `CODEX_HOME`.
