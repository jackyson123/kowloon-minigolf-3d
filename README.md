# 九龍天台・霓虹高爾夫 3D · Kowloon Rooftop Mini-Golf 3D ⛳🌆

黃昏九龍，霓虹招牌逐個著燈，九個港式天台球洞等你一桿入洞。  
**一拖即打**：按住白色高爾夫波（或畫面任何位置）向後拉，放手就推桿；拖嘅時候會即時顯示**真實物理預測嘅發光點線彈道**，反彈幾次都睇得一清二楚。

A cel-shaded 3D rooftop mini-golf diorama set above a Kowloon tenement skyline at dusk — nine Hong Kong rooftop holes (air-conditioner bounce walls, a cross-building wooden footbridge, a slope + boost pad, rotating extractor fans, a flooded water-tank lagoon and more), with drag-to-putt slingshot aiming and a live predicted bounce trajectory drawn from the same deterministic physics that moves the ball.

| Live | Repo |
| --- | --- |
| **https://kowloon-minigolf-3d.vercel.app** | **https://github.com/jackyson123/kowloon-minigolf-3d** |

![Kowloon Rooftop Mini-Golf 3D](public/og.png)

---

## 點樣玩 · How to Play

| 動作 | 桌面 | 手機／觸控 |
| --- | --- | --- |
| **推桿（一拖即打）** | 喺白色波（或場上任何位置）按住左鍵，**向後拉**再放手；拉得越遠越大力 | 手指按住畫面（或右下角橙色 **SWING** 掣）向後拉，放手推桿 |
| **取消今次推桿** | 拉返極短距離放手、或者拖返原位、或者按 `Esc` | 拉返極短距離放手 |
| **睇波會點行** | 拖住嗰陣會顯示發光點線：白點由波出發、到撞牆／障礙會轉向、終點用圓圈標示（綠色＝入洞、紅色＝出界） | 同左 |
| **轉視角** | 按住右鍵／`Shift`＋拖、或者左下角方向盤、或者 `← → ↑ ↓` | 左下角方向盤；兩指同時拖都可以 |
| **縮放** | 滑鼠滾輪 | — |
| **重設視角** | 方向盤中間掣、或者 `R` | 方向盤中間掣 |
| **成績表／跳洞** | 右上角「成績表」、或者 `C`；成績表每行可以撳「打呢洞」即時跳去任何一洞 | 右上角「成績表」 |
| **靜音** | 右上角喇叭掣、或者 `M` | 右上角喇叭掣 |

> 手感提示：力度計（右下角弧型儀）會即時顯示 %；橙色 SWING 掣顯示「放手推桿」／「放手取消」。入洞後會自動跳去下一洞，打晒九洞就有總排名同星數。

---

## 九洞一覽 · The Nine Rooftop Holes

| # | 洞名 | Hole | Par | 特色 · Mechanic |
| --- | --- | --- | --- | --- |
| 1 | 天台熱身 | Rooftop Warm-up | 2 | 矮牆一字分左右，兜過牆尾搵旗袋；右邊冷氣機反彈牆試手感 |
| 2 | 冷氣機反彈牆 | AC Bounce Alley | 3 | 高彈力冷氣機位（恢復係數 1.06）反彈入中廊，再兜過隔牆入左邊旗袋 |
| 3 | 晾衫竹陣 | Drying-Rack Slalom | 3 | 五支晾衫竹樽陣左穿右插，撞到會彈開；左右冷氣機位可以借力 |
| 4 | 跨樓木橋 | Footbridge Crossing | 3 | 兩座天台用窄木橋連接；木橋摩擦力低、滾動有木板聲，左邊欄杆有缺口跌落街 |
| 5 | 斜渠加速帶 | Boost Drain | 3 | 右邊斜台（加速向量 −x）將波拉向左；踩中發光箭嘴加速帶以 15.5 單位／秒衝上左邊旗袋 |
| 6 | 抽氣扇迷宮 | Extractor Fan Maze | 4 | 兩把旋轉大抽氣扇（3 葉）擋住左右通道，俾扇葉掃到會飛出界；頂部冷氣機反彈牆 |
| 7 | 水塔浮島 | Water Tank Lagoon | 3 | 中間係水塔水池（跌落去罰一桿），只有一條窄木板橋過對面 |
| 8 | 霓虹彈板 | Neon Bumper Board | 4 | 中央霓虹台、三粒發光彈珠、抽氣扇、斜角加速帶同反彈牆大雜燴 |
| 9 | 九龍之巔 | Kowloon Summit | 4 | 終極一洞：木橋加速帶飛去隔籬座樓，避開抽氣扇同斜台，旗袋喺左上角 |

**總標準桿 · Total Par: 29**

每洞都會儲存**最佳桿數**同**星星**（3★ 低於標準桿、2★ 標準桿、1★ 柏忌、0★ 雙柏忌或以上），打晒九洞會計總桿數、對標準桿同排名（天台球王 → 新手上路），全部記喺瀏覽器 `localStorage`。

---

## 核心特色 · Features

- **一拖即打 · Drag-to-aim & putt**：由波或者畫面任何位置向後拉，方向同力度實時計；實時預測彈道（`simulateShot`）用同一個物理引擎行一次，所以「假設路線」同真係打出嚟嘅路線一致。拖返原位或拉太短會取消，唔會罰桿。
- **真正嘅 2.5D 物理引擎**（`src/lib/game/physics.ts`）：自寫、零外部物理庫、完全決定性（fixed timestep 1/180 秒、每 frame 做 sub-stepping，最多 16 步）。速度上限 24 單位／秒都唔會穿牆（每步移動 < 0.14 單位，遠細過波半徑 0.32）。
  - 牆：線段變成膠囊體（capsule），三個 pass 鬆弛解算角落；每種牆有自己嘅恢復係數——矮牆 parapet 0.82、磚牆 0.78、木欄 0.86、霓虹板 0.92、**冷氣機反彈牆 ac 1.06**（回彈仲快過入射）。
  - 斜台：區域常數加速向量（−x）；加速帶：進入時沿箭嘴方向補速（只會觸發一次，直到個波離開塊板）。
  - 旋轉抽氣扇：扇葉係**會移動嘅膠囊碰撞體**，碰撞時用相對速度（`v_blade = ω × r`）反彈，所以扇葉會「掃」走個波；角度由物理時鐘 `t` 決定，唔同時間打會遇到唔同相位。
  - 圓形障礙（晾衫竹樽陣、霓虹彈珠）：膠囊／圓圈反彈加切向阻尼。
  - 旗袋：漏斗形引力 + 速度門檻（≤ 9 單位／秒先入洞，太快會「飛過龍」lip out）。
  - 出界：跌落樓下（void）或者跌落水池（water）會自動重置去**上一個安全位置**（慢慢滾過安全區時會一路更新），罰一桿 +1，然後繼續，唔會卡死。
  - 木橋面摩擦力 1.7（低過草地 2.9），滾動時有連續木板滾動聲。
- **九洞各自唔同地形**：反彈牆、斜台、加速帶、跨樓木橋、旋轉扇葉、水池／天井出界、圓形障礙、霓虹彈板，全部羅列喺上表。
- **夸張卡通渲染 · Cel-shaded diorama**：Three.js `MeshToonMaterial` 四段色階 + 背面放大黑色描邊（inverted hull outline），黃昏紫橙天空 shader、太陽餘暉、雲層、十幾座九龍唐樓天際線＋水缸天線、霓虹直招牌（海味乾貨、大押、麻雀館、桑拿浴室… 全部用 canvas 即時繪製，冇任何圖片檔）、天台水缸、晾衫架、樓梯屋、冷氣機、紅膠凳、衛星天線。
- **沉浸細節**：旗仔會飄、水波紋會流、加速帶箭嘴會衝、霓虹招牌會閃、抽氣扇轉動、旗袋有光暈、入洞有彩紙慶祝、推桿有發光軌跡。
- **全合成 Web Audio 音效**（`src/lib/scene/audio.ts`）：推桿「tok」、矮牆／冷氣機金屬反彈、木橋滾動、風扇掃過、加速帶「zin」、水池「噗通」、出界下墜、入洞「窿」+ 依成績而變嘅勝利號角，全部由 Web Audio API 即時合成，冇音檔；可即時靜音並記住設定。
- **成績表同重玩**：九洞桿數、每洞標籤（一桿入洞／老鷹球／小鳥球／標準桿／柏忌／雙柏忌）、星數、最佳桿數、總桿數對標準桿、排名；可以即時跳去任何一洞、由頭重玩 9 洞；最佳總桿同每洞星星永久保存。
- **手機、平板、桌面都啱**：`1440×900`、`980×1400`（手機 Chrome 電腦模式）、`390×844` 都零橫向溢出；`touch-action: none`；相機自動按畫面比例 fit 成個球場；安全區（safe-area）內邊距；底部方向盤同 SWING 掣都夠大撳。
- **效能**：共享材質／幾何、`mergeStatic` 將靜態物件合併（每洞 ~120–160 draw calls、~2 萬三角形）、所有 VFX 都係 object pool、換洞會 dispose 舊幾何、`webglcontextlost/restored` 會重建後處理並重推所有材質。

---

## 技術架構 · Tech Stack

- **Next.js 15** (App Router, static prerender) + **React 19** + **TypeScript 5.9** (strict)
- **Three.js 0.187** — WebGLRenderer (ACES tone mapping)、EffectComposer + UnrealBloomPass + OutputPass（高畫質模式）、PCF 陰影
- **Tailwind CSS 4** (`@import "tailwindcss"`) + 自寫 design-token CSS（霓虹 HUD、玻璃擬態面板、響應式）
- **自寫物理引擎**（物理同 Three.js 完全解耦，可以喺 Node 入面單元測試）
- **Vitest 5** 單元測試 + **Playwright** E2E 測試（三個 viewport）

### 目錄結構

```
src/
  app/                 layout (metadata, fonts), page, globals.css, icon.svg
  components/          GameShell (輸入、事件、modals)、Hud、PowerGauge、Scorecard、icons
  lib/
    game/
      types.ts         球洞資料型別
      geometry.ts      rectPoly / pointInPoly / closestOnSegment / wall helpers
      holes.ts         九洞定義（地板、牆、斜台、加速帶、障礙、風扇、水池、參考解法）
      physics.ts       stepSim、simulateShot、runShots、fanBlades、isSafeSpot
      scoring.ts       桿數標籤、星數、排名、進度合併
      storage.ts       localStorage 讀寫＋清洗
      engine.ts        MiniGolfEngine：固定步長 loop、拖桿輸入、相機、計分流程、音效觸發
    scene/
      world.ts         MiniGolfWorld：renderer、相機 fit/orbit、燈光、bloom、post
      holeView.ts      由 HoleDef 砌出 3D 球洞（地板、天台、建築、水池、牆、加速帶、斜台、道具）
      skyline.ts       黃昏天空 dome、雲、太陽、九龍天際線＋霓虹招牌
      props.ts         水缸、冷氣機、天線、晾衫架、樓梯屋、竹竿、彈珠、抽氣扇、旗袋
      materials.ts     共享材質庫、neon/toon 快取
      textures.ts      全部程序化 canvas 貼圖（草地、木板、磚、外牆、招牌、水、加速帶、斜坡…）
      fx.ts            波、預測點線、軌跡、彩紙
      audio.ts         Web Audio 合成音效
      merge.ts         靜態 mesh 合併
tests/                 vitest：physics、scoring、holes/storage、solutions（含 SOLVE=1 自動解洞器）
e2e/                   playwright：boot、gameplay、stability
scripts/               shoot.mjs（本機截圖）、probe.mjs、tour.mjs、aimshot.mjs
```

### 物理常數（`physics.ts`）

| 常數 | 值 | 意義 |
| --- | --- | --- |
| 波半徑 `BALL_R` | 0.32 | 世界單位 |
| 牆半厚 `WALL_HALF` | 0.18 | 碰撞最小距離 = 0.5 |
| 固定步長 `SIM_DT` | 1/180 s | 每 frame 累加，最多 16 步 |
| 推桿速度 | 4.6 – 19.5 | power 0..1 線性 |
| 速度上限 `SPEED_CAP` | 24 | 防止數值爆炸 |
| 草地／木橋摩擦 | 2.9 / 1.7 | 減速 u/s²（另有 0.012·v² 空氣阻力） |
| 入洞速度上限 `CAPTURE_SPEED` | 9.0 | 快過就 lip out |
| 旗袋漏斗引力 | 11.5 × (1 − d / 2.2r) | 旗袋附近輕微吸力 |
| 恢復係數 | parapet 0.82 · brick 0.78 · wood 0.86 · neon 0.92 · **ac 1.06** | 冷氣機反彈仲快 |
| 風扇葉半徑 | 0.22 | 用相對速度反彈 |

---

## 開發 · Development

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm run start      # serve production build
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
npm run test       # vitest（42 tests）
npm run test:e2e   # playwright（需要先 npm run build；三個 viewport）
```

- `?quality=low` 會關閉 bloom 同陰影（低階手機／CI 用）；預設 `high`。
- 測試用 debug hook：`window.__minigolf`（`getState / advance / goToHole / fire / placeBall / worldToScreen / ballScreen / ballVisualScreen / sceneStats`），只係用嚟做自動化驗證，唔會影響正常遊玩。`getState()` 回傳嘅 `visual.ball` 係真正畫出嚟嘅波 mesh 位置（同 `ball.visX/visZ`、足跡 `visual.trail`、滾動 `visual.spin` 一齊用嚟驗證打波後見到個波郁）。

### 自動解洞器 · Hole solver

`tests/solver.test.ts` 入面有個可選嘅暴力解洞器（`SOLVE=1 npx vitest run tests/solver.test.ts -t "searches every hole"`）：每個深度試 60 個角度 × 8 個力度，按位置去重後保留最接近旗袋嘅 18 個狀態，再用 ±擾動做穩健性微調。預設測試會用凍結咗喺 `holes.ts` 嘅 `solution` 逐洞證明「每洞都可以喺標準桿或以下入洞」。

### 測試覆蓋 · Test coverage

- **Vitest（42 個）**：牆反彈係數、冷氣機 >1 恢復、速度上限零穿牆、角落穩定、斜台加速、加速帶方向同單次觸發、木橋摩擦力、旗袋入洞／飛過龍、橋欄缺口出界、水池出界、木橋上「上一個安全位置」、風扇掃跌波＋決定性、預測同真打一致、9 洞定義（Par、Tee／旗袋淨空、機制齊全）、參考解法 ≤ Par、計分標籤／星／排名／進度合併、localStorage 讀寫同防呆清洗。
- **Playwright（21 × 3 viewport = 63）**：3D 畫面非空白、HUD 位置／無橫向溢出、真實滑鼠拖桿（瞄準狀態 → 放手 → 桿數 +1 → 個波移動）、**打波後渲染波 mesh 逐幀經過中間位置（唔會定格／瞬移）、足跡 wake＋滾動 spin 有生效、真 rAF 畫面逐格移動、CDP 觸控拖桿（畫布＋SWING 掣）都推得郁個波**、極短拖桿取消、SWING 掣拖桿、Esc 取消、兩種出界罰桿重置、成績表九行＋跳洞、入洞 banner＋自動下一洞、九洞全打完→完成畫面→新紀錄→再打一場、成績表重開、靜音持久化、視角轉向／重設、首次拖桿提示、兩個 cycle 換洞後 GPU 資源有界。

### 部署 · Deployment

- GitHub：`https://github.com/jackyson123/kowloon-minigolf-3d`（Public，MIT）
- Vercel：`https://kowloon-minigolf-3d.vercel.app`（`vercel.json` 設定 `framework: nextjs`、`regions: ["hkg1"]`；全靜態 client-side 遊戲，冇 API route）

---

## 已知限制 · Known limitations

- Headless SwiftShader 軟件渲染（CI／截圖）只有幾 fps，所以自動化測試主要用 `advance()` 推進決定性物理；真機 GPU 60fps 未喺呢度實測。
- 快啲嘅 9 洞全場大約 5–8 分鐘；本遊戲冇多人連線、冇排行榜後端，最佳成績只存喺本機瀏覽器。
- 風扇相位用每洞重新開始嘅物理時鐘（入洞或跳洞後重新計時），所以參考解法喺每洞開頭時刻一定成立。

## License

MIT © 2026 Jacky ([@jackyson123](https://github.com/jackyson123))
