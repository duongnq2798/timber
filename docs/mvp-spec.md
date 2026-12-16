# Timber · Mộc Bản — Clean MVP Spec (v0.2 Reset)

> **Trạng thái:** Active Source of Truth (đã qua deep audit với codebase `timber/`, `timber-kb/` và `Tekton/`).
> **Nguyên tắc tối thượng:** **Cắt tối đa, giữ đúng lõi.** Mọi thứ không phục vụ trực tiếp việc *quan sát kết cấu 3D* và *kiểm chứng nguồn tư liệu* đều bị loại bỏ khỏi MVP.

---

## 1. Định vị & Hướng thẩm mỹ (Visual North Star)

**Timber · Mộc Bản** là trình khám phá kiến trúc cổ Việt Nam theo hướng **Architectural Explorer** (học tinh thần của Tekton — *chỉ tham khảo tư duy UX/provenance, tuyệt đối không copy code hay asset của Tekton*): mô hình 3D sinh hoàn toàn bằng code từ tham số có trích dẫn, giúp người xem hiểu **công trình đứng vững thế nào** và **phần nào có tư liệu thật vs. phần nào ước lượng**.

### 1.1. Giao diện UI: Phương án C — "Tĩnh" (Vietnamese Editorial Heritage)
Tham chiếu UI chính thức: [`ui-reference-c-tinh.png`](./ui-reference-c-tinh.png) *(nguồn thiết kế gốc: `timber-kb/design/redesign-2026-12-15/mockups/c-tinh.html`, `tokens.css`, `02-design-guideline.md`)*.

![UI Reference — Phương án C: Tĩnh](./ui-reference-c-tinh.png)

**Design Tokens & Quy tắc UI chốt dùng từ Phương án C:**
- **Màu sắc:**
  - Nền giấy dó: `--giay: #EFE6D3`, giấy sâu: `--giay-sau: #E3D6BC` (kèm grain giấy nhẹ).
  - Mực chữ: `--muc: #3A2213` (thay cho đen thuần), mực nhạt: `--muc-nhat: #6E5646`.
  - Nút chính / bề mặt tối: `--then: #4A2B1A` (nâu sơn then), hover/action: `--sen: #2E4A2B` (xanh lá sen).
  - Dấu triện: `--son: #8C2B22` (**chỉ dùng duy nhất 1 điểm nhấn trên toàn màn hình** cho dấu triện `Mộc Bản` 44×44px, bo góc `2px`, dùng chữ Quốc ngữ — **không dùng Hán tự giả**).
  - Đường kẻ mảnh / vàng nhạt / đá ấm: `--vang: #B48A44`, `--da: #A39C8F`, `--ke: rgba(58, 34, 19, 0.18)`.
- **Typography (tải từ `next/font/google` với `subsets: ["vietnamese", "latin"]` trong `src/app/layout.tsx`):**
  - Display: `Cormorant Garamond` (tiêu đề `CHÙA MỘT CỘT`, rộng chữ, thanh thoát).
  - Body / Editorial: `EB Garamond` (mô tả, tiếng Anh in nghiêng màu `--muc-nhat`).
  - UI Controls: `Be Vietnam Pro` (nút bấm, nhãn thông số, bộ đếm).
  - Guardrail dấu tiếng Việt: chuẩn hóa NFC, `font-synthesis: none`, không đặt `overflow: hidden` lên tiêu đề có dấu tiếng Việt.
- **Quy tắc chống giao diện AI-template (bắt buộc):**
  - **Không glassmorphism (`backdrop-filter: blur`), không drop shadow** (xóa `.panel-surface` blur hiện tại trong `globals.css`).
  - Bo góc đồng nhất `2px`, viền mảnh `1px solid var(--ke)`, focus ring `2px solid var(--sen)` (`offset: 2px`), transition màu `320ms cubic-bezier(.51, .19, .1, 1)`.
  - Nhãn chuyển ngôn ngữ ghi đầy đủ **`Việt / English`** (không viết tắt `VI/EN`).

> [!IMPORTANT]
> **Các yếu tố trong ảnh mockup C cũ PHẢI LƯỢC BỎ để khớp Clean MVP:**
> - **Bỏ dải bầu trời đêm tím đen + đèn lồng + sao vuông** ở giữa.
> - **Bỏ 2 dải giấy đặc viền sóng che cắt khung 3D** (`.band--top` / `.band--bottom` / `.edge` trong `c-tinh.html`) — vì nền 3D nay là **Light Studio hòa liền mạch vào `#EFE6D3`**, sử dụng **full-bleed 3D canvas** để không cắt mất mặt hồ hay đỉnh mái.
> - **Bỏ dải Timeline 10 mốc (`1049 → 2026`)**, **bỏ nút tròn `Hỏi`** (AI Guide), **bỏ link `Tham quan`** (Guided Tour) và chữ dọc `Hồ Linh Chiểu`.

### 1.2. Ánh sáng & Sân khấu 3D: Light Studio hòa hợp với nền Giấy Dó
Tham chiếu **chỉ về ánh sáng, bóng đổ và độ sạch không gian 3D**: [`visual-reference.jpg`](./visual-reference.jpg)

![3D Lighting Reference — Light Studio](./visual-reference.jpg)

> [!IMPORTANT]
> **Lưu ý bắt buộc khi kết hợp 2 ảnh tham chiếu:**
> 1. `ui-reference-c-tinh.png` quy định **khung UI, typography, bảng màu giấy dó & tinh thần Việt Nam**.
> 2. `visual-reference.jpg` **CHỈ tham chiếu ánh sáng mặt trời định hướng, bóng đổ sắc nét và nền studio sáng sạch** — **KHÔNG** biến Chùa Một Cột thành khối trắng/xám đơn sắc.
> 3. **Chất liệu 3D vẫn là kiến trúc cổ Việt Nam thật:** giữ vân gỗ lim nâu trầm, ngói đất nung, cột đá, sơn son thếp vàng tiết chế — đặt trên nền **Light Studio ấm nhẹ tiệp tông giấy dó (`#EFE6D3` – `#EAE2D0`)** với mặt phẳng hứng bóng (shadow-catcher ground plane) để UI và 3D hòa làm một. Xem quy trình nâng cấp vân gỗ & PBR tại [`texture-workflow.md`](./texture-workflow.md).

- **Ánh sáng & bóng đổ:** 1 nguồn sáng mặt trời định hướng (directional light) tạo bóng đổ sắc nét + ánh sáng môi trường dịu (hemisphere/ambient fill) để đọc rõ vân gỗ, mái ngói, khớp mộng, con sơn.
- **Không hiệu ứng sân khấu:** Không SkyDome đêm, không đồi núi tối, không rừng cây đen, không Bloom, không Vignette, không đèn lồng, không hoa đăng, không sao trời.

---

## 2. Phạm vi MVP (Chỉ giữ ĐÚNG 3 tính năng lõi)

### 2.1. Mô hình 3D Procedural + Chế độ `Provenance` (3 bậc tin cậy)
- Sinh hoàn toàn bằng code từ `data/chua-mot-cot.json`, không dùng asset 3D bên ngoài, **không hard-code kích thước trùng lặp ngoài `chua-mot-cot.json`**.
- **Toggle hiển thị (`Chất liệu` | `Nguồn dữ liệu`):**
  - `Chất liệu` (Mặc định): Vật liệu & texture kiến trúc cổ Việt Nam thật dưới ánh sáng Light Studio ấm sạch.
  - `Nguồn dữ liệu` (`Provenance`): Vì `data/chua-mot-cot.json` gắn nhãn `sourced` / `estimated` theo từng tham số (và 5/13 bộ phận có cả hai loại tham số), mỗi bộ phận được phân vào **3 bậc tin cậy rõ ràng** với bảng màu matte hòa hợp nền giấy dó:
    - **`Có nguồn` (`sourced` — 5 bộ phận:** `steps`, `pillar`, `columns`, `walls`, `beams`): toàn bộ tham số có nguồn → màu xanh lá sen `--sen` (`#2E4A2B`).
    - **`Một phần` (`partial` — 5 bộ phận:** `pond`, `struts`, `roofFrame`, `roofTiles`, `dauDao`): có cả tham số có nguồn và ước lượng → màu vàng đất `--vang` (`#B48A44`).
    - **`Ước lượng` (`estimated` — 3 bộ phận:** `floorFrame`, `gate`, `ridgeOrnament`): toàn bộ tham số là ước lượng → màu đá ấm `--da` (`#A39C8F`).
  - Khi bật chế độ `Nguồn dữ liệu`, hiển thị **1 thanh chú giải gọn (Provenance Legend)** ngay trên mép dưới hoặc góc trên kèm số lượng (`Có nguồn · 5`, `Một phần · 5`, `Ước lượng · 3`).

### 2.2. Hai chế độ tương tác loại trừ nhau: `Dựng chùa` (Build) & `Tách kết cấu` (Explode)
Thanh hành động tối giản ở đáy (theo đúng style Phương án C): **`Xem` | `Dựng chùa` | `Tách kết cấu`**. Tại một thời điểm chỉ có tối đa 1 chế độ hoạt động:
- **`Xem` (Mặc định):** Toàn cảnh sạch trên nền giấy dó/Light Studio, camera căn giữa (`HERO_RIGHT_BIAS = 0`), OrbitControls mượt + click-to-inspect. Không hiện scrubber/slider.
- **`Dựng chùa` (Assembly):** Hiện 1 thanh scrubber gọn phía dưới (`Play/Pause`, `Replay`, thanh kéo, tốc độ `0.5×–4×`, tên giai đoạn + bộ đếm cấu kiện `buildStep / buildTotal`). **Không** tự động chạy cưỡng bức khi mới vào trang. *(Xóa giai đoạn `"lanterns"` cuối cùng trong `assembly.ts`.)*
- **`Tách kết cấu` (Explode):** Hiện 1 thanh trượt gọn phía dưới (`0% → 100%`, biến liên tục `explodeT`) tách toàn bộ 13 bộ phận theo phương đứng để quan sát hệ chịu lực. `CameraRig` căn khung 1 lần khi vào mode `explode` (không giật camera theo từng nhịp kéo slider).

### 2.3. Click-to-Inspect (`[Fxx]` Sources) & Danh sách `Bộ phận`
- **Tương tác trực tiếp trên 3D:**
  - Hover vào cấu kiện: đổi con trỏ `pointer` + highlight nhẹ.
  - Click vào cấu kiện (hoặc chọn từ ngăn kéo `Bộ phận` ở góc trên trái): highlight cấu kiện bằng sắc độ/emissive sạch (**thay thế khung wireframe `<box3Helper>` màu mận cũ trong `ChuaMotCot.tsx`**) và mở **1 Inspector Card duy nhất** ở cạnh phải (mobile: trượt gọn từ dưới lên):
    - Tên cấu kiện (VI / EN) & nhãn bậc tin cậy (`Có nguồn` / `Một phần` / `Ước lượng`)
    - Vai trò kết cấu ngắn gọn
    - Bảng tham số kích thước (mỗi tham số hiện rõ nguồn/ước lượng)
    - Link trích dẫn `[Fxx]` dẫn tới `data/sources.json`
  - Click ra vùng trống (`<Canvas onPointerMissed>`) hoặc nhấn `Esc` để bỏ chọn & đóng card.

### 2.4. Tiện ích tối thiểu & Phím tắt
- **`Việt / English`** (góc trên phải).
- **Phím tắt:** `H` (ẩn/hiện toàn bộ UI), `Esc` (đóng Inspector/Drawer & bỏ chọn), `Space` (Play/Pause khi ở mode `Dựng chùa`), `R` (đặt lại góc camera mặc định).
- **Mục `Thông tin` (đóng mặc định):** Mở sheet văn bản ngắn giới thiệu công trình + **danh sách sự kiện lịch sử 1049 → nay dạng văn bản** (không gắn vào thanh trượt 3D).

---

## 3. Hard Cut List — Cắt bỏ hoàn toàn khỏi MVP

Mọi hạng mục dưới đây phải **xóa khỏi UI, code thực thi, dependencies và test tương ứng**. **Cấm AI tự ý thêm lại** trừ khi có yêu cầu rõ ràng từ chủ dự án:

| Hạng mục bị cắt | Lý do cắt | Files & Deps cần dọn / gỡ |
|---|---|---|
| **Hướng dẫn viên AI (`Hỏi`)** | Ngoài phạm vi lõi 3D Explorer, kéo theo API server, rate limit, prompt, fallback QA. | `GuidePanel.tsx`, `src/app/api/guide/`, `src/server/guide/`, `src/lib/guide.ts`, `data/qa-fallback.*`, dep `openai`, 11 unit test guide/rate-limit/secrets |
| **Sân khấu "Đêm rằm" & Post-processing** | Lệch tông hoàn toàn với nền giấy dó của Phương án C, làm tối gỗ, nặng GPU. | `SkyDome.tsx`, `Lanterns.tsx`, `Effects.tsx`, `Ground.tsx` (đổi sang shadow-catcher studio), `Landscape.tsx` (bỏ rừng cây/tre tối), shader vệt trăng `timber-water-moonpath-v1` trong `pond.tsx`, preset `demRam`/`dusk`/`night` trong `Lighting.tsx`, stage `"lanterns"` trong `assembly.ts`, deps `@react-three/postprocessing`, `postprocessing`, radial scrim trong `globals.css` |
| **Timeline 10 mốc trên HUD 3D** | 9/10 mốc render cùng 1 mô hình giống hệt nhau — vô nghĩa khi gắn vào thanh trượt 3D. | `Timeline.tsx`, `src/lib/timeline.ts`, `DestroyedRemains` + `visibleT` era-scaling trong `ChuaMotCot.tsx`, state `era` gắn với 3D |
| **Guided Tour (`Tham quan`)** | Xung đột layout nặng, phải hack DOM (`.click()`, inject `<style> !important`). | `Tour.tsx`, `TourControls.tsx`, `src/lib/tour.ts`, `src/lib/i18n/tour.ts` |
| **12 nhãn `<Html>` bay trên 3D** | Rối mắt, tốn hiệu năng tính bounding box mỗi frame. | `PartAnnotations`, `src/scene/labels.ts` |
| **Dock đa vùng & 4 store rời rạc** | Phức tạp thừa thãi cho bố cục tối giản của Phương án C. | `Dock.tsx`, `dockLayout.ts`, `panelState.ts`, `interfaceState.ts`, `FocusToggle.tsx`, `Wordmark.tsx`, `ExplodeToggle.tsx` |

---

## 4. Hợp đồng UI, State & Lưu ý Kỹ thuật (Architecture Contract)

### 4.1. Bố cục màn hình (Phương án C "Tĩnh" — Full-bleed Light Studio)

```
┌──────────────────────────────────────────────────────────────────────┐
│ Bộ phận                     [Mộc Bản]         [Nguồn]  Việt / English│
│                           CHÙA MỘT CỘT                               │
│                       One Pillar Pagoda, Hà Nội                      │
│                                                                      │
│                                                       ┌────────────┐ │
│                     3D Architectural Canvas           │ Inspector  │ │
│         (Full-bleed Light Studio #EFE6D3, bóng sắc,   │ (chỉ hiện  │ │
│                 vân gỗ/ngói/đá Việt Nam)              │ khi click  │ │
│                                                       │ cấu kiện)  │ │
│                                                       └────────────┘ │
│                                                                      │
│             [ ── Scrubber / Explode Bar (nếu bật) ── ]               │
│                 [ Dựng chùa ]  |  Tách kết cấu                       │
└──────────────────────────────────────────────────────────────────────┘
```

### 4.2. Single Store (1 Zustand store duy nhất — `src/lib/store.ts`)

```ts
export type ViewMode = "overview" | "build" | "explode";
export type ShadingMode = "material" | "provenance";
export type PartProvenance = "sourced" | "partial" | "estimated";

export interface TimberStore {
  mode: ViewMode;
  shading: ShadingMode;
  selectedPartId: PartId | null;
  partsDrawerOpen: boolean;
  infoOpen: boolean;
  buildProgress: number;     // 0..1
  buildPlaying: boolean;
  buildSpeed: 0.5 | 1 | 2 | 4;
  buildStep: number;
  buildTotal: number;
  explodeT: number;          // 0..1
  lang: "vi" | "en";
  uiHidden: boolean;
}
```

- **Quy tắc bất biến:** Không component nào được truy vấn DOM của component khác (`document.querySelector`, `.click()`, inject `<style>`). Mọi chuyển trạng thái đi qua `TimberStore`.

### 4.3. Các bẫy kỹ thuật cần tránh khi refactor `timber` (từ Audit Codebase)
1. **`mergeStaticSubtree` & chế độ `Provenance`:** `ChuaMotCot.tsx` gộp mesh tĩnh thành `merged-static` 1 lần trong `useLayoutEffect`. Do đó đổi `ShadingMode` **phải thực hiện theo kiểu imperative** (duyệt qua từng `partGroup` gồm `merged-static`, `InstancedMesh` và `noMerge`, lưu `mesh.userData.__origMaterial` rồi đổi sang material matte cached theo `PartProvenance`).
2. **`InstancedMesh.instanceColor` bị lem vào `Provenance`:** Nếu thêm biến thiên màu từng viên ngói bằng `instanceColor`, khi bật chế độ `Provenance` phải tạm tách/vô hiệu `instanceColor` để mái ngói hiển thị đúng màu phẳng của bậc tin cậy.
3. **Bật lại Antialiasing & Tone Mapping khi bỏ `Effects.tsx`:** `Scene.tsx` hiện đang tắt `gl={{ antialias: false }}` vì trước đây phụ thuộc `EffectComposer`. Khi xóa `Effects.tsx`, bắt buộc đặt lại `antialias: true` và cấu hình `toneMapping` tường minh (`THREE.ACESFilmicToneMapping` hoặc `THREE.AgXToneMapping`).
4. **Cập nhật bóng đổ (`ShadowUpdater`) khi `Dựng` & `Tách`:** `Scene.tsx` đang đặt `gl.shadowMap.autoUpdate = false`. Phải kích hoạt `gl.shadowMap.needsUpdate = true` khi `buildPlaying === true` hoặc khi `buildProgress` / `explodeT` thay đổi để bóng đổ không bị đóng băng.
5. **Căn giữa Camera:** Đổi `HERO_RIGHT_BIAS = 0.42` trong `src/scene/camera.ts` về `0` để chùa nằm chính giữa khung hình Phương án C.

---

## 5. Definition of Done (Tiêu chí hoàn thành MVP)

1. Mở app lên thấy ngay **giao diện Phương án C ("Tĩnh") nền giấy dó `#EFE6D3`** hòa liền mạch (full-bleed) với **mô hình Chùa Một Cột dưới ánh sáng Light Studio sáng sạch, bóng đổ sắc nét**, không còn dải bầu trời đêm và không có panel nào tự bật che mô hình.
2. Chuyển đổi mượt giữa `Xem` / `Dựng chùa` / `Tách kết cấu` (kèm cập nhật bóng đổ mượt, không giật camera, không kẹt state).
3. Hover & click vào bất kỳ bộ phận nào trên 3D (hoặc chọn từ `Bộ phận`) → highlight sạch + hiện đúng thông số, bậc tin cậy (`Có nguồn` / `Một phần` / `Ước lượng`) và link nguồn `[Fxx]`.
4. Bật toggle `Nguồn dữ liệu` (`Provenance`) → phân biệt rõ 3 bậc tin cậy trên 3D bằng tông matte hòa hợp nền giấy dó kèm Legend.
5. Không còn code thừa, biến CSS legacy, dependency thừa (`openai`, `postprocessing`), hay test chết từ các tính năng đã cắt.
6. `npm run build` và toàn bộ unit + e2e smoke test (đã cập nhật theo MVP mới) chạy xanh.
