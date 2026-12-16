# Timber · Mộc Bản — Texture & Material Improvement Workflow (Multi-Agent)

> **Mục tiêu:** Nâng cấp chất lượng vân gỗ, ngói đất nung, cột đá và sơn son thếp vàng để Chùa Một Cột hiển thị sắc nét, tự nhiên và đúng bản sắc kiến trúc cổ Việt Nam dưới ánh sáng **Light Studio ấm nhẹ tiệp nền giấy dó (`#EFE6D3` – `#EAE2D0`) của Phương án C ("Tĩnh")** — tham chiếu UI từ [`ui-reference-c-tinh.png`](./ui-reference-c-tinh.png) và ánh sáng/bóng đổ từ [`visual-reference.jpg`](./visual-reference.jpg).

---

## 1. Hiện trạng & Vấn đề kỹ thuật trong `timber` v0.1 (từ Audit)

Qua kiểm tra [`src/geometry/textures.ts`](../src/geometry/textures.ts), [`src/geometry/materials.ts`](../src/geometry/materials.ts) và các file geometry:

1. **Độ phân giải quá thấp & nguy cơ đóng băng CPU:** `TEXTURE_SIZE = 256` khiến vân gỗ/đá bị mờ bệt khi zoom gần. Tuy nhiên, `fbm()` / `valueNoise()` hiện chạy **đồng bộ trên main thread** — nếu chỉ tăng `TEXTURE_SIZE` lên `512` (4×) hoặc `1024` (16×) cho ~10 texture sẽ gây đơ lúc khởi động. Ngoài ra, `normalFromHeightMap()` đang hard-code `TEXTURE_SIZE` thay vì đọc `source.image.width`.
2. **Bảng màu đang cân cho "Đêm rằm":** `SPECS` trong `materials.ts` được chỉnh tối/gắt để nổi dưới đèn lồng đêm; mang sang nền Light Studio `#EFE6D3` sẽ bị sai sắc độ.
3. **Thiếu bản đồ `roughnessMap`:** `createLimWood()` chỉ dùng 1 giá trị `roughness: 0.74` phẳng lì, không có biến thiên độ nhám theo thớ gỗ → bề mặt dễ bị cảm giác nhựa/phẳng dưới ánh sáng định hướng.
4. **Lỗi hướng thớ gỗ (UV Orientation Bug):**
   - `woodGrain` trong `textures.ts` chạy sọc theo trục `v` (`y / size`).
   - `Struts` (`src/geometry/struts.tsx`) dùng `TubeGeometry` (`u` = dọc thân ống, `v` = chu vi) → vân gỗ hiện đang **quấn vòng quanh con sơn như khoanh tròn** thay vì chạy dọc thân!
   - `Beams` (`pavilion.tsx`) và `FloorFrame` (`floor.tsx`) dùng `BoxGeometry` kéo dài theo trục `X` (`u`) → vân gỗ chạy **ngang thớ**.
   - **Cách sửa chuẩn:** Xoay/hoán đổi trục UV ngay trên buffer hình học (`struts`, `beams`, `floorFrame`) thay vì xoay texture dùng chung.
5. **Dải rêu đá tính theo World-Space:** `createStone()` tính `vMossWorldPos.y` theo world-space → khi tách kết cấu (`pillar` nâng lên `+0.8m`), dải rêu bị trượt xuống khỏi chân cột. Nên chuyển sang object-space cho trụ đá hoặc khóa chiều cao theo local mesh.
6. **Chưa phân tách chiến lược Asset:** Thay vì ép sinh mọi thứ bằng `valueNoise` 4-octave trong CPU, các vật liệu chủ lực (`limWood`, `stone`, `terracotta`) nên dùng **CC0 PBR maps nén nhẹ (WebP, 512–1024px từ Poly Haven / ambientCG)** hoặc procedural tối ưu không block main thread.

---

## 2. Ground Truth Từ Ảnh Thật & Mục tiêu PBR (`real-chua-mot-cot-reference.jpg`)

![Ground Truth — Chùa Một Cột thực tế](./real-chua-mot-cot-reference.jpg)

> [!IMPORTANT]
> **Sai lầm lớn nhất của bản v0.1 cần sửa triệt để:** AI đã tự bịa ngoại thất sơn son đỏ chói + đầu đao vàng rực kiểu đèn lồng. Trong ảnh chụp thực tế Chùa Một Cột dưới ánh sáng ban ngày, tổng thể là **sự tương phản điềm đạm giữa gỗ lim mộc nâu đen, vữa vôi xám rêu phong, ngói mũi hài đất nung cũ và gạch thông gió men xanh ngọc**.

| Vật liệu (`MaterialId`) | Bộ phận áp dụng | Ground Truth từ ảnh thật & Yêu cầu PBR dưới Light Studio (`#EFE6D3`) |
|---|---|---|
| **`limWood` (Gỗ lim mộc già)** | Cột gỗ, hệ con sơn (bộ cánh đỡ), khung sàn, lan can con tiện, vì kèo | **Ngoại thất KHÔNG sơn đỏ!** Gỗ lim mộc lâu năm màu **nâu mun / nâu xám đen trầm** (dark weathered ironwood), lì tự nhiên (`roughnessMap` ~0.68–0.88), thấy rõ sớ gỗ dài chạy **dọc chiều thanh gỗ/con sơn**, không bóng nhựa. |
| **`terracotta` (Ngói mũi hài đất nung)** | Mái lợp từng viên ngói | Ngói đất nung cũ màu **nâu đỏ đất pha loang xám rêu/bụi thời gian**, biến thiên rõ giữa từng viên (`InstancedMesh` instanceColor ±10–14% quanh `#ffffff`), bề mặt thô lì (`roughness` 0.80–0.94). |
| **`plasteredBrick` / Vữa vôi cổ** | Bờ nóc, bờ chảy, đầu đao cong, thành cầu thang, lưỡng long chầu nguyệt | **Xám trắng vữa vôi cổ có vệt nước mưa & rêu mốc tự nhiên** (weathered lime plaster — KHÔNG phải vàng bóng), `roughness` rất cao (0.88–0.96). Riêng mặt trời nhỏ trên đỉnh nóc giữ điểm nhấn đỏ son tiết chế. |
| **`stone` (Trụ đá) & `brick` (Bậc thang)** | Trụ đá giữa hồ, mặt bậc cầu thang | Trụ đá màu **xám đá vôi sáng rêu nhẹ** (sáng hơn hẳn hệ gỗ lim phía trên để tách khối rõ); mặt bậc thang là gạch/đá đỏ nâu sờn cũ; búp sen đầu bậc màu kem đá ấm. |
| **`glazedGreenBrick` (Gạch thông gió men xanh)** | Các ô lan can quanh hồ Linh Chiểu | Gạch gốm hoa chanh **men xanh rêu/ngọc cổ** đặt trong khung vữa xám — bề mặt có độ bóng men gốm nhẹ (`roughness` ~0.42–0.55) tương phản với vữa lì xung quanh. |
| **`redLacquer` & `gold` (Sơn son thếp vàng)** | **Chỉ dùng cho nội thất** (bàn thờ, câu đối bên trong chùa) | Giữ tiết chế bên trong gian thờ như thực tế — không phủ đỏ ra cột/lan can ngoài trời. |
| **`water` (Mặt hồ Linh Chiểu)** | Hồ vuông quanh trụ | Xóa shader vệt trăng `timber-water-moonpath-v1` và màu nước đen `#07121A`. Đổi sang mặt nước xanh rêu trầm trong nhẹ, phản chiếu dịu dưới ánh sáng ban ngày. |

---

## 3. Quy trình Multi-Agent (5 Steps End-to-End)

```
[1. Material Researcher]
        │  (material-research.md + ảnh tư liệu thật + link CC0)
        ▼
[2. Lookdev / Palette Architect]
        │  (material-spec.json / PBR table + UV rules + Provenance 3-tier)
        ▼
[3. Texture & Shader Builder]  ◄────────────────────────┐
        │  (textures.ts / materials.ts / UV fix / PBR)  │
        ▼                                               │ (Fail rubric:
[4. Automated Render & Capture]                         │  trả feedback cụ thể,
        │  (5 ảnh chụp chuẩn bằng ?shot= trên GPU thật) │  tối đa 3 vòng lặp)
        ▼                                               │
[5. Visual Critic & QA Reviewer] ───────────────────────┘
        │  (Pass rubric 6 tiêu chí + FPS check)
        ▼
      [Ship]
```

### Step 1 — Material Researcher Agent (Nghiên cứu & Tham khảo)
- **Nhiệm vụ:**
  1. Thu thập ảnh tư liệu thực tế (ánh sáng ban ngày) của **Chùa Một Cột** và kiến trúc gỗ cổ Việt Nam (gỗ lim, ngói mũi hài, cột đá, sơn son thếp vàng).
  2. Khảo sát thư viện PBR CC0 (**Poly Haven** / **ambientCG**): chọn phương án tối ưu giữa **CC0 PBR map WebP (512–1024px)** cho 3 vật liệu chủ lực (`limWood`, `stone`, `terracotta`) vs. nâng cấp procedural trong `textures.ts` (không block main thread).
  3. Ghi chú bản quyền nguồn CC0 (nếu dùng) để đưa vào `public/textures/CREDITS.md`.
- **Đầu ra bắt buộc:** Tài liệu research vật liệu + nguồn tham khảo.

### Step 2 — Lookdev & Palette Architect Agent (Chốt Spec vật liệu & UV)
- **Nhiệm vụ:**
  1. Dựa trên Step 1 + nền **Light Studio ấm tiệp giấy dó (`#EFE6D3` – `#EAE2D0`)**, chốt bảng thông số chuẩn cho mọi `MaterialId`:
     - Base color (sRGB hex đã cân cho nền giấy dó, xóa hoàn toàn màu của "Đêm rằm").
     - Dải `roughness` (min–max), `metalness`, `normalScale`, `aoMapIntensity`.
     - Quy tắc sửa UV cho `struts.tsx` (`TubeGeometry`), `pavilion.tsx` (dầm ngang), `floor.tsx` (khung sàn).
  2. Chốt bảng màu matte 3 bậc cho chế độ `Provenance` trên nền `#EFE6D3`:
     - `sourced` (`Có nguồn`): `--sen` (`#2E4A2B`)
     - `partial` (`Một phần`): `--vang` (`#B48A44`)
     - `estimated` (`Ước lượng`): `--da` (`#A39C8F`)
- **Đầu ra bắt buộc:** Bảng Material Spec được duyệt trước khi viết code.

### Step 3 — Texture & Material Builder Agent (Xây dựng Texture & Sửa UV)
- **Nhiệm vụ:**
  1. Nâng độ phân giải lên **`512px` – `1024px`** (nếu procedural: sửa `normalFromHeightMap` đọc `source.image.width` động, tránh block main thread; nếu CC0 PBR: nén WebP nhẹ trong `public/textures/`).
  2. Đảm bảo đủ 3 kênh PBR (`map`, `normalMap`, `roughnessMap`) cho `limWood`, `stone`, `terracotta`, `redLacquer`.
  3. Sửa hướng UV trên geometry buffers (`struts.tsx`, `pavilion.tsx`, `floor.tsx`) để vân gỗ chạy đúng chiều chịu lực; thêm biến thiên `instanceColor` nhẹ (±8–12% quanh trắng) cho từng viên ngói.
  4. Cài đặt chế độ `Provenance` theo kiểu **imperative traversal** trên `partGroup` (tương thích với `mergeStaticSubtree`), đồng thời tách/vô hiệu `instanceColor` của ngói khi bật `Provenance` để màu phẳng sạch.
- **Đầu ra bắt buộc:** Code sạch trong `src/geometry/textures.ts`, `src/geometry/materials.ts`, `src/geometry/*.tsx`, pass `npm run build` + unit test.

### Step 4 — Render & Capture Agent (Chụp kiểm chứng tự động trên GPU thật)
- **Hợp đồng chụp xác định (Deterministic Capture Contract):** Hỗ trợ query param `?shot=hero|struts|roof|exploded|provenance` (chỉ định góc camera + mode tự động, không kéo chuột thủ công dễ lệch) để Playwright chụp bộ **5 ảnh chuẩn (`1280×800`)**:
  1. `01-hero-light-studio.png` (`?shot=hero`): Toàn cảnh 3/4 trên nền `#EFE6D3` (kiểm tra hòa hợp với khung Phương án C + bóng đổ sắc nét theo `visual-reference.jpg`).
  2. `02-closeup-struts-pillar.png` (`?shot=struts`): Cận cảnh trụ đá + hệ con sơn đỡ sàn (kiểm tra độ nét vân gỗ và hướng thớ đúng dọc thân con sơn).
  3. `03-closeup-roof-tiles.png` (`?shot=roof`): Cận cảnh mái ngói + đầu đao + sơn son (kiểm tra biến thiên ngói & độ lì).
  4. `04-exploded-structure.png` (`?shot=exploded`): Chế độ `Tách kết cấu` 100% (kiểm tra bóng đổ cập nhật & tách bạch 13 bộ phận).
  5. `05-provenance-mode.png` (`?shot=provenance`): Chế độ `Nguồn dữ liệu` (kiểm tra 3 bậc màu matte + Legend, không lem `instanceColor` ở mái ngói).
- **Ràng buộc GPU thật (bài học từ `timber-kb/lessons.md`):** Script chụp phải kiểm tra `WEBGL_debug_renderer_info` để xác nhận chạy trên **GPU thật** (từ chối/cảnh báo nếu rơi về SwiftShader).

### Step 5 — Visual Critic & QA Reviewer Agent (Đánh giá & Vòng lặp sửa)
- **Nhiệm vụ:** Đọc trực tiếp 5 ảnh chụp từ Step 4, đối chiếu với `ui-reference-c-tinh.png`, `visual-reference.jpg` và tư liệu thật, chấm theo **Rubric 6 tiêu chí**:
  1. **Vân gỗ chân thực & đúng thớ:** Thấy rõ sớ gỗ, chạy đúng chiều dài trên cột/dầm/con sơn, không bị quấn vòng hay mờ bệt.
  2. **Không bóng nhựa:** Có biến thiên `roughness`, ánh sáng bắt cạnh tự nhiên.
  3. **Hòa hợp nền giấy dó `#EFE6D3`:** Gỗ nâu/ngói đỏ/đá xám nổi rõ, ấm áp, không bị tối đen hay bạc trắng.
  4. **Bóng đổ & bố cục sạch:** Bóng đổ sắc nét trên ground plane, không còn rác/hiệu ứng đêm thừa.
  5. **Chế độ `Provenance` 3 bậc rõ ràng:** Phân biệt ngay `Có nguồn` / `Một phần` / `Ước lượng`, màu mái ngói sạch không loang.
  6. **Hiệu năng & ngân sách tài nguyên:** FPS mượt (≥ 50–60 FPS trên laptop phổ thông), thời gian khởi tạo không khựng.
- **Quyết định:** Đạt cả 6 → Ship. Chưa đạt → ghi rõ lỗi theo từng ảnh + thông số cần chỉnh và trả về **Step 3** (tối đa **3 vòng lặp**).

---

## 4. Ràng buộc kỹ thuật bắt buộc (Guardrails)
- Không dùng texture nặng quá `1024×1024` cho từng map; ưu tiên WebP nén nhẹ hoặc procedural không block main thread.
- Không thêm post-processing nặng (Bloom/SSAO) để "che" texture xấu — **texture và ánh sáng gốc phải đẹp ngay khi chưa có post-processing**.
- Mọi asset CC0 tải về (nếu dùng) phải ghi rõ nguồn & license trong `public/textures/CREDITS.md`. Tuyệt đối **không copy code hay asset từ Tekton**.
