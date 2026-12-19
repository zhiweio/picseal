# PICSEAL v2 全产品视觉体系、3D 光学动效与极致交互重构蓝图（Landing + Studio + Cinema 全量执行规范）

> 本文档为 PICSEAL v2 全站升级的**唯一权威工程与设计规范**，覆盖 **全局莱茵设计系统**、**Landing 3D 影像档案墙与交互图鉴**、**Studio 精密暗房工作台**、**Cinema 3D 光学放映厅** 四大板块。所有问题诊断、三维坐标、着色器公式、交互流与架构边界均基于当前代码库与真实渲染帧逐项核定。

## 1. 全站现状深度诊断（Root-Cause Visual & UX Audit）

通过对代码库（`art/`、`src/three/`、`src/components/`、`app/`）与实测截图（`docs/screenshots/landing*.png`、`studio.png`、`cinema.png`、`art/promo_render/*.png`）的交叉审查，定位出制约当前审美质感与用户体验的核心根因：

### 1.1 Landing 落地页与 3D 照片档案匣（`/`）
1. **物理空间倒置 Bug（照片浮在玻璃「外侧」）**：`src/three/wall/card.ts` 中 `CARD.depth = 0.14`（前盖板玻璃外表面在 `z = +0.070`），但 `PRINT.z` 被设为 `CARD.depth / 2 + 0.012 = +0.082`。照片贴在玻璃外面导致 `PICSEAL // DECRYPT` 磨砂转清澈（`roughness: 0.42 → 0.025`）只扫过四周空边框，**照片本体完全没有经历「隔着磨砂玻璃显影为清澈晶体」的光学折射、菲涅尔反射与内嵌装裱阴影台阶**。
2. **Blender 建模过于简陋且转角穿帮**：`art/build_photo_case.py` 仅用 6 个独立方块拼合，薄盖板（`0.045`）单独用了 `0.02` 大圆角变成肥皂枕头块；上/下/右边框内缩 `0.02` 而前后盖板外凸共面重叠，右上/右下角出现三层错位阶梯缺口，缺乏莱茵生命（RhineLab / Endfield）的 **45° CNC 精密斜切、内沉玻璃止口槽、博物馆级卡纸斜切沉台、书脊导轨槽与香槟金校准刻度**。
3. **IBL 环境光被二次覆写暴砍（暗夜灰闷塑料感元凶）**：`wall/scene.ts` `setTheme('night')` 刚设 `environmentIntensity = 0.68`、`key.intensity = 1.7`，紧接着 `selectionLighting.setTheme()`（`lighting.ts` 第 37–41 行）向同一 `ThemeTransition` 追加覆写将其暴砍至 `0.16` 和 `0.3`；加上平庸的 `RoomEnvironment` 白盒与 `glass.ts` 底部 `vec3(0.40, 0.30, 0.20)` 脏色乘积，导致整墙玻璃发灰发暗。
4. **下半屏空洞且名不副实**：`Landing.tsx` 仅 65 行，标题写着「输出模板 / 八种排印布局」，下方却一张模板实样都没有，也无法直接拖图进工作台。

### 1.2 Studio 工作台（`/studio`）
1. **空状态阻断体验**：从落地页点进 `/studio` 若手头没图，只看到简陋方框与三个按钮，**没有「一键载入内置相机样片卷」体验入口**，新用户无法立刻把玩调样。
2. **画布舞台（`Stage.tsx`）缺乏精密暗房质感与直觉操控**：
   - 对焦角标 `FocusCorners` 写死了固定宽高 `h-[calc(100vh-10rem)] w-[calc(72vw-2rem)]`，悬浮在半空，完全没有贴合照片真实边缘；
   - 舞台底色死板单一，摄影师在调白色横幅/黑色横幅水印时，无法切换舞台衬底明度（深黑暗房 / 18% 中性灰校准底 / 画廊纸白底）；
   - 缺少显式的光学缩放控制条（`FIT` / `1:1 100%` / `-` / `+`）；开启 `A/B` 对比时底部弹出浏览器原生 `<input type="range">`，不能直接在画布上拖拽分割线游标，也没有 `ORIGINAL / SEALED` 对照微标签，且缺少「按住空格键瞬时比对原片」的暗房高频快捷键。
3. **左侧胶片轨（`FilmStrip.tsx`）过于局促**：`76px` 宽配 `48×48` 裁切小方块，看不出照片原始横竖画幅，无帧序号（`001`），多图时缺少「接触印相表（Contact Sheet）网格总览抽屉」。
4. **右侧控制栏（`ControlColumn.tsx`）信息架构冗长低效**：5 个面板纵向堆叠成超长滚动条，每次改导出格式或点「下载当前 / 批量处理」都要滚到最底部；8 款模板挤在单列窄条里；大量使用未定制的原生 `<select>` 与 `16×16` 迷你色块，缺乏精密硬件阻尼感。
5. **批量运行面板（`RunPanel.tsx`）缺乏工业遥测视觉冲击力**：仅有单调的 2px 细线与文字列表，缺少多核吞吐遥测指标、逐帧状态矩阵灯阵（LED Matrix）与单张即刻下载快捷入口；底部 `Studio.tsx` 页脚（`h-9`）空荡浪费垂直空间。

### 1.3 Cinema 放映室（`/cinema`）
1. **3D 构图失衡与放映机严重过曝裁切（见 `docs/screenshots/cinema.png`）**：
   - 左下角 Eumig 放映机（`PROJECTOR_POS = (-3.8, -0.65, 1.4)`）顶部金属臂与前盘被 `hero`（`60*64`）+ `front`（`40`）强光**严重过曝成死白**，且机身左后半截与供片盘**被视口左下边缘硬生生截断**；
   - 画面右侧 35% 是一片死黑空洞，空间没有暗房地面反射锚点，放映机像悬空贴纸；上方胶片弧带（`arcSlot`）紧压在主银幕玻璃框上缘，呼吸感不足。
2. **准入门槛锁死演示体验**：少于 16 张照片时所有放映按钮全部禁用，从首页右上角点进 `/cinema` 的访客只能看到空提示或「还差 N 张」，**无法一键体验 4.5s 开机仪式与 3D 光学放映成片流程**。
3. **取景器 HUD 与控制台交互薄弱**：
   - `CinemaStage.tsx` 底部只有一根不可交互的 `1px` 细线，缺少专业电影取景器的帧级时间码（`MM:SS:FF`）、当前放映帧的实时相机 EXIF 遥测字幕、静音/音量快捷控制，以及**「沉浸暗房全屏模式（隐藏右侧控制栏）」**；
   - 右侧控制台无法在放映室直接快速切换水印装裱风格（必须退回工作台改模板再回来）；
   - `PhotoPicker.tsx` 选片弹窗缩略图过小（`96px` 强制裁切 `4/3`），缺乏暗房灯箱（Light-Table）透光选片台质感与快捷批量选片工具。

### 1.4 全局规范违例
- `DESIGN.md` 明确禁用字中点 `·` 与箭头链接 `↗`，但 `HeroWall.tsx`、`TopBar.tsx`、`ControlColumn.tsx`、`RunPanel.tsx`、`Cinema.tsx`、`CinemaStage.tsx` 及 `messages/zh.json`、`messages/en.json` 中多处残留 `·` 与 `↗`。

---

## 2. 技术栈、全局设计令牌与不可逾越的架构红线

### 2.1 架构与隐私铁律（`AGENTS.md`）
- **100% 本地闭环**：照片解码、合成、录制、导出全部在浏览器本地完成，**严禁引入任何将用户照片发往网络的代码**，严禁请求外部 CDN 纹理/HDR/字体文件（所有 HDRI 环境光与程序化纹理由本地代码即时生成）。
- **核心引擎纯净性**：`src/core/` 保持纯 TS、零 DOM、零 React（Vitest `node` 环境），不得反向依赖 `app/`、`src/components/`、`src/three/`。不手改 `src/wasm/exif/` 预构建产物，不破坏 `docs/banner-redesign-notes.md` 锁定的 8 款水印核心排版度量。
- **WebGL 生命周期**：Three.js 仅在 `/`（Landing）与 `/cinema`（放映室）按需加载，进入 `/studio` 工作台即彻底卸载释放显存。
- **工程规范**：固定使用 `pnpm`；可引入 `motion`（`motion/react`）与现有 `three`、`gsap`、`lucide-react`、`@radix-ui/*`、`@tanstack/react-virtual` 深度协同；`messages/zh.json` 与 `messages/en.json` 严格同步；严格遵守 `noUncheckedIndexedAccess`。

### 2.2 莱茵生命（RhineLab Terminal v2）设计系统升级（`app/globals.css` & `primitives.tsx`）
1. **扩展层次化色彩与光学令牌（全部接入 `@property` 650ms 昼夜丝滑插值）**：
   - 在现有 `--page`、`--surface`、`--panel`、`--ink`、`--muted`、`--line`、`--accent`、`--ok` 基础上，补充精细层级辅助变量：
     - `--surface-hi`（夜 `#1c2b42` / 昼 `#e4e0d8`：悬浮高亮/活动槽位底色）
     - `--line-strong`（夜 `rgba(220,235,250,0.38)` / 昼 `rgba(35,39,34,0.34)`：精密控件聚焦态与刻度主线）
     - `--danger`（`#c25b4e`：错误/警告指示）
   - 维持全站 UI 控件 **`border-radius: 0` 直角铁律**、1px 规则线分界、`.rule-heavy` 粗主规则线、`.hud-label` 双语微标签（`中文 / ENGLISH`，一律使用 `/` 斜杠或 1px 竖线分隔，**彻底清零 `·` 与 `↗`**）。
2. **升级硬件级基础 UI 原语（`src/components/ui/primitives.tsx`）**：
   - `SegmentedControl`：接入 `motion/react` `layoutId`（结合 `useId()` 防冲突），实现直角实体黑/白滑块在档位间的零延迟临界阻尼滑动（尊重 `prefers-reduced-motion`）。
   - 新增 `TermSelect`（定制直角终端下拉选择器，替代粗糙的浏览器原生 `<select>`，带直角浮层菜单、1px 边框、当前项 accent 竖标与键盘上下键支持）。
   - 新增 `SwatchPicker`（精密色卡选择器：预设色块 + 实时 HEX 读数 + 自定义取色器触发器）。
   - 新增 `CornerBrackets`（四重 L 型精密取景角标原语，支持尺寸/线条粗细/激活态变色）。

---

## 3. 四大核心板块全新设计规范

### 板块一：精密三维资产与 WebGL 光学引擎（`art/` & `src/three/wall/`）

#### 3.1 五表面莱茵光学档案匣（`photo-case v2`）双轨构建
保持外廓严格为 `4.45 × 3.35 × 0.14`、几何中心 `centerY = 1.85`：
1. **`Ivory_Edges`（一体式 CNC 陶瓷聚合物外框 + 导轨书脊）**：
   - 闭合斜接拓扑，彻底消除旧版右上/右下角的三层错位阶梯豁口；外缘 `0.009` 45° CNC 斜切倒角 + 带权法线（Weighted Normals）。
   - 左侧 `0.26` 宽连续主书脊外侧雕刻纵向抓握导槽（Finger-Pull Groove）与上下滑轨定位卡口（Rail Notches）；内框四周做 `0.024` 宽双止口沉台（Rabbet Lip）。
2. **`Frosted_Polymer`（内沉齐平光学前盖板）**：
   - 嵌于前止口内（`z ∈ [+0.028, +0.062]`，低于外框前缘 `0.008` 形成保护止口），配 `0.004` 极细 45° 光学亮边倒角。
3. **`Optical_Diffuser`（后背扩散板 + 15° 内倾博物馆卡纸装裱沉台）**：
   - 后背板 `z ∈ [-0.064, -0.018]` + 内腔 15° 斜切内衬框，中央底板 `z = +0.002`。
   - **关键修复**：将 `src/three/wall/card.ts` 中 `PRINT.z` 移至内腔黄金位置 **`z = +0.006`**（位于前玻璃内表面 `+0.028` 后方 `0.022` 处），让照片真正封装在光学玻璃匣内部！
4. **`Titanium_Fasteners`（拉丝暗钛微结构件）**：书脊上下交界齐平定位销与抽取微肩（单卡增量 `< 200` 三角面）。
5. **`Champagne_Index`（莱茵香槟金校准刻度嵌条）**：嵌于左书脊前棱与侧面的极细香槟金序列标线，59° 阵列视角下形成克制高级的仪器金属韵律。
6. **100% 落盘保障**：升级 `art/build_photo_case.py`，同时编写 `scripts/build-photo-case-glb.mjs`（Node + `three` 直接生成同构五表面带权法线二进制 GLB 并更新 `src/three/wall/asset.ts` SHA256 指纹）。优先调用本机 Blender CLI，若无则执行 Node 构建脚本，确保新 GLB 100% 产物就绪。

#### 3.2 程序化莱茵柔光棚 HDRI 与光学解密着色器
1. **新建 `src/three/wall/environment.ts`（`createRhineEnvironment`）**：程序化生成含顶部主线性柔光灯带、左侧书脊掠射灯条与右下微暖香槟金反光板的 `PMREM` 环境贴图（供 Landing 与 Cinema 共享使用，零外部请求）。
2. **修复 `setTheme` 灯光双重覆写**：`scene.environmentIntensity`（夜 `0.72` / 昼 `0.58`）、`key.intensity`（夜 `1.45` / 昼 `1.35`）、`hemi.intensity`（夜 `0.78` / 昼 `0.68`）仅由 `ArchiveWallScene.setTheme` 唯一驱动；清除 `glass.ts` 底部脏褐色 `vec3(0.40, 0.30, 0.20)`。
3. **光学激光解密锋面 + 盖章交叉显影**：
   - 浏览态（`archiveQuality = 0`）标定细腻半透薄雾（`FROST_SPAN = 0.0085`），远景色彩清透不灰；抽出检视态（`archiveQuality = 1`）随 `archiveClarity: 0 → 1` 推进，在 `glassRevealAtHeight` 锋面窄带叠加莱茵暖金激光扫描微光（Wavefront Laser），照片隔着玻璃由雾化柔焦瞬间凝结为超清影像。
   - `presentSeal` 升级为 `uSealMix`（`0 → 1`，420ms）双纹理平滑交叉显影 + 微物理落章回弹冲量（`lift.velocity -= 0.16`）。
4. **建筑坐标网格地面**：`floor` 注入 `fwidth` 抗锯齿 1px 莱茵坐标网格与 9 列导轨刻度，随引导光柱浮现并没入景深雾。

---

### 板块二：Landing 落地页全屏重构（`HeroWall.tsx` + `Landing.tsx`）

1. **首屏四边精密终端 HUD 与 ~1.4s 非阻塞冷启动编排（`HeroWall.tsx`）**：
   - **左上**：`PICSEAL` 主铭牌 + 双语副标 + `ONLINE // LOCAL ENGINE` 状态灯。
   - **右上**：等高 `36px` 精密仪器控制簇 —— **将 `ThemeToggle`（夜/昼）与 `LangToggle`（中/EN）直接提上首屏右上角**，与「个人档案馆 `ArchiveEntry`」、「放映室 `NikonZMark`」、带四柱动态律动指示的音频开关及换源按钮组成严整的终端顶栏。
   - **底部遥测与导航坞**：左侧实时显示机架坐标 `RACK [L05 / R24]  FRAME 042 / 432`；中央提供**可点击切列的 9 列微型轨道刻度条**与键鼠提示；右侧直接放置首屏主行动按钮 **`打开工作台 / OPEN STUDIO`**。
   - **实验报告式单帧档案检视卡（Specimen Dossier）**：帧号 + 厂牌 + 实时盖章状态灯（`DECRYPTING` 闪烁 → `SEALED` 常亮）、机型与镜头标题、`FOCAL / APERTURE / SHUTTER / ISO` 四格 1px 规则线参数矩阵、时间戳，以及「以此样片/进入工作台」按钮。
2. **下半屏莱茵技术专刊与直通拖拽舱（`Landing.tsx`）**：
   - **`01 // OUTPUT SPECIMENS`（八款内置模板实时交互图鉴）**：左侧 8 款 `BUILTIN_TEMPLATES` 编号切换列（`motion/react` 直角活动滑块）；右侧接入 `getRenderPool()` 实时渲染真实样片（支持一键切换 Leica / Nikon / Fujifilm / Sony 代表样片），显示排版比例与装裱参数，配「以此模板打开工作台」直达动作。
   - **`02 // PIPELINE & ARCHITECTURE`（本地零上传架构矩阵）**：四栏 1px 规则线技术规格表（`00B UPLOAD` / `WASM EXIF` / `WORKER POOL` / `18+ BRANDS`）。
   - **`03 // DIRECT INGEST`（落地页直通拖拽发射台）**：全宽对焦角标拖拽舱，拖入照片/文件夹或点击选图后直接写入 `usePhotos` 并无缝跳转 `/studio` 立即编辑！

---

### 板块三：Studio 工作台全新重构 —— 精密暗房光学终端（`src/components/studio/`）

打造媲美 Capture One × Leica FOTOS × RhineLab 实验室终端的极致生产力与审美体验：

#### 3.1 零阻力空状态与一键样片卷（`Studio.tsx` Empty Chamber）
- 全新设计**暗房光学检视舱空状态**：四重精密 L 型对焦角标框、十字中心准星、拖入高亮扫描反馈、支持格式规格徽章带（`JPEG / PNG / WEBP / AVIF / HEIC / TIFF / ≤2GB ZIP / ⌘V PASTE`）。
- **新增「载入内置光学样片卷 / LOAD SAMPLE ROLL」按钮**：一键从 `/samples/manifest.json`（或内置代表样片列表）并行拉取 6 张涵盖 Leica / Nikon / Sony / Fujifilm / Canon / Hasselblad 的高清真 EXIF 样片注入工作台！让任何新访客零门槛 1 秒进入完整调样体验。

#### 3.2 升级版左侧光学胶片轨 + 接触印相总览（`FilmStrip.tsx`）
- 宽度由局促的 `76px` 升级为更从容的 **`96px` 精密胶片导轨**：
  - 每格顶部/侧边清晰显示三位帧序号 `001`、EXIF 状态灯与样片别针；缩略图采用**保持画幅比例的内接暗盒装裱（`object-contain` + 微边框）**，横片竖片一眼即辨！
  - 当前选中帧配 `motion/react` `layoutId` 暖金竖向游标刻度线与 `--surface-hi` 底色过渡。
- **新增「印相表总览 / CONTACT SHEET」展开模式**：在胶片轨头部提供网格切换按钮（快捷键 `G`），点击可在舞台区展开全屏虚拟化网格印相表（多列大图浏览、多选移除、拖拽重排、一键设为调样基准帧、清空全部），管理上百张照片依然游刃有余。

#### 3.3 精密光学画布舞台（`Stage.tsx`）
1. **自适应贴合对焦角标（Adaptive Focus Reticles）**：用 `ResizeObserver` 追踪预览图实际渲染尺寸，让四角 L 型精密取景角标**精准锚定在当前作品外缘 `10px` 处**（随图片切换与缩放平滑过渡，彻底告别悬空错位）。
2. **三档暗房衬底切换（Backdrop Calibration）**：在舞台悬浮微工具条提供三档舞台背景明度切换（`DARK 暗房深黑` / `GRAY 18% 中性灰` / `LIGHT 画廊纸白`），无论调白边还是黑边横幅都能精准判断边缘对比度。
3. **直觉化画布内 A/B 分割游标 & 空格键瞬时对比**：
   - 废弃丑陋的底部原生 `<input type="range">`！开启 `A/B` 模式时，直接在图片画布上渲染一根可拖拽（Pointer Capture）的 `1px` 暖金垂直分割准线，中段配精密菱形/方形双箭头握把，准线左右两侧顶部贴 `AFTER // SEALED` 与 `BEFORE // RAW` 微标签。
   - 支持**长按 `Space` 空格键（非输入框聚焦时）瞬时闪切查看原图**，松开即回水印成品！
4. **光学缩放与元数据底栏**：
   - 舞台右上/右下集成紧凑直角缩放器（`-` / `100%` / `+` / `FIT` / `A/B`）。
   - 舞台底部档案遥测条：显示匹配到的**相机品牌标识/名称徽章** + `FRAME 001 / 020` + 文件名 + 完整拍摄参数（`机型 / 镜头 / 焦段 光圈 快门 ISO / 日期`，斜杠或竖线分隔，零 `·`）+ 导出预估格式标签。

#### 3.4 三分栏选项卡控制台 + 底部常驻交付坞（`ControlColumn.tsx`）
彻底解决「超长单列滚动、主操作藏在海底」的 UX 痛点，宽度优化为 **`340px`**，采用 **`顶部三档硬件 Tab + 中部独立滚动区 + 底部常驻交付动作坞`** 架构：
1. **顶部三档分段导航（`SegmentedControl` 驱动）**：
   - **`01 模板 PRESET`**：**双列可视化模板实样网格（2-Column Visual Specimen Grid）**！8 款内置模板以 `2×4` 大尺寸比例缩略图完整铺开（无需滚动一眼看全 8 款实时小样，选中项配 `1px` `--accent` 边框与角标），下方紧接「自定义预设保存 / JSON 导入导出」模块（支持快捷键 `1`–`8` 快速切内置模板）。
   - **`02 排印 DESIGN`**：
     - 顶部提供**可视化槽位示意图（Visual Slot Map）**：直观展示当前布局（如横幅左上/左下/右上/右下 + Logo 位）各槽位绑定内容，配合定制 `TermSelect` 与方形 `TermSwitch`；
     - 样式与高级字体区：全部原生 `<select>` 升级为 `TermSelect`，底色选择升级为 `SwatchPicker`（含预设色块 + 实时 HEX + 自定义拾色），滑块配精确数值读数与双击复位默认值能力。
   - **`03 规格 OUTPUT`**：输出格式（`JPG / PNG / WEBP`）、质量滑块、长边尺寸（`原图 / 4K / 2K / 1080`）、无损 EXIF 回写开关、重命名规则（附实时输出文件名预览，如 `→ 20260727_001_DSC0123.jpg`）。
2. **底部常驻交付动作坞（Pinned Delivery Dock，永远固定在右侧栏底部不随滚动隐藏）**：
   - 次按钮：`下载当前帧 / SAVE CURRENT`（支持 `⌘S / Ctrl+S` 快捷键，带单张渲染微进度态）；
   - 主按钮：`批量冲印全部 N 张 / BATCH PROCESS`（支持 `⌘Enter / Ctrl+Enter` 快捷键，高对比实心终端主按钮）。

#### 3.5 工业级批量冲印终端弹窗（`RunPanel.tsx`）与工作台状态底栏
- **批量运行面板（`RunPanel.tsx`）升级**：
  - 顶部四格实时遥测仪表盘：`PROGRESS (042/128)` / `THROUGHPUT (8.4 fps)` / `OUTPUT VOLUME (146.2 MB)` / `ETA (11s)`；
  - **逐帧状态矩阵灯带（Frame LED Matrix）**：在列表上方展示紧凑的方块状态灯阵列（待处理灰框 / 渲染中暖金脉冲 / 完成绿灰实心 / 失败红块），百张照片并行冲印时具有极强的实验室仪器视觉快感；
  - 虚拟化逐帧日志列表：支持单行完成后右侧直接点击小下载图标单独取回该张成品，底部提供流式打包 `ZIP` 下载！
- **工作台底部状态栏（替换原 `Studio.tsx` 空洞页脚）**：`28px` 紧凑终端遥测底栏，左侧显示引擎状态（`LOCAL WASM EXIF ENGINE // OFFSCREEN WORKER POOL`），右侧显示高频键位速查（`[←/→] 翻帧  [SPACE] 原片对比  [G] 印相表  [⌘S] 单张  [⌘↵] 批量`）。

---

### 板块四：Cinema 放映室全新重构 —— 3D 光学暗房放映厅（`src/three/cinema/` & `src/components/cinema/`）

打造充满电影仪式感、光影层次克制高级、零门槛可试映的 3D 作品集放映厅：

#### 4.1 3D 舞台构图、曝光控制与暗房空间重塑（`src/three/cinema/scene.ts`）
1. **彻底修复放映机裁切与高光死白过曝**：
   - 重新校准放映机世界位姿与相机视场（`PROJECTOR_POS`、`PROJECTOR_SCALE` 与响应式视口适配）：将 Eumig 高精放映机完整、从容地构图在画面左前景黄金三分位，**确保双胶片盘与机身轮廓完整入画、绝不被左下视口边缘截断**！
   - 接入 `createRhineEnvironment` 暗房环境贴图，大幅收敛并重新平衡 `hero`、`front`、`rim` 三盏补光强度与衰减距离，彻底消除机身顶盖与盘臂的 `#ffffff` 死白过曝，还原扫描级 PBR 金属拉丝、黑色皱纹漆机身与镀膜镜头的深邃层次。
2. **黑曜石暗房微反射地面（Darkroom Obsidian Stage Floor）**：
   - 在放映机与银幕下方 `y = -2.35` 处增设一面大尺度深空暗房地面（`#050c17` 低光泽阳极氧化表面 + 自定义径向距离衰减与极细光学同心刻度弧线），承接 `screenBounce` 随电影画面变化的柔和地面漫反射色池（Color Spill Pool），彻底终结「右侧一片死黑、机器悬空像贴纸」的问题！
3. **双层电影级丁达尔体积光束与胶片弧带空间拉开**：
   - 升级 `buildBeam`：内层准直钨丝暖主光轴 + 外层柔和广角丁达尔散射薄雾（带极细腻的轴向菲涅尔衰减与近镜头焦散微光），与 `dustMaterial` 近场浮尘自然融合，止步于主银幕前绝不污染画面。
   - 优化上方顺时针胶片传送弧带 `arcSlot`：适度拉高并向纵深舒展弧线曲率与倾角，与放大后的五表面 `photo-case v2` 主银幕拉开清晰的视觉呼吸间距；点击弧带上的任意胶片帧可在预览态直接跳播该帧！

#### 4.2 零门槛「演示胶片卷」与电影导演取景器 HUD（`Cinema.tsx` & `CinemaStage.tsx`）
1. **一键载入 20 张演示胶片卷（Instant Demo Reel）**：
   - 当 `items.length === 0`（空库）或 `< 16`（数量不足）时，除了上传入口外，醒目提供 **「载入演示胶片卷（20 张样片即刻试映） / LOAD 20-FRAME DEMO REEL」** 按钮！点击后自动从内置样片库拉取 20 张精选样片装填上弧带，让任何访客无需找凑 16 张本地照片即可立刻启动 4.5s 放映机居中开机仪式、欣赏完整配乐成片！
2. **导演级宽银幕取景器 HUD（`CinemaStage.tsx`）**：
   - **顶部取景器栏**：左上显示放映相位状态指示（`STANDBY 待机` / `CALIBRATING 开机校准` / `PROJECTING 放映中` / `RECORDING ● H.264 1080P`）；右上显示精确到帧的电影时间码 **`MM:SS:FF`**（30fps 帧计数）+ **「沉浸暗房模式 / THEATER MODE」折叠右侧栏开关** + 快捷静音按钮。
   - **底部实时镜头遥测与交互进度轨**：
     - 放映期间实时浮现当前银幕画面的精密相机遥测小字（如 `FRAME 007 / 020  —  LEICA M11  /  APO-SUMMICRON 35mm  /  f/2.0  1/500s  ISO 100`）；
     - 升级底部尼康红（`--color-nikon`）进度规则线：增加片头/正片各帧/片尾的精密刻度点（Frame Ticks），鼠标悬停银幕提示滚轮推近检视（`SCROLL TO INSPECT SCREEN`）。

#### 4.3 放映室控制台与暗房灯箱选片器（`Cinema.tsx` & `PhotoPicker.tsx`）
1. **放映室内置水印装裱快切（Inline Mount Switcher）**：
   - 在右侧控制台新增「银幕装裱 / FRAME STYLE」快捷选择（使用 `TermSelect` 绑定 `useSettings` 的内置模板），用户在放映室即可直接切换「横幅 / 装裱卡片 / Z 字红标 / 雾面卡片 / 居中标识」，待机海报与弧带小样实时重渲响应，无需退回 `/studio`！
2. **成片交付检视卡**：录制完成后不仅自动触发下载，还在控制台内提供精致的成片规格铭牌（时长、分辨率、封装格式、文件体积）与**「站内即刻回放成片」预览弹窗**。
3. **暗房灯箱选片台（`PhotoPicker.tsx` Light-Table Redesign）**：
   - 升级为 `min(1040px, 95vw)` 宽幅暗房透光灯箱：缩略图保持原片比例内接于深色灯箱格内，选中帧点亮暖金边框、透光底衬与醒目放映顺位编号角标（`01`–`48`），未选帧呈暗房底片半透态；
   - 顶栏增加快捷批处理动作：**`等距精选 24 张` / `等距填满 48 张` / `全选（≤48）` / `重置顺序`**，拖拽排序时提供清晰的插入位亮线反馈。

---

## 4. 全链路质量门禁与 Playwright 真实视觉验收标准（Definition of Done）

1. **构建与单测 100% 绿灯**：
   - `public/assets/photo-case.glb` 已重新构建生成五表面模型，`src/three/wall/asset.ts` 指纹已刷新；
   - 全站 `·` 与 `↗` 违例清零，`messages/zh.json` 与 `messages/en.json` 完全同步；
   - `pnpm typecheck` 零错误、`pnpm test` 全部通过、`pnpm build` 生产构建成功。
2. **Playwright 全场景真实浏览器截图自检（缺一不可）**：
   - **Landing `/`**：① 夜间模式首屏 3D 档案墙；② 昼间模式首屏 3D 档案墙；③ 点击单帧解密+盖章完成特写（验证照片在玻璃内部、右侧四格参数报告卡）；④ 下半屏 8 款模板实时交互图鉴 + 直通拖拽舱；⑤ `390×844` 移动端竖屏适配。
   - **Studio `/studio`**：① 全新暗房检视舱空状态；② 点击「载入样片卷」进入完整三栏工作台（验证自适应贴合对焦角标、三档衬底切换、画布内可拖拽 A/B 分割线、96px 胶片轨、右侧三 Tab 双列模板网格与常驻交付底坞）；③ 印相表（Contact Sheet）展开态与批量运行终端面板（LED 矩阵灯带）。
   - **Cinema `/cinema`**：① 空状态与一键「载入 20 张演示胶片卷」；② 3D 放映厅待机与放映态（验证左下角 Eumig 放映机完整入画无裁切、金属无死白过曝、暗房黑曜石地面漫反射光池、双层体积光锥、弧带空间层次、导演取景器 `MM:SS:FF` HUD 与灯箱选片器）。
