# lyra.host — 4K Anime Image & Video Asset Production Brief

> **Mục tiêu:** Thay thế toàn bộ đồ họa SVG thủ công (placeholder) của `Lyra Cel Engine` bằng bộ **ảnh 4K + video loop 4K + sprite nhân vật tách nền (transparent PNG) + VFX overlay chuẩn điện ảnh anime** (cấp độ *CoMix Wave Films / Makoto Shinkai background painting × Kyoto Animation / Ufotable character cel-shading*).
>
> **Nguyên tắc đồng bộ 1-1 với codebase:** Mọi thư mục, mã ID (`kyoto_shrine`, `chr_seed_01_1`, `scn_seed_01_1`, `calm`...) dưới đây **khớp chính xác tuyệt đối** với enum trong `src/lib/types.ts`, `src/lib/anime-art/palettes.ts` và `src/db/seed.ts`. Chỉ cần xuất file đúng tên thư mục & đặt lên Cloudflare R2 (`https://cdn.lyra.host/...`), toàn bộ web sẽ nhận tự động không cần sửa tên thủ công.

---

## 0. Tổng quan số lượng & Thứ tự ưu tiên (Làm theo từng Wave)

| Nhóm | Hạng mục | Ảnh tĩnh (Master 4K) | Video Loop 4K | Ưu tiên | Hiệu quả lên web |
|---|---|---:|---:|---|---|
| **Nhóm A** | 6 World Packs × 4 khung giờ (`dawn/day/dusk/night`) | **24 ảnh** (16:9 4K) | **24 video** (6–10s loop) | **P0 (Làm trước nhất)** | Thay đẹp toàn bộ Landing, Studio, Explore, Viewer |
| **Nhóm B** | 21 Cảnh độc bản cho 6 dự án mẫu (`scn_seed_*`) | **21 ảnh** (16:9 4K) | **21 video** (camera motion 4K) | **P0 (Làm ngay sau A)** | Bấm chơi Hero & 6 showcase như xem phim điện ảnh |
| **Nhóm C** | 15 Nhân vật mẫu × 5 cảm xúc (tách nền + avatar) | **75 sprite PNG alpha + 15 avatar 1:1** | *(Tùy chọn)* 15–75 loop nháy mắt/tóc bay | **P0** | Nhân vật đứng trên sân khấu & Codex cực nét |
| **Nhóm D** | 6 Poster bìa Key Visual + 1 Hero Showreel + 4 Format + 7 OG | **17 ảnh** (Key Art + OG) | **1 Hero Showreel + 6 Cover Loop + 4 Format Loop** | **P1** | Landing / Explore / Share link Facebook-X-Discord đẹp bùng nổ |
| **Nhóm E** | 5 Lớp VFX thời tiết/khí quyển (Sakura, Mưa, Speedline, Tàn lửa, Sao) | **5 ảnh tĩnh** (`reduced-motion`) | **5 video VFX loop 4K** (alpha/screen) | **P1** | Thay hoàn toàn chấm CSS bằng hiệu ứng điện ảnh thật |
| **Nhóm F** | Bộ Preset Nhân vật cho Studio (5 trang phục × 5 kiểu tóc × 5 cảm xúc) | **25–125 sprite PNG alpha** | *(Tùy chọn)* | **P2** | Người dùng tự tạo nhân vật mới trong Studio cũng đẹp 4K |
| **Nhóm G** | 2 Hồ sơ Creator (`@akira`, `@hana`) + 5 Avatar Preset + Bộ Icon | **2 banner + 7 avatar + bộ icon** | *(Tùy chọn)* 2 banner loop | **P2** | Hoàn thiện `/@akira`, `/@hana`, `/settings`, favicon |

- **Mức tối thiểu để web lột xác 100% (Wave P0):** **24 ảnh + 24 video World Pack** (Nhóm A) + **6 Poster bìa** (Nhóm D) + **21 cảm xúc chính của 15 nhân vật** (Nhóm C) → chỉ cần xong đợt này, mở `https://lyra.host` đã đạt chuẩn studio Nhật Bản.
- **Mức "Full Max Quality" siêu lớn:** Làm trọn bộ **Nhóm A → G** (~170–300 ảnh 4K + 60–90 video loop 4K).

---

## 1. Quy chuẩn kỹ thuật & Định hướng mỹ thuật (Bắt buộc giữ đồng nhất)

### 1.1 Phong cách mỹ thuật chung (Style Lock)
- **Background & Bối cảnh:** Tranh nền phim anime chiếu rạp Nhật Bản (*Makoto Shinkai / CoMix Wave Films / Kyoto Animation background art*): ánh sáng volumetric tự nhiên, mây vẽ tay dày khối, phản chiếu nước/kính điện ảnh, filmic halation nhẹ, màu sắc đậm chất **Editorial Japanese Print** (không bị nhựa 3D CGI, không neon tím đại trà AI slop).
- **Nhân vật (Character Art):** Modern high-budget anime cel shading (*Kyoto Animation / Ufotable / CloverWorks*), nét viền mực (lineart) mảnh sắc nét đồng nhất, bóng đổ 2 lớp cel-shaded sạch sẽ, ánh sáng mắt có chiều sâu, **tuyệt đối không lỗi ngón tay, không mờ mặt, không chữ/watermark**.
- **An toàn khung hình cho UI (Safe Zones):**
  - Toàn bộ khung sân khấu `AnimeStage` có tỷ lệ **16:9** (`aspect-[16/9]`).
  - **Tuyệt đối không in chữ (no text, no logo, no UI)** lên ảnh/video nền hoặc Poster bìa vì giao diện web sẽ phủ chữ sắc nét phía trên.
  - Góc trên bên trái (`12% × 12%`) có chip `Scene X / Y` → tránh đặt chi tiết quan trọng sát góc đó.
  - Nhân vật đứng neo sát mép dưới (`bottom-0`, cao `82%` khung sân khấu) ở 3 vị trí `left` / `center` / `right` → khung nền nên thoáng ở phần tiền cảnh giữa-dưới để nhân vật hòa hợp tự nhiên.

### 1.2 Thông số xuất file (4K Master + Web Delivery)

| Loại tài nguyên | Độ phân giải Master | Tỷ lệ | Định dạng Master / Lưu trữ | Định dạng chạy Web (CDN) | Lưu ý quan trọng |
|---|---|---|---|---|---|
| **Ảnh nền (Backdrops / Scenes / Covers)** | `3840 × 2160` (4K UHD) | `16:9` | `.png` (archival) | `.webp` (q=88, 3840px & 1920px) + `.avif` | sRGB, không viền đen |
| **Video nền lặp (Ambient Loops)** | `3840 × 2160` (4K) & `1920 × 1080` | `16:9` | `.mp4` (H.264 High, CRF 18) | `.mp4` (`+faststart`) + `.webm` (VP9/AV1) | **6–10 giây seamless loop**, **24fps hoặc 30fps**, **KHÔNG ÂM THANH (`-an`)**, chuyển động tinh tế (mây trôi, đèn lồng đung đưa, nước gợn, không giật camera mạnh) |
| **Sprite nhân vật (Tachie sân khấu)** | `2048 × 2560` hoặc `2400 × 3000` | `4:5` | `.png` (RGBA 32-bit) | `.png` / `.webp` (lossless alpha) | **Tách nền trong suốt 100% (transparent alpha)**, sạch tóc không dính viền trắng/xanh; khung hình **từ đùi/eo trở lên (half-body / thigh-up)**, chân đáy cắt sạch ở cạnh dưới cùng (`bottom edge flush`), xoay góc 3/4 tự nhiên |
| **Avatar nhân vật / Creator** | `1024 × 1024` | `1:1` | `.png` | `.webp` (1024px & 512px) | Cận mặt + vai, mặt nằm ở `top 35%` (vì UI dùng `object-cover object-top`) |
| **Video VFX Overlay** | `3840 × 2160` | `16:9` | `.mov` ProRes 4444 (alpha) | `.webm` (VP9 alpha) + `.mp4` nền đen thuần (`#000000`, dùng `mix-blend-mode: screen`) | Seamless loop 8–12s, không có âm thanh |
| **Social OG Banners** | `2400 × 1260` (2x Retina) | `1.91:1` | `.png` | `.png` / `.webp` (`1200 × 630`) | Tối nhẹ nửa dưới/trái để dễ đọc tiêu đề khi share |
| **Creator Profile Banner** | `3840 × 1200` | `3.2:1` | `.png` | `.webp` (`2560 × 800`) | Siêu rộng, điểm nhấn tập trung vùng giữa |

---

## 2. NHÓM A (P0) — 6 World Packs × 4 Khung Giờ = 24 Ảnh 4K + 24 Video Loop 4K

Dùng cho toàn bộ hệ thống chọn bối cảnh trong Studio, 6 thẻ World Pack ngoài trang chủ `/`, Explore và Fallback mọi dự án người dùng tạo mới.

### Cấu trúc đường dẫn chuẩn (CDN / R2):
```text
media/backdrops/{worldPack}/{timeOfDay}.webp       # Ảnh tĩnh 4K (3840x2160)
media/backdrops/{worldPack}/{timeOfDay}.mp4        # Video loop 4K H.264 (không tiếng)
media/backdrops/{worldPack}/{timeOfDay}.webm       # Video loop 4K VP9/AV1 (tùy chọn)
media/backdrops/{worldPack}/{timeOfDay}_thumb.webp # Thumbnail nhẹ 960x540 cho card
```

### Quy chuẩn ánh sáng cho 4 khung giờ (`{timeOfDay}`):
- `dawn`: Bình minh sớm — trời chuyển từ xanh indigo `#24385c` sang hồng đào `#b87279` và chân trời vàng mật ong `#f2c69c`, sương sớm bảng lảng, đèn lồng/cửa sổ còn sáng ấm nhẹ.
- `day`: Ban ngày trong trẻo — trời xanh cao `#245b96 → #cfe6f7`, mây tích (cumulus) trắng khối kiểu Shinkai, bóng đổ nắng trưa rõ nét sắc sảo.
- `dusk`: Hoàng hôn đỏ cam — đỉnh trời xanh thẫm `#1a2847`, chân trời cam cháy `#be5636 → #eea158`, nắng xiên dài (rim light vàng cam), đèn phố/đèn lồng bắt đầu bật rực rỡ, vài ngôi sao đầu tiên.
- `night`: Đêm sâu điện ảnh — trời xanh đen `#0d1424 → #243b61`, trăng lưỡi liềm và trời sao lấp lánh, ánh sáng đèn lồng/đèn cửa sổ vàng ấm `#f5b553` tương phản mạnh với bóng đêm xanh lạnh.

### Danh sách chi tiết 6 World Packs (× 4 giờ = 24 ảnh + 24 video):

#### A1. `kyoto_shrine` — Kyoto Shrine (Accent `#c50516`)
- **Mô tả chuẩn code:** Hành lang hàng trăm cổng Torii đỏ son nối dài lên bậc đá núi Inari, rừng tuyết tùng xanh thẫm hai bên, đèn đá Ishidoro phát sáng, cành phong/thông tiền cảnh.
- **Files (4 ảnh + 4 video):**
  - `media/backdrops/kyoto_shrine/dawn.{webp,mp4}`
  - `media/backdrops/kyoto_shrine/day.{webp,mp4}`
  - `media/backdrops/kyoto_shrine/dusk.{webp,mp4}` *(ưu tiên nhất — dùng làm bìa Landing & Hero)*
  - `media/backdrops/kyoto_shrine/night.{webp,mp4}`
- **Prompt nền gợi ý:**
  > `Masterpiece theatrical Japanese anime background art, Makoto Shinkai and CoMix Wave Films style, 4K UHD 16:9 widescreen, low-angle perspective looking down a receding corridor of weathered vermilion torii gates climbing stone shrine steps on Mount Inari Kyoto, dense ancient cedar forest ridges in mist, carved moss-covered ishidoro stone lanterns glowing warmly, framing foreground maple leaves, ultra-detailed painterly brushwork, cinematic volumetric light rays, no people, no text, no watermark — [LIGHTING: dawn / clear bright day / dramatic amber dusk / moonlit starry night]`
- **Gợi ý chuyển động Video Loop 4K:** Màn sương núi trôi chậm qua các cổng Torii, ánh lửa trong đèn đá chập chờn dịu nhẹ, lá phong/cành tuyết tùng đung đưa khe khẽ theo gió, tia sáng xuyên tán cây lay động.

#### A2. `shibuya_rain` — Shibuya Rain (Accent `#1e56a0`)
- **Mô tả chuẩn code:** Ngã tư Shibuya mặt đường ướt bóng phản chiếu ánh đèn, cầu vượt tàu điện đô thị, biển hiệu tòa nhà tông xanh lạnh kết hợp đèn vàng/đỏ ấm, mưa bụi thành phố.
- **Files (4 ảnh + 4 video):**
  - `media/backdrops/shibuya_rain/dawn.{webp,mp4}`
  - `media/backdrops/shibuya_rain/day.{webp,mp4}`
  - `media/backdrops/shibuya_rain/dusk.{webp,mp4}`
  - `media/backdrops/shibuya_rain/night.{webp,mp4}` *(ưu tiên nhất)*
- **Prompt nền gợi ý:**
  > `Masterpiece theatrical Japanese anime background art, Makoto Shinkai Garden of Words and Weathering With You style, 4K UHD 16:9 widescreen, rain-slicked Shibuya crossing and elevated commuter rail viaduct in Tokyo, mirror-like wet asphalt reflections of warm amber and cobalt tower signage, moody atmospheric drizzle mist, glass skyscrapers, steel pedestrian overpass, ultra-crisp architectural perspective, cinematic bokeh, no people, no readable brand text, no watermark — [LIGHTING]`
- **Gợi ý chuyển động Video Loop 4K:** Nước mưa rơi tạo gợn sóng nhỏ trên vũng nước phản chiếu ánh đèn, bảng đèn tòa nhà chuyển nhịp nhẹ, hơi nước bốc lên từ nắp cống/đường ray, tàu điện xa lướt êm qua cầu vượt.

#### A3. `skyship_observatory` — Skyship Observatory (Accent `#c77d2b`)
- **Mô tả chuẩn code:** Boong tàu bay đài thiên văn bằng đồng thau (*Halcyon-IV*) lơ lửng trên biển mây tích khổng lồ, các đỉnh đá bazan nổi, vòng thiên cầu astrolabe bằng đồng, lan can mũi tàu.
- **Files (4 ảnh + 4 video):**
  - `media/backdrops/skyship_observatory/dawn.{webp,mp4}`
  - `media/backdrops/skyship_observatory/day.{webp,mp4}` *(ưu tiên nhất)*
  - `media/backdrops/skyship_observatory/dusk.{webp,mp4}`
  - `media/backdrops/skyship_observatory/night.{webp,mp4}`
- **Prompt nền gợi ý:**
  > `Masterpiece theatrical Japanese anime background art, Studio Ghibli Laputa meets Makoto Shinkai style, 4K UHD 16:9 widescreen, wide panoramic view from the wooden and riveted brass observation deck of an airship at 12,000 feet, giant rotating brass astrolabe rings and copper rigging in foreground, breathtaking infinite sea of towering cumulus clouds and floating basalt rock spires in the distance, crisp sunlight and aerial perspective, no people, no text, no watermark — [LIGHTING]`
- **Gợi ý chuyển động Video Loop 4K:** Biển mây cuộn trôi êm bên dưới, vòng đồng astrolabe quay cực chậm và đều, dây neo/lá cờ nhỏ phấp phới nhẹ trong gió tầng cao, ánh nắng/sao phản chiếu lấp lánh trên đồng thau.

#### A4. `sakura_rail` — Sakura Rail (Accent `#c94b6c`)
- **Mô tả chuẩn code:** Đường ngang dân sinh chắn tàu mùa xuân Nhật Bản, tàu điện nội đô 2 toa đi qua, cành hoa anh đào nở rộ rủ xuống bên triền đồi ga ngoại ô.
- **Files (4 ảnh + 4 video):**
  - `media/backdrops/sakura_rail/dawn.{webp,mp4}`
  - `media/backdrops/sakura_rail/day.{webp,mp4}`
  - `media/backdrops/sakura_rail/dusk.{webp,mp4}` *(ưu tiên nhất)*
  - `media/backdrops/sakura_rail/night.{webp,mp4}`
- **Prompt nền gợi ý:**
  > `Masterpiece theatrical Japanese anime background art, 5 Centimeters per Second and Kyoto Animation style, 4K UHD 16:9 widescreen, idyllic Japanese hillside commuter railway crossing in spring, yellow-and-black striped crossing barrier gate with glowing red signal lamps, cream-and-sage two-car local train curving past a small hillside station, lush overhanging cherry blossom trees in full bloom, utility poles and power lines against painted sky, nostalgic emotional lighting, no people, no text, no watermark — [LIGHTING]`
- **Gợi ý chuyển động Video Loop 4K:** Cánh hoa anh đào rơi chầm chậm trong gió xuân, bóng nắng lá cây đung đưa trên mặt đường nhựa, đèn chắn tàu nhấp nháy nhịp chậm, mây trôi êm trên nền trời.

#### A5. `astral_library` — Astral Library (Accent `#2c548a`)
- **Mô tả chuẩn code:** Thư viện vòm tròn cổ kính nhiều tầng, kệ sách gỗ sồi cao 3 tầng, hành lang gác lửng bằng đồng thau, đèn thiên cầu treo lơ lửng, mái vòm kính chiếu ánh sao thiên văn.
- **Files (4 ảnh + 4 video):**
  - `media/backdrops/astral_library/dawn.{webp,mp4}`
  - `media/backdrops/astral_library/day.{webp,mp4}`
  - `media/backdrops/astral_library/dusk.{webp,mp4}`
  - `media/backdrops/astral_library/night.{webp,mp4}` *(ưu tiên nhất)*
- **Prompt nền gợi ý:**
  > `Masterpiece theatrical Japanese anime background art, Violet Evergarden and Ancient Magus Bride style, 4K UHD 16:9 widescreen, grand symmetrical interior of a vaulted circular antique observatory library, three-story dark oak bookshelves packed with linen-bound star atlases, rolling ladders, ornate brass mezzanine railings, suspended brass astrolabe lanterns casting warm golden pools of light, colossal glass dome clerestory etched with constellations revealing sky outside, floating dust motes in volumetric shafts of light, no people, no text, no watermark — [LIGHTING]`
- **Gợi ý chuyển động Video Loop 4K:** Đèn thiên cầu đồng đung đưa cực nhẹ, hạt bụi vàng và ánh sao lấp lánh trôi trong luồng sáng chiếu từ mái vòm, bầu trời sao ngoài mái kính xoay chuyển rất chậm.

#### A6. `coastal_hilltown` — Coastal Hilltown (Accent `#246b7d`)
- **Mô tả chuẩn code:** Con dốc bậc đá phố biển Kamakura/Enoshima với tường vữa trắng, mái ngói bậc thang nhìn thẳng ra đại dương Thái Bình Dương xanh ngắt, đê chắn sóng và ngọn hải đăng mũi đất.
- **Files (4 ảnh + 4 video):**
  - `media/backdrops/coastal_hilltown/dawn.{webp,mp4}`
  - `media/backdrops/coastal_hilltown/day.{webp,mp4}` *(ưu tiên nhất)*
  - `media/backdrops/coastal_hilltown/dusk.{webp,mp4}`
  - `media/backdrops/coastal_hilltown/night.{webp,mp4}`
- **Prompt nền gợi ý:**
  > `Masterpiece theatrical Japanese anime background art, Kamakura and Enoshima summer anime film style, Kyoto Animation meets Makoto Shinkai, 4K UHD 16:9 widescreen, sun-drenched stone stairway descending between whitewashed stucco walls, wooden utility poles, hydrangeas, and terraced tiled roofs of a coastal Japanese hilltown, opening onto a sparkling turquoise Pacific ocean horizon, concrete breakwater seawall, and distant white cape lighthouse under dramatic summer cumulus clouds, no people, no text, no watermark — [LIGHTING]`
- **Gợi ý chuyển động Video Loop 4K:** Mặt biển lấp lánh sóng lăn tăn, mây mùa hè trôi chậm, hoa cẩm tú cầu/cỏ ven tường lay gió biển, riêng bản `night` có tia sáng hải đăng quét vòng tròn đều đặn ở chân trời.

---

## 3. NHÓM B (P0) — 21 Ảnh & 21 Video Cảnh Độc Bản Cho 6 Dự Án Mẫu (`scn_seed_*`)

Hiện tại mọi cảnh trong cùng 1 dự án mẫu đều dùng chung 1 bối cảnh. Khi bạn gen đủ **21 cảnh độc bản theo đúng góc máy (`cameraNote`)** dưới đây, mỗi lần bấm chọn nhánh hội thoại trên trang chủ `lyra.host` và 6 showcase sẽ đổi sang **1 khung hình phim hoàn toàn mới**!

### Cấu trúc đường dẫn chuẩn:
```text
media/scenes/{sceneId}.webp    # Ảnh 4K (3840x2160)
media/scenes/{sceneId}.mp4     # Video motion loop 4K (6–8s, camera cực êm/tĩnh)
```

### Bảng đầy đủ 21 cảnh (khớp 100% `src/db/seed.ts`):

#### Dự án 1: *Vermilion Torii Oath* (`vermilion-torii-oath` — Visual Novel) *(Chạy trực tiếp trên Hero Trang chủ!)*
| Scene ID | Tên cảnh | Giờ / VFX | Góc máy & Bối cảnh chi tiết cần gen |
|---|---|---|---|
| `scn_seed_01_1` | The Thousandth Gate | `dusk` / `embers` | **Góc rộng 24mm hạ thấp** nhìn xuyên hành lang nghìn cổng Torii đỏ son lên bậc đá núi Inari trong sương hoàng hôn, lá phong đỏ rực và tàn lửa lồng đèn trôi xuống bậc thang. |
| `scn_seed_01_2` | Hall of Paper Seals | `night` / `starlight` | **Bên trong kho lưu trữ gỗ cổ của đền thờ ban đêm:** hàng trăm dải bùa giấy và cuộn thư mực chàm treo rủ như chuông gió, cửa sổ gỗ phía trên mở ra bầu trời sao xanh thẫm. |
| `scn_seed_01_3` | Ridge of Cinder Winds | `night` / `speedlines` | **Góc nghiêng động (diagonal kinetic):** sống núi đá cao ban đêm gió thổi căng dây cờ đền, đôi chuông sắt treo rung lên giữa màn gió lửa và thung lũng Kyoto mờ ánh đèn bên dưới. |
| `scn_seed_01_4` | First Light Over Higashiyama | `dawn` / `sakura` | **Góc máy nâng cao (crane lift)** vượt qua mái ngói đền cổ nhìn bao quát thung lũng Higashiyama Kyoto trong ánh bình minh trong trẻo, hàng nghìn đèn lồng sáng dịu, cánh hoa anh đào bay. |

#### Dự án 2: *Shibuya Rain Requiem* (`shibuya-rain-requiem` — Kinetic Storyboard)
| Scene ID | Tên cảnh | Giờ / VFX | Góc máy & Bối cảnh chi tiết cần gen |
|---|---|---|---|
| `scn_seed_02_1` | Cut 01: Scramble Crossing | `night` / `rain` | **Góc thấp 28mm** xuyên qua biển ô dù mờ ảo giữa ngã tư Shibuya mưa đêm tầm tã, ánh đèn xanh/đỏ/hổ phách phản chiếu loang lổ trên nhựa đường ướt. |
| `scn_seed_02_2` | Cut 02: Overhead Walkway | `night` / `speedlines` | **Góc nghiêng Dutch tilt** chạy dọc cầu đi bộ bằng thép ướt mưa bắc qua đại lộ đêm Shibuya, ánh đèn pha xe kéo vệt phía dưới, không khí rượt đuổi căng thẳng. |
| `scn_seed_02_3` | Cut 03: Alley Substation | `night` / `rain` | **Ống kính tele tĩnh:** con hẻm trạm biến áp công nghiệp Tokyo hẹp với ống dẫn cáp, cửa chớp kim loại và luồng hơi nước trắng cắt ngang tiền cảnh trong mưa đêm. |
| `scn_seed_02_4` | Cut 04: Dawn Uplink | `dawn` / `none` | **Sân thượng tòa nhà cao tầng sau cơn bão:** mây mưa tan dần để lộ đường chân trời Tokyo sáng rực ánh bình minh vàng hồng, ăng-ten tiếp sóng ướt sương phản sáng. |

#### Dự án 3: *Aether Compass Chronicles* (`aether-compass-chronicles` — World Atlas)
| Scene ID | Tên cảnh | Giờ / VFX | Góc máy & Bối cảnh chi tiết cần gen |
|---|---|---|---|
| `scn_seed_03_1` | The Brass Astrolabe Deck | `day` / `none` | **Toàn cảnh panoramic** boong mũi tàu bay *Halcyon-IV* với vòng thiên cầu đồng thau khổng lồ ở trung tâm, dây đồng sáng nắng, núi mây cumulus trắng muốt ở độ cao 12.000 feet. |
| `scn_seed_03_2` | Cumulus Spire Slipstream | `dusk` / `embers` | **Góc bám mạn trái tàu nhìn ngược về mái vòm phát sáng:** tàu bay lướt sát rặng cột mây hoàng hôn đỏ rực, tia lửa vàng hổ phách bay từ ống xả đuôi tàu. |
| `scn_seed_03_3` | Meridian Zenith Watch | `night` / `starlight` | **Góc nhìn từ bầu trời sao nghiêng xuống bàn la bàn đồng:** trên đỉnh biển mây đêm, dải Ngân Hà và chòm sao phản chiếu sắc nét trên mặt kính la bàn đồng sáng đèn. |

#### Dự án 4: *Last Train to Sakuragaoka* (`last-train-to-sakuragaoka` — Visual Novel)
| Scene ID | Tên cảnh | Giờ / VFX | Góc máy & Bối cảnh chi tiết cần gen |
|---|---|---|---|
| `scn_seed_04_1` | Platform Two in April | `dusk` / `sakura` | **Trung cảnh sân ga số 2 ga đồi Sakuragaoka lúc hoàng hôn tháng 4:** ghế gỗ, vạch vàng an toàn phủ cánh hoa anh đào, tàu 2 toa vừa trờ tới trong nắng cam. |
| `scn_seed_04_2` | Window Seat Sketchbook | `dusk` / `sakura` | **Bên trong toa tàu điện vắng:** ghế nỉ xanh, nắng hoàng hôn xiên thành từng vệt cam dài trên sàn tàu, bên ngoài cửa sổ là cột điện và đồi hoa anh đào lướt qua. |
| `scn_seed_04_3` | Crossing Gate Pause | `day` / `sakura` | **Nắng ban ngày trong trẻo (high-key):** thanh chắn tàu sọc vàng đen vừa nhấc lên, mở ra bậc thang đá dẫn lên triền đồi phủ rợp vòm hoa anh đào nở rộ. |
| `scn_seed_04_4` | Hilltop Overlook Promise | `dawn` / `sakura` | **Đỉnh đồi nhìn xuống toàn cảnh thung lũng bình minh:** đường ray uốn lượn như dải lụa bạc phía xa cùng đoàn tàu nhỏ lướt đi dưới ánh sáng đầu ngày. |

#### Dự án 5: *Codex of the Astral Archive* (`codex-of-the-astral-archive` — Character Codex)
| Scene ID | Tên cảnh | Giờ / VFX | Góc máy & Bối cảnh chi tiết cần gen |
|---|---|---|---|
| `scn_seed_05_1` | The Hanging Lamp Rotunda | `night` / `starlight` | **Khung hình đối xứng hoàn hảo:** đại sảnh vòm tròn thư viện thiên văn với chùm đèn astrolabe bằng đồng treo giữa vòm trần khắc chòm sao mùa đông. |
| `scn_seed_05_2` | Stacks of Forgotten Maps | `night` / `starlight` | **Hành lang kệ sách cao chót vót 3 tầng:** thang gỗ trượt bên kệ sồi xếp đầy tập bản đồ thiên văn bọc vải lanh, ánh đèn dầu ấm và bụi sao xanh lấp lánh. |
| `scn_seed_05_3` | The Sealed Seventh Folio | `dawn` / `none` | **Bàn đọc gỗ sồi dưới khung cửa sổ cao đón nắng bình minh:** cuốn cổ thư thiên văn bọc vải chàm mở khóa sáp, bút lông, la bàn đồng và tia nắng sớm sắc nét. |

#### Dự án 6: *Kamakura Saltwind Summer* (`kamakura-saltwind-summer` — Character Codex)
| Scene ID | Tên cảnh | Giờ / VFX | Góc máy & Bối cảnh chi tiết cần gen |
|---|---|---|---|
| `scn_seed_06_1` | Slope Above Yuigahama | `day` / `none` | **Nắng hè rực rỡ:** con dốc bậc đá Kamakura giữa hai bức tường vữa trắng, cẩm tú cầu xanh, mở ra dải biển Thái Bình Dương xanh ngọc vịnh Yuigahama ngay cuối dốc. |
| `scn_seed_06_2` | Seawall Tape Deck | `dusk` / `sakura` | **Giờ vàng ven đê chắn sóng:** lan can bê tông ven biển bắn bụi nước mát, ánh hoàng hôn rọi lên mặt biển lấp lánh và chiếc máy ghi âm cassette màu vàng đặt trên bờ tường. |
| `scn_seed_06_3` | Lighthouse Lantern Break | `night` / `starlight` | **Bờ đê đêm tĩnh lặng:** trời sao sắc nét trên biển tối, ngọn hải đăng phía mũi đất quét tia sáng ấm qua mặt nước tĩnh. |

---

## 4. NHÓM C (P0) — 15 Nhân Vật Mẫu × 5 Cảm Xúc = 75 Sprite Tách Nền + 15 Avatar Codex

> **Mẹo giữ đồng nhất khuôn mặt nhân vật (Character Consistency):**
> Với mỗi nhân vật, hãy gen **1 ảnh Character Reference Sheet** trước (gồm góc chính diện + 3/4 + bảng màu tóc/mắt/áo) → khóa nhân vật bằng **LoRA / IP-Adapter / Omni-Reference / Character Ref** → sau đó xuất đủ **5 cảm xúc** (`calm`, `determined`, `surprised`, `smiling`, `pensive`) trên **cùng 1 dáng đứng & 1 trang phục** → tách nền sạch thành PNG RGBA `2048 × 2560`.

### Cấu trúc đường dẫn chuẩn:
```text
media/characters/{characterId}/calm.png        # 2048x2560 transparent PNG (tachie)
media/characters/{characterId}/determined.png  # 2048x2560 transparent PNG
media/characters/{characterId}/surprised.png   # 2048x2560 transparent PNG
media/characters/{characterId}/smiling.png     # 2048x2560 transparent PNG
media/characters/{characterId}/pensive.png     # 2048x2560 transparent PNG
media/characters/{characterId}/avatar.webp     # 1024x1024 (1:1) chân dung Codex có nền nhẹ
# (Tùy chọn Siêu VIP - Live2D / Video Idle Loop có nền trong suốt VP9 Alpha)
media/characters/{characterId}/idle_calm.webm  # 4–6s nháy mắt, thở nhẹ, tóc bay nhẹ
```

### Danh sách chi tiết toàn bộ 15 Nhân vật (khớp 100% `src/db/seed.ts`):

> **Ghi chú độ ưu tiên:** Cột **Cảm xúc đang xuất hiện trên sân khấu** là các biểu cảm *bắt buộc có ngay đợt đầu* (chỉ 21 sprite là đủ chạy sống toàn bộ 21 cảnh); làm đủ 5 biểu cảm/nhân vật = 75 sprite để user đổi cảm xúc tự do trong Studio.

| ID | Tên & Tiếng Nhật | Dự án | Thiết kế ngoại hình chuẩn (Tóc / Mắt / Trang phục / Phụ kiện) | Cảm xúc xuất hiện trong cảnh (Ưu tiên) |
|---|---|---|---|---|
| `chr_seed_01_1` | **Ren Kurosawa** (黒澤 蓮) — *Lantern Keeper* | Vermilion Torii Oath | Nam trẻ; tóc `short_spiky` đen xanh `#1d2230`; mắt đỏ son `#c50516`; áo `shrine` haori đỏ son `#c50516` + cổ áo trắng + dây tết vàng; cầm hoặc đeo đèn lồng cáo bằng đồng. | `determined` |
| `chr_seed_01_2` | **Aoi Mizuki** (水月 葵) — *Voice of the Bell* | Vermilion Torii Oath | Nữ trẻ; tóc `long_flowing` đen chàm `#1b2845`; mắt xanh biển sâu `#3a6ea5`; trang phục `shrine` miko/haori xanh chàm `#154d8c` phối trắng; mang theo bùa giấy & chuông nhỏ. | `calm`, `pensive`, `smiling` |
| `chr_seed_01_3` | **Tetsu Inari** (稲荷 徹) — *Iron Fox Envoy* | Vermilion Torii Oath | Nam; tóc `ponytail` buộc cao nâu hạt dẻ `#4b2e2b`; mắt hổ phách `#b86b2a`; áo `shrine` haori màu đồng/hổ phách `#b86b2a`; đeo đôi chuông sắt cổ. | `pensive`, `surprised` |
| `chr_seed_02_1` | **Kaito Fujimoto** (藤本 海斗) — *Signal Runner* | Shibuya Rain Requiem | Nam; tóc `short_spiky` than chì `#222733`; mắt xanh thép `#2e6f95`; áo khoác `cyber_coat` cổ cao đen xám viền xanh dương `#154d8c`, tai nghe liên lạc, hộp quang học đeo chéo. | `determined`, `smiling` |
| `chr_seed_02_2` | **Sora Tachibana** (橘 空) — *Relay Architect* | Shibuya Rain Requiem | Nữ; tóc `bob_cut` xanh đá đậm `#2a3448`; mắt đỏ sắc `#c50516`; áo khoác `cyber_coat` kỹ thuật viền đỏ son `#c50516`, kính/tai nghe điều phối chiến thuật. | `calm`, `surprised` |
| `chr_seed_02_3` | **Kenji Oda** (織田 健二) — *Crossing Inspector* | Shibuya Rain Requiem | Nam trưởng thành chững chạc; tóc `ponytail` xám than `#363b47`; mắt nâu đồng `#8c6239`; áo măng tô `cyber_coat` thanh tra viền xanh xám `#52658c`. | `pensive` |
| `chr_seed_03_1` | **Haru Aoyama** (青山 晴) — *Cloud Navigator* | Aether Compass Chronicles | Nữ/Phi công trưởng; tóc `ponytail` nâu gỗ `#4a3222`; mắt xanh ngọc lam `#2d6a7a`; áo khoác phi công `aviator` cổ lông cừu, khăn quàng màu đồng `#b86b2a`, kính bảo hộ đồng đeo cổ. | `smiling`, `calm` |
| `chr_seed_03_2` | **Yuki Hoshino** (星野 雪) — *Astrolabe Machinist* | Aether Compass Chronicles | Nữ kỹ sư; tóc `twin_tails` vàng mật ong `#c9883b` buộc ruy băng xanh; mắt xanh lam `#3a5f8a`; áo `aviator` kỹ sư với khăn/dây đai xanh `#154d8c`, sổ ghi chép thiên văn. | `surprised`, `determined` |
| `chr_seed_04_1` | **Minato Hayakawa** (早川 湊) — *Film Club Archivist* | Last Train to Sakuragaoka | Nam sinh lớp 12; tóc `ponytail` thấp xanh đen `#232836`; mắt xanh xám `#485b7c`; đồng phục `academy` blazer xanh than + cà vạt xanh `#3a5178`; ôm sổ phác thảo / máy quay 8mm. | `pensive`, `calm` |
| `chr_seed_04_2` | **Mei Sakurai** (桜井 芽衣) — *Spring Conductor* | Last Train to Sakuragaoka | Nữ sinh lớp 12; tóc `long_flowing` nâu mận `#3b242c`; mắt hồng anh đào `#b34766`; đồng phục `academy` blazer + nơ cổ hồng anh đào `#c44d6b`; cầm phong thư tốt nghiệp. | `smiling`, `surprised` |
| `chr_seed_05_1` | **Rina Tsukishima** (月島 莉奈) — *Index Keeper* | Codex of the Astral Archive | Nữ thủ thư trưởng; tóc `long_flowing` xanh đêm `#1e2742`; mắt xanh tím sao `#4c659e`; đồng phục học viện `academy` tông xanh thiên văn `#3d4c7a` + ghim đồng. | `calm` |
| `chr_seed_05_2` | **Nagi Morita** (森田 凪) — *Whisper Restorer* | Codex of the Astral Archive | Nữ phục chế cổ thư; tóc `twin_tails` tím khói `#473652`; mắt xanh ngọc bích `#2d7a73`; trang phục `academy` viền xanh ngọc `#2d6a7a`, chỉ bạc & kính lúp cổ. | `surprised` |
| `chr_seed_05_3` | **Shinji Kuze** (久世 慎二) — *Curator of Omissions* | Codex of the Astral Archive | Nam học giả; tóc `ponytail` xám đá `#343a46`; mắt hổ phách trầm `#9c662f`; áo `streetwear` nhiều lớp tối giản phối màu đồng ấm `#9c662f`. | `pensive`, `determined` |
| `chr_seed_06_1` | **Hinako Shimizu** (清水 日向子) — *Tide Sketcher* | Kamakura Saltwind Summer | Nữ họa sĩ trẻ; tóc `bob_cut` nâu espresso `#3a2d28`; mắt xanh biển `#2d6a7a`; trang phục mùa hè `streetwear` áo khoác nhẹ xanh biển `#2d6a7a` + áo thun trắng, kẹp cọ vẽ màu nước. | `smiling` |
| `chr_seed_06_2` | **Daiki Watanabe** (渡辺 大樹) — *Seawall Cyclist* | Kamakura Saltwind Summer | Nam trẻ yêu âm thanh; tóc `short_spiky` đen khói `#242933`; mắt nâu đất `#5c4a38`; áo khoác `streetwear` phối cam hoàng hôn `#c95b2b`, tai nghe đeo cổ & máy thu cassette vàng. | `calm` |

### Prompt mẫu cho Sprite Tách Nền (nhân bản cho từng nhân vật):
> `High-budget Japanese anime character sprite (tachie), Kyoto Animation and Ufotable cel-shaded illustration style, waist-up / thigh-up three-quarter portrait facing slightly forward, [MÔ TẢ TÓC + MẮT + TRANG PHỤC + PHỤ KIỆN TỪ BẢNG TRÊN], expression: [calm / determined / surprised / smiling / pensive], crisp dark ink lineart, clean two-tone cel shading, detailed luminous anime eyes, isolated on pure solid flat chroma-green or pure white background for clean alpha cutout, no background scenery, no shadow cast on floor, no text, no watermark, 2048x2560 vertical 4:5`

---

## 5. NHÓM D (P1) — Poster Key Visual, Hero Showreel 4K, 4 Format & Social OG

Những tài nguyên này giúp **ấn tượng đầu tiên** trên trang chủ `/`, trang `/explore`, và khi chia sẻ link `https://lyra.host/s/<slug>` lên Facebook / X / Discord / Telegram đạt chuẩn thương mại AAA.

### D1. 6 Poster Key Visual cho 6 Dự án mẫu (dùng cho `ShowcaseCard` ở `/` và `/explore`)
- **Độ phân giải:** `3840 × 2160` (16:9) `.webp` + *(tùy chọn)* **Video cinemagraph loop 4K 5–6s** `.mp4` khi hover!
- **Khác biệt so với Nhóm A:** Là ảnh **Key Visual có cả nhân vật chính hòa vào khung cảnh** (như poster anime Netflix/Crunchyroll), **KHÔNG có chữ/logo đè lên**.
- **Đường dẫn:**
  - `media/covers/vermilion-torii-oath.{webp,mp4}` — Ren cầm đèn lồng cáo & Aoi dưới hành lang cổng Torii đỏ hoàng hôn rực lửa.
  - `media/covers/shibuya-rain-requiem.{webp,mp4}` — Kaito chạy xuyên mưa đêm Shibuya, Sora hiện bóng mờ bên trên cầu vượt ánh đèn phản chiếu.
  - `media/covers/aether-compass-chronicles.{webp,mp4}` — Haru & Yuki trên boong tàu bay *Halcyon-IV* với vòng đồng astrolabe trước biển mây khổng lồ.
  - `media/covers/last-train-to-sakuragaoka.{webp,mp4}` — Minato & Mei đứng cạnh chắn tàu mùa xuân hoa anh đào bay rợp trời hoàng hôn.
  - `media/covers/codex-of-the-astral-archive.{webp,mp4}` — Rina, Nagi & Shinji dưới vòm thư viện sao lấp lánh ánh đèn đồng.
  - `media/covers/kamakura-saltwind-summer.{webp,mp4}` — Hinako cầm sổ vẽ & Daiki dắt xe đạp trên dốc bậc thang Kamakura nhìn thẳng ra biển xanh mùa hè.

### D2. Landing Page Hero Showreel & 4 Studio Formats Showcase
- **Hero Cinematic Showreel 4K (`media/marketing/hero-reel.{mp4,webp}`):** Video montage 4K không tiếng dài **15–20 giây** cắt mượt qua 6 thế giới anime (mỗi thế giới ~2.5s với chuyển cảnh ánh sáng tự nhiên), dùng làm chế độ Trailer/Preview cực mãn nhãn ngoài trang chủ.
- **4 Format Visual Cards (`1920 × 1080` hoặc `3840 × 2160`, ảnh + video loop ngắn 4s):**
  - `media/marketing/format-visual_novel.{webp,mp4}` — Minh họa cảnh Visual Novel phân nhánh cảm xúc tại đền Kyoto.
  - `media/marketing/format-character_codex.{webp,mp4}` — Minh họa bảng hồ sơ nhân vật anime đa góc nhìn trên bàn vẽ ánh sáng (anime keyframe light-table).
  - `media/marketing/format-storyboard.{webp,mp4}` — Minh họa chuỗi khung hình cắt cảnh hành động mưa đêm Shibuya sắc nét.
  - `media/marketing/format-world_atlas.{webp,mp4}` — Minh họa bản đồ thế giới tàu bay mây trời & kiến trúc cổ điển.

### D3. Social OpenGraph (OG) Art Plates (`2400 × 1260` → export `1200 × 630`)
- `media/og/lyra-default-og.png` — Banner chia sẻ mặc định của toàn site `https://lyra.host` (ghép nghệ thuật 3 thế giới nổi bật Kyoto + Shibuya + Skyship, vùng tối sạch bên trái cho tiêu đề `lyra.host`).
- `media/og/{slug}.webp` (6 ảnh tương ứng 6 dự án mẫu) — Tối nhẹ 35% phía dưới để `/s/[slug]/og` đặt tiêu đề & badge sắc nét.

---

## 6. NHÓM E (P1) — 5 Lớp VFX / Khí Quyển Điện Ảnh 4K (Thay CSS Dots)

Thay thế các chấm/đường CSS đơn giản trong `src/components/anime/AtmosphereOverlay.tsx`.

### Đường dẫn chuẩn:
```text
media/atmosphere/{atmosphere}.webm          # 4K VP9 có kênh Alpha trong suốt (seamless loop 8–12s)
media/atmosphere/{atmosphere}_screen.mp4    # 4K H.264 nền đen #000000 (dùng CSS mix-blend-mode: screen)
media/atmosphere/{atmosphere}_static.png    # 4K PNG alpha tĩnh (fallback cho prefers-reduced-motion)
```

| Mã `atmosphere` | Mô tả hiệu ứng 4K cần gen |
|---|---|
| `sakura` | Cánh hoa anh đào hồng phấn kích thước đa tầng (tiền cảnh mờ bokeh + trung cảnh sắc nét) bay chéo tự nhiên từ trên-trái xuống dưới-phải, xoay 3D nhẹ nhàng. |
| `rain` | Mưa anime xiên chéo sắc nét nhiều lớp chiều sâu + vệt sáng phản xạ mỏng + hạt bụi sương lơ lửng (phong cách *Garden of Words*). |
| `speedlines` | Các vệt tốc độ hành động manga/anime tập trung hướng vào viền khung (giữ trống 65% vùng trung tâm để không che mặt nhân vật), nhấp nháy nhịp 12fps chuẩn hoạt hình Nhật. |
| `embers` | Tàn lửa đèn lồng đỏ cam và đốm sáng vàng hổ phách bay chầm chậm từ đáy lên đỉnh, có độ sâu trường ảnh (bokeh tròn mềm). |
| `starlight` | Các hạt bụi sao và tia lấp lánh 4 cánh ánh xanh bạc/vàng nhạt bồng bềnh chậm rãi phía nửa trên khung hình. |

---

## 7. NHÓM F (P2) — Bộ Preset Nhân Vật Chung Cho Studio (Khi User Tự Tạo Mới)

Trong Studio, người dùng có thể tự phối nhân vật mới bằng 2 bộ lọc:
- **5 trang phục (`OUTFIT_STYLES`):** `academy`, `shrine`, `cyber_coat`, `aviator`, `streetwear`
- **5 kiểu tóc (`HAIR_STYLES`):** `short_spiky`, `long_flowing`, `bob_cut`, `twin_tails`, `ponytail`
- **5 cảm xúc (`EMOTIONS`):** `calm`, `determined`, `surprised`, `smiling`, `pensive`

### Đường dẫn chuẩn:
```text
media/presets/characters/{outfitStyle}_{hairStyle}/{emotion}.png  # 2048x2560 transparent PNG
media/presets/characters/{outfitStyle}_{hairStyle}/avatar.webp    # 1024x1024 square
```
- **Gói tiêu chuẩn (khuyên làm trước — 10 tổ hợp đẹp nhất × 5 cảm xúc = 50 sprite):**
  1. `shrine_short_spiky`
  2. `shrine_long_flowing`
  3. `cyber_coat_short_spiky`
  4. `cyber_coat_bob_cut`
  5. `aviator_ponytail`
  6. `aviator_twin_tails`
  7. `academy_long_flowing`
  8. `academy_ponytail`
  9. `streetwear_bob_cut`
  10. `streetwear_short_spiky`
- **Gói đầy đủ (Full Matrix — 25 tổ hợp × 5 cảm xúc = 125 sprite):** Bao phủ toàn bộ 5×5 tổ hợp trang phục × kiểu tóc.

---

## 8. NHÓM G (P2) — Hồ Sơ Creator, Avatar Preset & Nhận Diện Thương Hiệu

### G1. 2 Creator Mẫu (`/u/akira` và `/u/hana`)
- `media/creators/akira/avatar.webp` (`1024 × 1024`) — Chân dung anime stylized của đạo diễn hoạt hình Tokyo (Akira Takahashi, tông đỏ son `vermilion`).
- `media/creators/akira/banner.{webp,mp4}` (`3840 × 1200`) — Bàn vẽ đạo diễn hoạt hình Nhật đêm Tokyo với storyboard, đèn bàn ấm và cửa sổ nhìn ra phố đèn.
- `media/creators/hana/avatar.webp` (`1024 × 1024`) — Chân dung anime stylized nữ họa sĩ nhân vật (Hana Sato, tông xanh chàm `aizome`).
- `media/creators/hana/banner.{webp,mp4}` (`3840 × 1200`) — Góc xưởng vẽ ven biển ngập nắng với bản thảo nhân vật, màu nước và cửa sổ nhìn ra biển xanh.

### G2. 5 Avatar Preset Cho Trang `/settings` (khớp `AVATAR_PALETTES` trong `src/lib/types.ts`)
- `media/avatars/preset_vermilion.webp` (`1024 × 1024`) — Biểu tượng/chân dung creator tông đỏ son `#c50516`
- `media/avatars/preset_aizome.webp` (`1024 × 1024`) — Tông xanh chàm `#154d8c`
- `media/avatars/preset_jade.webp` (`1024 × 1024`) — Tông xanh ngọc `#246b7d`
- `media/avatars/preset_amber.webp` (`1024 × 1024`) — Tông hổ phách `#b86b2a`
- `media/avatars/preset_slate.webp` (`1024 × 1024`) — Tông xám đá thanh lịch `#343a46`

### G3. Bộ Brand Icons (`src/app/` & `public/`)
- `public/brand/lyra-mark-1024.png` (`1024 × 1024`, transparent) — Logo mark Lyra sắc nét phong cách con dấu biên tập Nhật (*hanko / cel frame*).
- `public/brand/apple-touch-icon.png` (`180 × 180`)
- `public/brand/icon-512.png` (`512 × 512`)

---

## 9. Quy trình Lưu trữ, Nén & Tích hợp lên `lyra.host` (Không làm nặng Git!)

> **CẢNH BÁO QUAN TRỌNG:** Tuyệt đối **KHÔNG push hàng GB ảnh 4K PNG và video 4K MP4 trực tiếp vào Git repo** (GitHub giới hạn 100 MB/file và làm chậm clone/build).

### Cách triển khai chuẩn Production (Cloudflare R2 — Miễn phí băng thông Egress):
1. **Bật Cloudflare R2** trên Cloudflare Dashboard và tạo bucket `lyra-host-media`.
2. **Gắn Custom Domain cho R2 bucket:** `https://cdn.lyra.host` (tự động có Cloudflare CDN cache toàn cầu + `Cache-Control: public, max-age=31536000, immutable`).
3. **Upload toàn bộ cây thư mục `media/...`** theo đúng cấu trúc ở các mục trên vào bucket `lyra-host-media` (dùng `rclone` hoặc `wrangler r2 object put`).
4. **Thêm 1 biến môi trường** trên Worker:
   ```bash
   NEXT_PUBLIC_MEDIA_CDN_URL=https://cdn.lyra.host
   ```
5. Khi bạn gen & upload xong (dù chỉ mới xong Nhóm A trước), chỉ cần báo mình — mình sẽ nối `AnimeStage.tsx`, `CharacterAvatar.tsx`, `ShowcaseCard.tsx`, `AtmosphereOverlay.tsx` và `og/route.ts` để **ưu tiên load ảnh/video 4K từ `cdn.lyra.host`** (tự động fallback về SVG nếu file nào chưa upload, không bao giờ gãy ảnh!).

### Script FFmpeg mẫu tối ưu Video 4K Loop & WebP giữ chất lượng cao nhất:
```bash
# 1. Nén video 4K H.264 siêu nét cho web (không âm thanh, faststart tải tức thì)
ffmpeg -i input_4k.mov -an -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p \
  -movflags +faststart -vf "scale=3840:2160:flags=lanczos" output_4k.mp4

# 2. Bản 1080p nhẹ cho mobile / thẻ card (tùy chọn)
ffmpeg -i input_4k.mov -an -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p \
  -movflags +faststart -vf "scale=1920:1080:flags=lanczos" output_1080p.mp4

# 3. Xuất poster frame 4K WebP từ khung hình đầu tiên của video
ffmpeg -i output_4k.mp4 -vframes 1 -c:v libwebp -quality 88 -compression_level 6 output_4k.webp

# 4. Nén Video VFX / Sprite Idle có kênh trong suốt (VP9 Alpha WebM)
ffmpeg -i input_alpha.mov -an -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 22 \
  -auto-alt-ref 0 output_alpha.webm
```

---

## 10. Checklist Theo Dõi Tiến Độ Gen Tài Nguyên

- [ ] **Wave 1 (P0 — Làm đẹp toàn web ngay lập tức):**
  - [ ] 6 ảnh `dusk/day/night` chủ đạo của 6 World Packs (`kyoto_shrine/dusk`, `shibuya_rain/night`, `skyship_observatory/day`, `sakura_rail/dusk`, `astral_library/night`, `coastal_hilltown/day`) + 6 video loop 4K
  - [ ] 18 ảnh + 18 video các khung giờ còn lại của 6 World Packs (hoàn tất đủ 24/24)
  - [ ] 6 Poster Key Visual bìa cho 6 dự án mẫu (`media/covers/*.{webp,mp4}`)
- [ ] **Wave 2 (P0 — Nhân vật & 21 Cảnh phim độc bản):**
  - [ ] 15 Avatar Codex 1:1 (`media/characters/*/avatar.webp`)
  - [ ] 21 Sprite tách nền cảm xúc chính (đủ chạy sống toàn bộ 21 cảnh) → mở rộng đủ **75 Sprite** (15 nhân vật × 5 cảm xúc)
  - [ ] 21 Ảnh 4K + 21 Video motion loop độc bản cho 21 cảnh (`media/scenes/scn_seed_*.{webp,mp4}`)
- [ ] **Wave 3 (P1–P2 — Hoàn thiện chuẩn Studio AAA):**
  - [ ] 5 Video VFX Overlay 4K (`sakura`, `rain`, `speedlines`, `embers`, `starlight`)
  - [ ] 1 Video Hero Showreel 4K + 4 Format Visuals + 7 Social OG Plates
  - [ ] 50–125 Sprite Preset cho bộ tạo nhân vật Studio (`media/presets/characters/...`)
  - [ ] 2 Creator Banner & Avatar (`@akira`, `@hana`) + 5 Avatar Preset + Brand Icons
- [ ] **Upload lên Cloudflare R2 (`cdn.lyra.host`) & Bật tích hợp vào code `lyra.host`.**
