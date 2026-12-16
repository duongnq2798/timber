# Timber · Mộc Bản — Chùa Một Cột Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this project each task is one Gas Town bead (see "Execution with Gas Town" at the end).

**Goal:** A bilingual web app that shows a procedurally built 3D Chùa Một Cột with a timeline of its history, an exploded view of its joinery, and an AI guide that answers only from cited facts via Fireworks Nexus `auto`.

**Architecture:** Next.js App Router renders one page. The 3D scene (React Three Fiber) is assembled from one module per building part. Each module has a pure `xxxSpec(building)` function that turns cited parameters in `data/chua-mot-cot.json` into numbers, and a component that draws them. View state (language, era, explode, selected part, lighting) lives in one Zustand store. The guide is a server route that sends the question plus a curated fact file to Nexus and streams the answer back; with no key or on error it serves canned answers.

**Tech Stack:** Node 24, Next.js (latest stable, App Router, TypeScript strict), React 19, `three`, `@react-three/fiber`, `@react-three/drei`, `zustand`, `zod`, Tailwind CSS, `openai` (SDK, pointed at Fireworks), Vitest, Playwright, `@axe-core/playwright`.

**Spec:** `docs/spec.md` (copy of the approved design). Data with sources: `docs/research/heritage-sources.md`. Read both before any task.

## Global Constraints

- Code is written fresh. Do not copy code, structure or algorithms from other projects. Do not add an evidence-colour mode, a step-by-step construction scrubber, or a "nothing renders without a citation" slogan.
- Name and wordmark: "Timber" in a serif display face, then "Mộc Bản" on the same line at the same height. No Chinese characters anywhere in the UI.
- Every user-visible string exists in Vietnamese and English, through `src/lib/i18n/strings.ts`. Vietnamese is the default language.
- Every historical or dimensional claim shown to the user carries source ids that exist in `data/sources.json`. A parameter whose `status` is `"estimated"` is shown with the badge "ước tính" / "estimate".
- Nexus runtime: base URL `https://api.fireworks.ai/inference/v1`, model `"auto"` (the Pro plan rejects any other model), key from env `NEXUS_API_KEY`, read only on the server. The key never appears in client code, the repo, logs or responses.
- Performance: 60 fps target and never below 30 fps on an ordinary laptop; first load under 5 s on broadband. Keep total triangle count under 300k and use no texture larger than 1024 px.
- Respect `prefers-reduced-motion`: animations jump to their end state.
- Theme "Đồng lúa" (spec §10b): UI and scene surroundings use only these tokens — haze #F3F1E4, straw #EADBB8, riceRipe #CFC75A, riceYoung #86B43C, bank #3E6E2B, earth #C4865C, earthDeep #9A5F40, plum #6A2D5C, ink #26281C. Building materials keep their own colours. Default lighting is hazy daylight (`day`); `dusk` is optional. No rice fields around the pagoda.
- Third-party assets only with a permissive licence (CC0 or CC-BY), credited in `README.md`.
- Commit messages end with `Co-Authored-By: Claude Code via Fireworks Nexus Auto <noreply@anthropic.com>`.

## Review Focus

1. **The guide when Nexus is unavailable** (no key, timeout, HTTP 402/429/5xx): the user should get a canned bilingual answer or an "offline" message, never a crash or an empty box. Pinned in Task 10 (`route.test.ts`).
2. **Bad guide input** (empty, whitespace, longer than 500 characters, not a string, unknown `lang`): the user should get HTTP 400 with a bilingual message. Pinned in Task 10.
3. **Key leakage:** the production client bundle must not contain the key value or the string `NEXUS_API_KEY`. Pinned in Task 12 (`bundle-secrets.test.ts`).
4. **No WebGL** (old machine, disabled GPU): the page should still show the wordmark, the timeline captions with sources, and the guide, plus a bilingual notice instead of the scene. Pinned in Task 7 (`webgl-fallback.test.tsx`).
5. **Rapid interaction** (toggling explode during its animation, dragging the timeline fast, switching language mid-view): the state should stay consistent and the final view should match the last input. Pinned in Task 12 (`smoke.spec.ts`).

## File Structure

```
data/
  sources.json                    bibliography (Task 2)
  chua-mot-cot.json               cited parameters (Task 2)
  timeline.chua-mot-cot.json      eras (Task 3)
  facts.chua-mot-cot.md           guide facts (Task 10)
  qa-fallback.chua-mot-cot.json   canned answers (Task 10)
src/
  app/layout.tsx, app/page.tsx    page shell (Tasks 1, 7)
  app/api/guide/route.ts          guide endpoint (Task 10)
  lib/data/schema.ts              zod schemas and types (Task 2)
  lib/data/load.ts                typed loaders (Task 2)
  lib/i18n/strings.ts             every UI string, vi + en (Task 2)
  lib/store.ts                    Zustand view store (Task 3)
  lib/timeline.ts                 era helpers (Task 3)
  geometry/parts.ts               part ids, labels, explode offsets (Task 2)
  geometry/materials.ts           shared materials (Task 2)
  geometry/pond.tsx pillar.tsx steps.tsx struts.tsx floor.tsx   (Task 4)
  geometry/pavilion.tsx           columns, beams, walls (Task 5)
  geometry/roofCurve.ts roof.tsx ridge.tsx   (Task 6)
  scene/Scene.tsx ChuaMotCot.tsx  canvas, lights, assembly (Task 7)
  ui/Wordmark.tsx LangToggle.tsx WebGLNotice.tsx   (Task 7)
  ui/ExplodeToggle.tsx InfoPanel.tsx   (Task 8)
  ui/Timeline.tsx                 (Task 9)
  ui/GuidePanel.tsx               (Task 11)
  server/guide/facts.ts prompt.ts rateLimit.ts nexus.ts fallback.ts   (Task 10)
tests/unit/…                      Vitest, one file per module
tests/e2e/smoke.spec.ts           Playwright (Task 12)
docs/spec.md docs/research/heritage-sources.md   (Task 1)
```

---

### Task 1: Scaffold, CI and docs

**Files:**
- Create: the Next.js app at the repo root, `vitest.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`, `.nvmrc` (`24`), `.env.example` (`NEXUS_API_KEY=`, `GUIDE_DAILY_CAP=500`)
- Create: `docs/spec.md`, `docs/research/heritage-sources.md` (copies are already in the repo under `docs/`; leave them)
- Test: `tests/unit/smoke.test.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `test:e2e` (`playwright test`). Path alias `@/*` → `src/*`. Vitest uses `jsdom` for `*.test.tsx` and `node` for `*.test.ts`.

- [ ] **Step 1:** Run `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm` in the repo (keep the existing README, LICENSE and `docs/`). Install `three @react-three/fiber @react-three/drei zustand zod openai` and dev deps `vitest @vitejs/plugin-react jsdom @testing-library/react @playwright/test @axe-core/playwright @types/three`.
- [ ] **Step 2: Write the failing test** `tests/unit/smoke.test.ts`: `expect(require('../../package.json').engines.node).toBe('>=24')`.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL (no `engines`).
- [ ] **Step 4:** Add `"engines": { "node": ">=24" }`, the scripts above, and a placeholder `src/app/page.tsx` that renders `<main><h1>Timber · Mộc Bản</h1></main>`.
- [ ] **Step 5:** Run `npm test && npm run typecheck && npm run build`. Expected: all pass.
- [ ] **Step 6:** Add `.github/workflows/ci.yml`: on push and pull_request, Node 24, `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npx playwright install --with-deps chromium && npm run test:e2e`.
- [ ] **Step 7: Commit** `chore: scaffold Next.js app, tests and CI`.

### Task 2: Data contracts, sources and cited parameters

**Files:**
- Create: `src/lib/data/schema.ts`, `src/lib/data/load.ts`, `data/sources.json`, `data/chua-mot-cot.json`, `src/geometry/parts.ts`, `src/geometry/materials.ts`, `src/lib/i18n/strings.ts`
- Test: `tests/unit/data.test.ts`, `tests/unit/parts.test.ts`, `tests/unit/strings.test.ts`

**Interfaces (Produces — every later task uses these names):**

```ts
// schema.ts
export type Lang = 'vi' | 'en';
export type Bilingual = { vi: string; en: string };
export type Source = { id: string; title: string; publisher: string; date?: string; url: string };
export type ParamKey =
  | 'pillar.diameter' | 'pillar.height' | 'pillar.blocks'
  | 'pavilion.side' | 'pavilion.floorToEave' | 'pavilion.columns'
  | 'struts.count' | 'struts.rootDrop'
  | 'floor.zoneHeight' | 'floor.side'
  | 'roof.slopes' | 'roof.cornerCount' | 'roof.eaveSide' | 'roof.height' | 'roof.cornerLift' | 'roof.ridgeLength'
  | 'ridge.ornamentHeight'
  | 'steps.count' | 'steps.width'
  | 'pond.side' | 'pond.bankHeight';
export type Param = { value: number; unit: 'm' | 'count'; sourceIds: string[]; status: 'sourced' | 'estimated'; note?: Bilingual };
export type Building = { id: 'chua-mot-cot'; name: Bilingual; params: Record<ParamKey, Param> };
// zod schemas: SourceSchema, ParamSchema, BuildingSchema (estimated ⇒ note required)

// load.ts
export function getSources(): Source[];
export function getSource(id: string): Source;            // throws on unknown id
export function getBuilding(): Building;                   // parsed with BuildingSchema
export function p(b: Building, key: ParamKey): number;     // the value

// parts.ts
export type PartId = 'pond' | 'steps' | 'pillar' | 'struts' | 'floorFrame' | 'columns' | 'beams' | 'walls' | 'roofFrame' | 'roofTiles' | 'dauDao' | 'ridgeOrnament';
export type PartInfo = { id: PartId; label: Bilingual; description: Bilingual; paramKeys: ParamKey[]; explodeOffset: [number, number, number] };
export const PARTS: Record<PartId, PartInfo>;
export const EXPLODE_ORDER: PartId[]; // bottom to top: struts, floorFrame, columns, walls, beams, roofFrame, roofTiles, ridgeOrnament

// materials.ts
export type MaterialId = 'stone' | 'limWood' | 'redLacquer' | 'terracotta' | 'glazedGreenBrick' | 'brick' | 'water';
export function material(id: MaterialId): THREE.MeshStandardMaterial; // cached singletons

// strings.ts
export type StringKey = 'app.tagline' | 'lang.switch' | 'webgl.unavailable' | 'lighting.dusk' | 'lighting.day'
  | 'explode.open' | 'explode.close' | 'info.estimated' | 'info.sources' | 'info.close'
  | 'timeline.label' | 'timeline.formUndocumented'
  | 'guide.title' | 'guide.placeholder' | 'guide.ask' | 'guide.offline' | 'guide.notCovered' | 'guide.suggested' | 'guide.badInput';
export const STRINGS: Record<StringKey, Bilingual>;
export function t(key: StringKey, lang: Lang): string;
```

**Parameter values (exact; sources from `docs/research/heritage-sources.md` §A2):**

| key | value | unit | status | sourceIds |
|---|---|---|---|---|
| pillar.diameter | 1.2 | m | sourced | nhandan-2010, tienphong-2012, hanoi-capital-2010, bpl-pillar |
| pillar.height | 4.0 | m | sourced | nhandan-2010, tienphong-2012, hanoi-capital-2010 |
| pillar.blocks | 2 | count | sourced | nhandan-2010, bpl-pillar |
| pavilion.side | 3.0 | m | sourced | nhandan-2010, tienphong-2012, hanoi-capital-2010, vi-wiki-mot-cot |
| pavilion.floorToEave | 2.2 | m | sourced | bpl-2021 |
| pavilion.columns | 8 | count | sourced | nhandan-2010 |
| struts.count | 8 | count | sourced | nhandan-2010 |
| roof.slopes | 4 | count | sourced | nhandan-2010, bpl-2021 |
| roof.cornerCount | 4 | count | sourced | nhandan-2010, bpl-2021 |
| steps.count | 13 | count | sourced | nhandan-2010, bpl-2021 |
| steps.width | 1.4 | m | sourced | nhandan-2010, bpl-2021 |
| pond.side | 16 | m | sourced | bpl-pillar |
| roof.eaveSide | 4.2 | m | estimated | bpl-2021 — note: BPL2021's 4.2 m figure is read here as the eave width; the 3 m figure is the column grid |
| floor.zoneHeight | 0.7 | m | estimated | salles-1896-photo |
| floor.side | 3.6 | m | estimated | salles-1896-photo |
| struts.rootDrop | 0.9 | m | estimated | salles-1896-photo, hocquard-1884 |
| roof.height | 1.6 | m | estimated | salles-1896-photo |
| roof.cornerLift | 0.5 | m | estimated | salles-1896-photo |
| roof.ridgeLength | 1.2 | m | estimated | salles-1896-photo |
| ridge.ornamentHeight | 0.6 | m | estimated | salles-1896-photo, bpl-2021 |
| pond.bankHeight | 1.0 | m | estimated | salles-1896-photo |

Unless stated, estimated notes read — vi: "Ước tính từ ảnh năm 1896 và tỉ lệ công trình; chưa có bản vẽ đo đạc công khai." en: "Estimated from the 1896 photograph and the building's proportions; no public measured drawing exists."

`PARTS[...].paramKeys`: pond → pond.*; steps → steps.*; pillar → pillar.*; struts → struts.*; floorFrame → floor.*; columns, walls → pavilion.side, pavilion.columns; beams → pavilion.floorToEave; roofFrame, roofTiles → roof.slopes, roof.eaveSide, roof.height; dauDao → roof.cornerCount, roof.cornerLift; ridgeOrnament → ridge.ornamentHeight, roof.ridgeLength.

`data/sources.json` holds at least these ids, with the URLs from the research file: `nhandan-2010`, `bpl-2021`, `bpl-pillar`, `tienphong-2012`, `hanoi-capital-2010`, `httl-2013`, `dbnd-dvsktt`, `vi-wiki-mot-cot`, `en-wiki-mot-cot`, `salles-1896-photo`, `hocquard-1884` (cited via bpl-pillar's URL, publisher "Báo Pháp Luật, quoting Hocquard 1884").

- [ ] **Step 1: Write the failing tests.**
  - `data.test.ts`:
    - `getBuilding()` parses.
    - Every `ParamKey` is present.
    - The values in the table above are exact: `p(b,'pillar.diameter')===1.2`, `'pillar.height'` 4, `'pavilion.side'` 3, `'steps.count'` 13, `'steps.width'` 1.4, `'pond.side'` 16, `'pavilion.columns'` 8, `'struts.count'` 8.
    - Every param has at least one sourceId, and `getSource()` resolves every id.
    - Every `estimated` param has a non-empty `note.vi` and `note.en`.
    - A building object whose estimated param lacks a note fails `BuildingSchema`.
  - `parts.test.ts`:
    - `PARTS` has all 12 ids, and every `paramKeys` entry is a real `ParamKey`.
    - Explode y-offsets strictly increase along `EXPLODE_ORDER`.
    - `pond` and `steps` have offset `[0,0,0]`.
  - `strings.test.ts`: every `StringKey` has non-empty `vi` and `en`, and no string contains a CJK ideograph (`/[一-鿿]/`).
- [ ] **Step 2:** Run `npm test`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement the schema, loaders (import the JSON statically, so they work on server and client), data files, parts, materials and strings.
  - Materials: stone `#8d8a82` roughness 0.9; limWood `#5a3a22`; redLacquer `#8e2a1e`; terracotta `#9c4a2f`; glazedGreenBrick `#4f7a5a`; brick `#8a4b36`; water `#2e4a4f`, roughness 0.15, metalness 0.1.
  - Part labels: Vietnamese term first, English second. Example: "Cột đá" / "Stone pillar", "Cánh gỗ đỡ" / "Wooden struts", "Đầu đao" / "Upturned roof corners".
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: cited parameters, sources, parts, materials and strings`.

### Task 3: Timeline data and view store

**Files:**
- Create: `data/timeline.chua-mot-cot.json`, `src/lib/timeline.ts`, `src/lib/store.ts`
- Test: `tests/unit/timeline.test.ts`, `tests/unit/store.test.ts`

**Interfaces:**
- Consumes: `Bilingual`, `Lang`, `getSource` (Task 2), `PartId` (Task 2).
- Produces:
```ts
export type Lighting = 'dawn' | 'day' | 'dusk' | 'night';
export type Era = { id: string; year: number; label: Bilingual; caption: Bilingual; sourceIds: string[];
  scene: { structure: 'intact' | 'destroyed'; lighting: Lighting }; formDocumented: boolean; formNote?: Bilingual };
export function getEras(): Era[];               // sorted by year
export function getEra(id: string): Era;        // throws on unknown id
export const DEFAULT_ERA_ID = 'today';
// store.ts
export type ViewState = { lang: Lang; eraId: string; exploded: boolean; selectedPart: PartId | null; lighting: 'day' | 'dusk' };
export const useView: UseBoundStore<StoreApi<ViewState & {
  setLang(l: Lang): void; setEra(id: string): void; toggleExploded(): void; selectPart(id: PartId | null): void; setLighting(l: 'dusk' | 'day'): void }>>;
```

**Eras (ids and years exact; captions in both languages, from §A1 of the research):**

| id | year | structure | formDocumented | key facts and sources |
|---|---|---|---|---|
| founding | 1049 | intact | false | Founded under Lý Thái Tông; the lotus dream (dbnd-dvsktt, vi-wiki-mot-cot) |
| ly-renovation | 1105 | intact | false | Lý Nhân Tông rebuilt it; pond dredged and named Linh Chiểu (dbnd-dvsktt, en-wiki-mot-cot) |
| tran-rebuild | 1249 | intact | false | Rebuilt on the old foundation (vi-wiki-mot-cot, hanoi-capital-2010, httl-2013) |
| le-stele | 1665 | intact | false | The Nhất Trụ stele describes a pavilion on a stone pillar (bpl-pillar, nhandan-2010) |
| nguyen-repairs | 1847 | intact | false | Repaired by provincial officials (httl-2013, en-wiki-mot-cot) |
| hocquard | 1884 | intact | true | Hocquard: beams fixed to the pillar "like umbrella ribs" (bpl-pillar, bpl-2021) |
| destroyed | 1954 | destroyed | true | Night of 11 Sept 1954: mined; everything above the floor destroyed, pillar survived (httl-2013, bpl-2021) |
| rebuilt | 1955 | intact | true | Rebuilt by architect Nguyễn Bá Lăng on the Nguyễn-era design (en-wiki-mot-cot, bpl-pillar) |
| monument | 1962 | intact | true | Listed as a national monument on 28 April 1962 (tienphong-2012, vi-wiki-mot-cot) |
| today | 2026 | intact | true | The building as rebuilt in 1955 (nhandan-2010) |

- Eras with `formDocumented: false` need a `formNote`. Example — vi: "Hình dáng công trình thời này chưa được ghi chép; mô hình hiển thị bản dựng lại năm 1955." en: "This era's exact form is not documented; the model shows the 1955 rebuild."
- `destroyed` uses lighting `night`; `today` uses `day`.
- Do not say who set the 1954 charges: it is disputed.

- [ ] **Step 1: Write the failing tests.**
  - `timeline.test.ts`:
    - The years equal `[1049,1105,1249,1665,1847,1884,1954,1955,1962,2026]` in order.
    - Every sourceId resolves via `getSource`.
    - `getEra('destroyed').scene.structure === 'destroyed'`.
    - Every era with `formDocumented === false` has `formNote.vi` and `formNote.en`.
    - No caption matches `/French|quân Pháp|thực dân Pháp/`: attribution is disputed.
  - `store.test.ts`:
    - The defaults are `{lang:'vi', eraId:'today', exploded:false, selectedPart:null, lighting:'day'}`.
    - `setEra('nope')` throws and leaves the state unchanged.
    - `toggleExploded` twice returns to false.
    - `setEra('destroyed')` sets `exploded` to false and `selectedPart` to null.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the data, `timeline.ts` and `store.ts` (Zustand `create`, no persistence).
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: timeline eras and view store`.

### Task 4: Geometry — pond, steps, pillar, struts, floor

**Files:**
- Create: `src/geometry/pond.tsx`, `steps.tsx`, `pillar.tsx`, `struts.tsx`, `floor.tsx`
- Test: `tests/unit/geometry-base.test.ts`

**Interfaces:**
- Consumes: `Building`, `p`, `material`, `PartId` (Task 2).
- Produces (y = 0 is the water surface; the building is centred on x = z = 0; the steps come in from −z):
```ts
export type Vec3 = [number, number, number];
export function pondSpec(b: Building): { side: number; bankHeight: number; railingHeight: number };
export function pillarSpec(b: Building): { radius: number; height: number; blocks: { y0: number; y1: number }[] };
export function floorSpec(b: Building): { side: number; topY: number; thickness: number };
export function strutsSpec(b: Building): { roots: Vec3[]; tips: Vec3[] };
export function stepsSpec(b: Building): { count: number; width: number; riser: number; tread: number; startZ: number };
export function Pond(): JSX.Element;  export function Steps(): JSX.Element;
export function Pillar(): JSX.Element; export function Struts(): JSX.Element; export function FloorFrame(): JSX.Element;
```
Each component renders a `<group name="<PartId>">` and reads the building through `getBuilding()`.

- [ ] **Step 1: Write the failing tests** (`toBeCloseTo` to 6 places):
  - `pondSpec`: `side` 16, `bankHeight` 1.0.
  - `pillarSpec`: `radius` 0.6, `height` 4, 2 blocks covering [0,4] without gap.
  - `floorSpec`: `topY` = 4.7 (pillar.height + floor.zoneHeight), `side` 3.6.
  - `strutsSpec`: 8 roots and 8 tips.
    - Every root lies on the pillar surface: distance from the y axis is 0.6, at y = 3.1 (height − rootDrop).
    - Every tip lies under the floor (y = topY − thickness) on the 3 m column grid: 4 at the corners (±1.5, ±1.5) and 4 at the mid-sides.
  - `stepsSpec`:
    - `count` 13, `width` 1.4.
    - `riser` = (4.7 − 1.0)/13.
    - The top step lands at the floor edge, z = −1.8.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the specs and components.
  - Pond: water plane with instanced lotus pads (and a few buds) away from the pillar, glazed green brick railing on all four sides, a gap where the steps meet the bank.
  - Pillar: two stone cylinders with a slight seam.
  - Struts: curved lim-wood members from root to tip (a `TubeGeometry` along a quadratic curve bowing outwards), like a half-open lotus.
  - FloorFrame: a square wooden platform with edge beams.
  - Steps: 13 brick boxes with low side walls.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: pond, steps, pillar, struts and floor geometry`.

### Task 5: Geometry — pavilion body

**Files:**
- Create: `src/geometry/pavilion.tsx`
- Test: `tests/unit/geometry-pavilion.test.ts`

**Interfaces:**
- Consumes: `Building`, `p`, `material` (Task 2), `floorSpec` (Task 4 — import it; if Task 4 has not merged yet, the test may compute `topY` as 4.7 directly).
- Produces:
```ts
export function pavilionSpec(b: Building): {
  columns: { pos: [number, number]; radius: number; kind: 'large' | 'secondary' }[]; // x,z
  baseY: number; eaveY: number;            // floor top and eave line
  beams: { from: Vec3; to: Vec3 }[];       // ring beams at eaveY
};
export function Columns(): JSX.Element; export function Beams(): JSX.Element; export function Walls(): JSX.Element;
```

- [ ] **Step 1: Write the failing tests.**
  - There are 8 columns: 4 `large` at (±1.5, ±1.5) with radius 0.11, and 4 `secondary` at the mid-sides with radius 0.08.
  - `baseY` is 4.7 and `eaveY` is 6.9 (baseY + floorToEave).
  - There are 4 ring beams joining the corner columns at `eaveY`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - Columns are red-lacquered cylinders.
  - Beams are lim wood.
  - Walls are lattice panels (thin boxes) between the columns, open on the −z side as the entrance.
  - Add a low railing around the floor edge.
  - Each is a named group: `columns`, `beams`, `walls`.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: pavilion columns, beams and walls`.

### Task 6: Geometry — roof with đầu đao and ridge ornament

**Files:**
- Create: `src/geometry/roofCurve.ts`, `src/geometry/roof.tsx`, `src/geometry/ridge.tsx`
- Test: `tests/unit/roof.test.ts`

**Interfaces:**
- Consumes: `Building`, `p`, `material` (Task 2). `eaveY` = pillar.height + floor.zoneHeight + pavilion.floorToEave = 6.9.
- Produces:
```ts
export function eaveLift(u: number, cornerLift: number): number;  // u ∈ [-1, 1] along one eave
export function roofSpec(b: Building): { eaveY: number; eaveHalf: number; ridgeY: number; ridgeHalf: number; cornerLift: number };
export function RoofFrame(): JSX.Element; export function RoofTiles(): JSX.Element;
export function DauDao(): JSX.Element;   export function RidgeOrnament(): JSX.Element;
```

- [ ] **Step 1: Write the failing tests.**
  - `eaveLift(0, 0.5) === 0` and `eaveLift(±1, 0.5) === 0.5`.
  - It is symmetric: `eaveLift(u) === eaveLift(-u)`.
  - It increases monotonically in |u| (sample 21 points).
  - `eaveLift(0.5, 0.5) < 0.075`: the eave stays nearly straight and only the corners curl up, as in Vietnamese roofs.
  - `roofSpec`: `eaveY` 6.9, `eaveHalf` 2.1, `ridgeY` 8.5, `ridgeHalf` 0.6, `cornerLift` 0.5.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - `eaveLift(u, c)` is a smooth even power curve, for example `c * |u|^4`.
  - Build the four hip faces as a custom `BufferGeometry`: eave edges follow `eaveLift`, and the faces rise in straight slopes to a short ridge along x.
  - Tiles are a terracotta surface with ridged rows (instanced half-cylinders, or a normal map generated in code).
  - Đầu đao are four upswept corner pieces ending in a stylised dragon-head silhouette, extruded from a 2D `Shape`.
  - RidgeOrnament: a flaming moon disc at the ridge centre with two dragon silhouettes facing it (lưỡng long chầu nguyệt), extruded shapes, height 0.6.
  - Named groups: `roofFrame`, `roofTiles`, `dauDao`, `ridgeOrnament`.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: roof with đầu đao and ridge ornament`.

### Task 7: Scene, assembly and page shell

**Files:**
- Create: `src/lib/theme.ts`, `src/scene/Scene.tsx`, `src/scene/ChuaMotCot.tsx`, `src/ui/Wordmark.tsx`, `src/ui/LangToggle.tsx`, `src/ui/WebGLNotice.tsx`
- Modify: `src/app/globals.css` (CSS variables `--haze`, `--straw`, … from `theme.ts`, mapped into Tailwind's theme)
- Modify: `src/app/layout.tsx`: replace the scaffold's Geist and Arial with `next/font/google` faces that cover the `vietnamese` subset. Use **Be Vietnam Pro** (400/500) for the UI and **Noto Serif** (400/500) for the wordmark and captions. Remove `Arial, Helvetica` from `globals.css`.
- Modify: `src/app/page.tsx`, `src/app/layout.tsx`
- Test: `tests/unit/assembly.test.ts`, `tests/unit/webgl-fallback.test.tsx`, `tests/unit/theme.test.ts`

**Interfaces:**
- Consumes: all part components (Tasks 4–6), `PARTS`, `EXPLODE_ORDER` (Task 2), `useView` (Task 3), `t` (Task 2).
- Produces:
```ts
export function partPosition(id: PartId, explodeT: number): Vec3;   // base [0,0,0] + offset * explodeT
export function visibleParts(structure: 'intact' | 'destroyed'): PartId[];  // destroyed ⇒ pond, steps, pillar, struts only
export function ChuaMotCot(): JSX.Element;  // reads useView, animates explodeT toward exploded ? 1 : 0
export function Scene(): JSX.Element;       // Canvas + camera + lights + <ChuaMotCot/>
export function hasWebGL(): boolean;
// theme.ts
export const PALETTE: { haze: '#F3F1E4'; straw: '#EADBB8'; riceRipe: '#CFC75A'; riceYoung: '#86B43C'; bank: '#3E6E2B'; earth: '#C4865C'; earthDeep: '#9A5F40'; plum: '#6A2D5C'; ink: '#26281C' };
export function contrastRatio(a: string, b: string): number;   // WCAG 2.x
```

- [ ] **Step 1: Write the failing tests.**
  - `assembly.test.ts`:
    - `partPosition('roofTiles', 0)` equals `[0,0,0]`.
    - `partPosition('roofTiles', 1)` equals `PARTS.roofTiles.explodeOffset`.
    - `visibleParts('destroyed')` equals `['pond','steps','pillar','struts']`.
  - `webgl-fallback.test.tsx`: with `hasWebGL` mocked to false, the page renders the wordmark, the `webgl.unavailable` string in Vietnamese, and no `canvas` element.
  - `theme.test.ts`: `PALETTE` has exactly the 9 hex values of the Global Constraints. `contrastRatio(ink, haze)`, `(ink, straw)`, `(ink, riceYoung)`, `('#FFFFFF', earthDeep)` and `(haze, plum)` are all ≥ 4.5.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - **Scene:** perspective camera at about (14, 8, −14) looking at (0, 5, 0), with OrbitControls clamped above the water.
  - **Lighting presets:** `day` (default) is soft hazy daylight: warm sun #FFF3D6 at a medium angle, a sky gradient from `haze` to a pale green-grey, and fog in `haze`. `dusk` is a warm low sun. Presets are driven by `useView().lighting`, or by the era's lighting when the era is not `today`. Add soft shadows. Put a `riceYoung` lawn ring outside the pond railing that fades into the fog. No rice fields.
  - **Animation:** `explodeT` eases over 0.8 s with `useFrame`. With `prefers-reduced-motion`, it jumps.
  - **Click:** clicking a part calls `selectPart(id)`.
  - **Page:** `haze` background, `ink` text. Wordmark top-left: "Timber" in `ink` and "Mộc Bản" in `bank`, a serif face, on the same line at the same height. LangToggle top-right with a thin `bank` outline. The scene fills the viewport. Buttons use `earth` with `earthDeep` on hover, cards use `straw`, and the focus ring and selection use `plum`. Load `Scene` with `next/dynamic` and `ssr: false`. If `hasWebGL()` is false, render `WebGLNotice` instead.
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run build`, then `npm run dev`. Look at the page: the full building renders at dusk with no console errors.
- [ ] **Step 5: Commit** `feat: scene assembly, lighting and page shell`.

### Task 8: Exploded joinery view and part info panel

**Files:**
- Create: `src/ui/ExplodeToggle.tsx`, `src/ui/InfoPanel.tsx`
- Modify: `src/app/page.tsx` (mount both)
- Test: `tests/unit/info-panel.test.tsx`

**Interfaces:**
- Consumes: `useView`, `PARTS`, `getBuilding`, `p`, `getSource`, `t` (Tasks 2–3).
- Produces: `<ExplodeToggle/>` (a button whose label switches between `explode.open` and `explode.close`; disabled when the era's structure is `destroyed`), and `<InfoPanel/>` (shown when `selectedPart` is not null).

- [ ] **Step 1: Write the failing tests** (`info-panel.test.tsx`, with the store set directly):
  - With `selectedPart='pillar'`, `lang='vi'`:
    - The panel shows "Cột đá".
    - It shows the value of `pillar.height` as "4 m" and `pillar.diameter` as "1.2 m".
    - It lists the sources by title, as links to their URLs.
    - It shows no "ước tính" badge, because every param of the pillar is sourced.
  - With `selectedPart='roofTiles'`, it shows at least one "ước tính" badge with its note.
  - With `lang='en'`, it shows "Stone pillar" and "estimate".
  - The close button sets `selectedPart` to null.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - The panel is a side sheet on desktop and a bottom sheet under 768 px.
  - Each param row shows label, value with unit, status badge, and its sources.
  - The selected part gets an outline highlight in the scene (drei `Outlines` or an emissive tint).
  - When exploded, each part shows a floating label (drei `Html`) with its name in the current language.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: exploded joinery view and part info panel`.

### Task 9: Timeline UI and era scenes

**Files:**
- Create: `src/ui/Timeline.tsx`
- Modify: `src/app/page.tsx` (mount it), `src/scene/ChuaMotCot.tsx` (use `visibleParts` for the era), `src/scene/Scene.tsx` (era lighting)
- Test: `tests/unit/timeline-ui.test.tsx`

**Interfaces:**
- Consumes: `getEras`, `getEra`, `useView`, `getSource`, `t`, `visibleParts` (Tasks 2, 3, 7).
- Produces: `<Timeline/>` — a horizontal slider of era stops (keyboard: arrow keys move one era; it has `role="slider"`, `aria-valuetext` = the year and the era label).

- [ ] **Step 1: Write the failing tests** (`timeline-ui.test.tsx`):
  - It renders 10 stops.
  - Pressing ArrowRight from `today` stays at `today`. Pressing ArrowLeft goes to `monument`.
  - Selecting `founding` shows its caption and the `timeline.formUndocumented` note in the current language, plus source links.
  - Selecting `destroyed` shows its caption with the date 11/9/1954 (vi) or 11 Sept 1954 (en).
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - The caption card sits above the slider and shows the year, label, caption, the form note when present, and the sources.
  - When the era changes, the scene's parts fade or scale out over 0.6 s per `visibleParts`, and the lighting crossfades.
  - For `destroyed`, add charred dark material on the top of the struts, and a few scattered beam fragments on the floor area, with no fire or explosion effects.
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: timeline of eras with captions and scene changes`.

### Task 10: AI guide — facts, prompt, rate limit, Nexus route, fallback

**Files:**
- Create: `data/facts.chua-mot-cot.md`, `data/qa-fallback.chua-mot-cot.json`, `src/server/guide/facts.ts`, `prompt.ts`, `rateLimit.ts`, `nexus.ts`, `fallback.ts`, `src/app/api/guide/route.ts`
- Test: `tests/unit/guide-facts.test.ts`, `tests/unit/guide-prompt.test.ts`, `tests/unit/rate-limit.test.ts`, `tests/unit/route.test.ts`

**Interfaces:**
- Consumes: `Lang`, `Bilingual`, `getSource`, `STRINGS` (Task 2).
- Produces:
```ts
export type Fact = { id: string; vi: string; en: string; sourceIds: string[] };     // id like "F01"
export function parseFacts(md: string): Fact[];          // line format: "- [F01] <vi> || <en> (sources: id1, id2)"
export function getFacts(): Fact[];
export function buildMessages(question: string, lang: Lang, facts: Fact[]): { role: 'system' | 'user'; content: string }[];
export function createRateLimiter(o: { perMinute: number; perDay: number; globalPerDay: number }): { check(ip: string, now: number): { ok: boolean; retryAfterSec?: number } };
export function streamNexus(messages: ReturnType<typeof buildMessages>, o: { apiKey: string; signal?: AbortSignal }): AsyncIterable<string>;
export function fallbackAnswer(question: string, lang: Lang): { text: string; factIds: string[] };
// route.ts: POST /api/guide  body {question: string, lang: 'vi'|'en'}
//   200 text/plain stream; header x-guide-source: 'nexus' | 'fallback'
//   400 {error: Bilingual} on bad input; 429 {error, retryAfterSec} on rate limit
```

**Content rules:**
- **Facts file:**
  - 25–40 facts, each with a Vietnamese text, an English text and source ids, all taken from §A of the research file.
  - Include facts that state what is unknown. For example: no public measured drawing; total height not published; who set the 1954 charges is disputed.
  - Include the nuance that Lý-dynasty buildings used bracket sets (§C).
- **System prompt rules (exact intent):**
  - Answer only from the numbered facts.
  - Cite fact ids in square brackets, like `[F03]`.
  - Reply in the user's language.
  - If no fact answers the question, reply with exactly `STRINGS['guide.notCovered'][lang]`.
  - Never guess numbers.
  - Stay under 120 words.
- **Nexus call:** `openai` client with `baseURL: 'https://api.fireworks.ai/inference/v1'`, `model: 'auto'`, `temperature: 0.2`, `max_tokens: 400`, `stream: true`, timeout 20 s.
- **Limits:** 5 per minute and 30 per day per IP; global `GUIDE_DAILY_CAP` (default 500). Use `x-forwarded-for`'s first address, else `'local'`.
- **Fallback:**
  - 8 canned Q&A, each with a Vietnamese and English question, answer, and fact ids. Topics: founding year, the lotus legend, the pillar's size, 1954, 1955, đầu đao, nail-free joinery, Linh Chiểu.
  - Matching is by keyword overlap. With no match, return `guide.offline` plus the list of suggested questions.

- [ ] **Step 1: Write the failing tests.**
  - `guide-facts.test.ts`:
    - `parseFacts` on a two-line sample returns two facts with the right ids, texts and sources.
    - `getFacts()` returns 25 to 40 facts with unique ids.
    - Every source id resolves via `getSource`.
  - `guide-prompt.test.ts`:
    - The system message contains every fact id and both rule phrases ("only from the facts" and the exact not-covered string for the language).
    - The user message contains the question.
    - No message contains `NEXUS_API_KEY`.
  - `rate-limit.test.ts`:
    - The 6th call in a minute fails with `retryAfterSec > 0`.
    - It passes again after 60 s.
    - Per-day and global caps are enforced.
  - `route.test.ts` (mock `streamNexus`):
    - An empty question, whitespace, 501 characters, a number, or `lang:'fr'` → 400 with `error.vi` and `error.en`.
    - With no `NEXUS_API_KEY` → 200, `x-guide-source: fallback`, a non-empty body.
    - With `streamNexus` throwing a 429, 402 or timeout → 200 with the fallback.
    - On success, the streamed chunks are concatenated and the header is `nexus`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Set `export const runtime = 'nodejs'`. Never log the key or the request body.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Live check (only if `NEXUS_API_KEY` is set in the shell):**
  - Run `npm run dev`, then `curl -s -X POST localhost:3000/api/guide -H 'content-type: application/json' -d '{"question":"Chùa Một Cột được xây năm nào?","lang":"vi"}'`.
  - Expected: a Vietnamese answer that mentions 1049 and cites a fact id.
  - Ask "What is the capital of France?". Expected: the not-covered string.
- [ ] **Step 6: Commit** `feat: cited AI guide via Nexus auto with rate limit and fallback`.

### Task 11: Guide panel UI

**Files:**
- Create: `src/ui/GuidePanel.tsx`
- Modify: `src/app/page.tsx` (mount it)
- Test: `tests/unit/guide-panel.test.tsx`

**Interfaces:**
- Consumes: `POST /api/guide` (Task 10), `getFacts`-shaped citations via a small client map. Ship `data/facts.chua-mot-cot.md`'s ids → source ids to the client by importing the parsed facts at build time (facts are public; the key is not). Also uses `useView`, `t`.
- Produces: `<GuidePanel/>`, a collapsible panel with a text input, an ask button, 4 suggested questions in the current language, a streaming answer area, and `[F03]` citations rendered as chips that open the fact's sources.

- [ ] **Step 1: Write the failing tests** (mock `fetch` to stream "Năm 1049 [F01]."):
  - Typing and submitting shows the streamed text.
  - The `[F01]` chip lists F01's source titles.
  - While streaming, the button is disabled and a second submit is ignored.
  - A 400 response shows the bilingual `error` in the current language.
  - A 429 response shows the retry time.
  - Clicking a suggested question sends it.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement with `fetch` and `ReadableStream` reading. Label the input for screen readers. Show the `x-guide-source: fallback` state with a small "offline answers" note.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: guide panel with streaming answers and citation chips`.

### Task 12: End-to-end, accessibility, performance and README

**Files:**
- Create: `tests/e2e/smoke.spec.ts`, `tests/unit/bundle-secrets.test.ts`
- Modify: `README.md`
- Create: `docs/screenshots/` (generated) — note: removed in MVP 0.2; the
  captures now live in `docs/shots/mvp-0.2/`.

**Interfaces:**
- Consumes: the whole app. The selectors are accessible names: the buttons named by `explode.open`, the slider role, and the guide input label.

- [ ] **Step 1: Write the failing tests.**
  - `smoke.spec.ts` (Chromium, `npm run build && npm start` as the webServer, `NEXUS_API_KEY` unset):
    1. The page loads in under 5 s. The canvas is visible. There are no console errors.
    2. Explode on; parts labels appear; click "Cột đá" → the info panel shows 4 m; close.
    3. Toggle explode 5 times in 1 s; after 1.5 s the state matches the last click (labels visible exactly when exploded).
    4. Drag the timeline from 2026 to 1049 quickly; the caption shows 1049 and the undocumented-form note. Select 1954: the explode button is disabled.
    5. Switch to EN mid-view: the caption, panel and buttons switch language and the era stays the same.
    6. Ask the guide "Chùa được xây năm nào?": a fallback answer appears with `x-guide-source: fallback`.
    7. axe: no serious or critical violations.
    8. Screenshots at 1440×900, 1024×768 and 390×844 are saved to `docs/screenshots/`. (Removed in MVP 0.2; current captures are in `docs/shots/mvp-0.2/`.)
  - `bundle-secrets.test.ts`: after `npm run build` with `NEXUS_API_KEY=test-secret-123`, no file under `.next/static` contains `test-secret-123` or `NEXUS_API_KEY`. Skip with a message if `.next` is missing.
- [ ] **Step 2:** Run `npm run build && npm run test:e2e && npm test`. Fix what fails in the owning module (not in the tests).
- [ ] **Step 3: Performance check.**
  - Add a dev-only `?stats` query that shows drei `<Stats/>`.
  - Confirm at least 50 fps at 1440×900 on the machine, and record the number in the README.
  - If it is lower, merge static meshes, reduce tile instances, or lower the shadow map size.
- [ ] **Step 4: README.**
  - What it is, with one screenshot.
  - How to run: Node 24, `npm ci`, `.env.local` with `NEXUS_API_KEY`, `npm run dev`.
  - How the guide uses Nexus `auto`: the base URL, model `auto`, and the fallback.
  - The data and sources policy, including the "ước tính" badge.
  - The test commands.
  - Credits and licences.
  - How it was built: Gas Town and Paperclip, with Claude Code through Fireworks Nexus.
- [ ] **Step 5:** Run the full suite `npm run lint && npm run typecheck && npm test && npm run test:e2e`. Expected: all pass.
- [ ] **Step 6: Commit** `test: e2e smoke, accessibility, bundle secret check; docs: README`.

---

### Visual overhaul "Nắng sớm" (spec §10c): tasks V3a–V3d

Every V3 task follows the colour script and rules of spec §10c. The cited dimensions stay exactly as they are; only the look changes.
- **Allowed new dependencies:** `@react-three/postprocessing` and `postprocessing` (MIT).
- **No external textures, HDRIs or models.**
- **Every task keeps all existing tests passing.**
- **Every task adds a `scripts/shot.mjs` run** (V3a creates the script): a Playwright screenshot of `/` at 1280×800 and 390×844 with a fixed camera, saved to `docs/shots/<task>-{desktop,mobile}.png` and committed.

### Task V3a: Light, sky, post-processing and quality tiers
**Files:**
- Create: `src/scene/Lighting.tsx`, `src/scene/Effects.tsx`, `src/scene/quality.ts`, `scripts/shot.mjs`
- Modify: `src/scene/Scene.tsx`, `src/lib/theme.ts` (SCENE gains `sunMorning` '#FFD9A0', `shadowTint`, `hazeWarm`), `package.json`
- Test: `tests/unit/quality.test.ts`

**Requirements:**
- **Sun:** golden morning sun at an elevation of 25°±3°, placed so the stair side faces the camera and the đầu đao catch rim light.
- **Fill:** drei `Environment` built from `Lightformer`s (warm key, cool sky fill, ground bounce). No file is loaded.
- **Shadows and sky:** `AccumulativeShadows` with `RandomizedLight`, frames 60 and temporal. Replace the gradient with drei `Sky` tuned to hazy morning, with warm fog matching it.
- **Effects** (via `EffectComposer`): N8AO, Bloom (luminanceThreshold 0.9, intensity 0.25 or less), ToneMapping AgX, a grade with warm shadows and cool lights (HueSaturation or BrightnessContrast and a ColorDepth-free LUT-less approach), Vignette (offset 0.3, darkness 0.45) and SMAA.
- **Quality tiers:** `quality.ts` exports `type Tier = 'high' | 'low'` and `pickTier(fps: number, isMobile: boolean): Tier`. Test: below 40 fps gives low; mobile starts low. Wire it to drei `PerformanceMonitor`. The low tier disables AO and reflections and caps DPR at 1.25.
- **Era lighting:** era lighting (`night`, `dusk`) still works through the same presets.

### Task V3b: Procedural materials
**Files:**
- Create: `src/geometry/textures.ts`
- Modify: `src/geometry/materials.ts`, `src/geometry/roof.tsx` (tile courses only)
- Test: `tests/unit/textures.test.ts`

**Requirements:**
- **Texture functions:** `textures.ts` exports pure functions returning `THREE.DataTexture`, seeded and deterministic:
  - `woodGrain(seed)`
  - `stoneNoise(seed)`
  - `brickPattern(seed)`
  - `tileNormal(seed)`
  - `mossMask(seed)`
- **Tests:** same seed gives an identical buffer; size 256 or less; values in range.
- **Materials:**
  - limWood has grain colour and a normal map.
  - redLacquer is `MeshPhysicalMaterial` (clearcoat 0.6, clearcoatRoughness 0.35) with subtle wear.
  - Stone varies and has moss near the waterline (the pillar foot).
  - Brick and plasteredBrick show a mortar pattern.
  - Terracotta roof reads as ngói mũi hài courses following the roof curve.
- **Base colours** are retuned to the colour script: lacquer #9B2B1F, aged lim #6B4428, stone #9A968C, tile #A0522D.
- `material(id)` keeps its signature.

### Task V3c: Water, lotus and landscape
**Files:**
- Create: `src/scene/Landscape.tsx`, `src/geometry/lotus.tsx`
- Modify: `src/geometry/pond.tsx` (water surface only), `src/scene/Scene.tsx` (one mount line for `<Landscape/>`)
- Test: `tests/unit/landscape.test.ts`

**Requirements:**
- **Water:** drei `MeshReflectorMaterial` (blur [300,100], resolution 512 on high and off on low, mixStrength 1.2, a jade tint about #2F5D55, roughness 0.6).
- **Lotus:** `lotusLayout(seed, pondSide)` gives 40–70 leaves of radius 0.25–0.6 m, none overlapping the pillar or stairs, plus 6–10 pink flowers (#E8A0B4 to #F4C6D2). Instanced.
- **Trees:** `treeClusters(seed)` places 10–16 low-poly clusters on a ring of radius 14–30 m outside the lawn ring, never in the camera's hero view cone over the stair. Canopy greens from the palette, darker cool trunks.
- **Tests:** counts and ranges, no overlap with the pillar or stair footprint, determinism.

### Task V3d: Composition, camera rig and UI dock (replaces V2)
**Files:**
- Create: `src/scene/CameraRig.tsx`, `src/ui/Dock.tsx`
- Modify: `src/scene/Scene.tsx` (camera only), `src/app/page.tsx`, `src/ui/InfoPanel.tsx`, `src/ui/Timeline.tsx`, `src/ui/GuidePanel.tsx`, `src/ui/PartsList.tsx`, `src/ui/ExplodeToggle.tsx` (layout classes only)
- Test: `tests/unit/camera-rig.test.ts`, `tests/unit/dock.test.tsx`

**Requirements:**
- **Framing:** `frameFor(aspect: number, exploded: boolean): { position: Vec3; target: Vec3; fov: number }` frames the full building, including the đầu đao tips and the exploded roof, with about 8% margin. Test at aspects 0.46, 1.0, 1.6 and 2.2, exploded and not, by projecting the bounding box corners with a three PerspectiveCamera: all inside NDC ±0.92.
- **Idle orbit:** about 3°/s after 6 s of no input; stops on input; off under reduced motion.
- **Dock:**
  - On desktop, a left rail holds Parts and Explode, the timeline is a slim bottom bar across the free width, and the guide is a collapsible right card closed by default (open on click).
  - The InfoPanel replaces the guide card position when open.
  - Nothing overlaps: a test checks with mocked rects that the bounding rects do not intersect at 1280×800, 1024×768 and 390×844.
  - Panels cover 25% of the view or less on desktop.
  - On mobile, a bottom sheet with tabs (Bộ phận, Dòng thời gian, Hỏi đáp).
- **Labels:** exploded labels must not overlap. Use the drei `Html` `occlude` option or vertical stagger, tested with a simple rect check.

## Execution with Gas Town

- **Beads:** each task is one bead in rig `timber`, titled `T<n>: <task name>`, with its body pointing at this file and the task number. Dependencies:

| Bead | Depends on |
|---|---|
| T1 | — |
| T2 | T1 |
| T3, T4, T5, T6, T10 | T2 |
| T7 | T4, T5, T6 |
| T8, T9 | T3, T7 |
| T11 | T7, T10 |
| T12 | T8, T9, T11 |

- **Convoys:** run at most 3 polecats at once:
  1. T1
  2. T2
  3. T4, T5, T6
  4. T3, T10
  5. T7
  6. T8, T9, T11
  7. T12
- **Review:** each bead is implemented by one polecat and reviewed by a different agent before the Refinery merges. The reviewer runs `npm run lint && npm run typecheck && npm test` and checks the task's tests against this plan. A whole-branch review follows T12.
- **Paperclip:** holds the goal "Timber · Mộc Bản — Chùa Một Cột end to end by Dec 20", a budget cap, and one issue per task for tracking. Gas Town alone assigns the engineering work.
- **After T12, the user does these manually:**
  - Create the Vercel project and set `NEXUS_API_KEY` and `GUIDE_DAILY_CAP`.
  - Review the Vietnamese facts and text on Dec 19 in the morning.
  - Record the demo video.
- **Stretch (separate plan, only after T12):** Khuê Văn Các.
