# Timber — Project Instructions

Product scope and UI rules live in `AGENTS.md`. The guardrails below are permanent
rules from the v1.4 → v4.0.2 post-mortem.

## v4.1 Production Guardrails

1. **Zero-Freehand Cartography** — never hand-code map shapes or guess pin coordinates; project real GIS geometry and WGS-84 `(lat, lon)` data programmatically.
2. **Spatial Topology before CAD** — Stage 0 research must capture `entryAxis`, `columnLayout`, `clearanceNotes` and `gableClosure`, not scalar column counts; G8 enforces it on new runs.
3. **Gable Closure** — every roof gable closes (no see-through hollow) and beams sit flush inside the plaster, never piercing it.
4. **Top-Down Shadow Hygiene** — exactly one unclipped physical shadow per scene; no ghost shadows from another monument after switching, and no shadow cut by the frustum edge.
5. **Performance Budget** — no eager or idle heritage preloading on mount; decorative props (`lotus`, `shrine`) stay `InstancedMesh` and `castShadow={false}`.
6. **SEO/OG Contract** — `/` title is `"Mộc Bản"`; every page ships `openGraph.images` pointing at an existing file in `public/` plus a `summary_large_image` Twitter card.
7. **Anti-Clutter UI** — no `MonumentSwitcher` tabs, no `Mộc bản`/`Hoàn thiện` toggle on `/`, no dev badges or marketing/AI explainer cards; switching monuments goes through the atlas.
