<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Product Scope Guardrails (READ FIRST)

Before making any code, UI, or 3D scene changes, read `docs/mvp-spec.md`, `docs/texture-workflow.md`, `docs/ui-reference-c-tinh.png` (UI design system: Option C "Tĩnh"), `docs/visual-reference.jpg` (3D Light Studio lighting & shadow reference only), and `docs/real-chua-mot-cot-reference.jpg` (ground-truth material & texture reference for Chùa Một Cột).

- **Strict MVP Scope:** Only implement or maintain what is in `docs/mvp-spec.md` (Procedural 3D + 3-tier Provenance toggle, `Xem | Dựng chùa | Tách kết cấu` modes, Click-to-Inspect `[Fxx]`, `Việt / English`, hide UI `H`).
- **Do NOT add or restore cut features** (AI Guide/chat, "Đêm rằm" night scene/lanterns/hoa đăng/heavy post-processing, dark night ground/forest, 3D Timeline slider, Guided Tour, floating `<Html>` part pills) unless explicitly requested by the user.
- **Option C UI Rules:** Full-bleed Light Studio (`#EFE6D3`) canvas, no glassmorphism (`backdrop-filter: blur`), no drop shadows, `2px` radius, Quốc ngữ only on the crimson `Mộc Bản` seal (no fake Hán tự).
- **No DOM hacks & Single Source of Truth:** Never use `document.querySelector`, `.click()`, or injected `<style>` tags to coordinate UI panels; all UI state must live in the single Zustand store. Never hard-code architectural dimensions outside `data/chua-mot-cot.json`.
- **Tekton IP Boundary:** Study `Tekton` for UX/provenance concepts only — **never copy code or assets** from `Tekton`.
- **Real GPU Screenshots:** Visual verification via Playwright must verify a real WebGL GPU renderer (never accept SwiftShader fallback renders).

