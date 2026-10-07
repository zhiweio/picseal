# PICSEAL 宣传物料（promo/）

宣传海报、宣传片与使用教程的制作源码与脚本。**成片（PNG/MP4）不入库**，产出在 `out/`（已 gitignore），按下面流程可再生。

## 环境前置

```bash
pnpm install                 # playwright / tsx 已在 devDependencies
npx playwright install chromium
ffmpeg                       # 系统依赖（brew install ffmpeg）
blender                      # 可选：宣传 3D 素材重渲染（art/promo_stills.py）
pnpm dev                     # dev server（默认 3000，被占用时自动换端口，脚本用 PROMO_BASE 指定）
```

## 素材管线（三层）

| 层 | 产物 | 位置 |
|---|---|---|
| Blender 3D 渲染（与产品资产同源：photo-case / 自制投影仪） | 放映厅 / 档案墙 / 玻璃相框特写 × 16:9·3:4·9:16 | `art/promo_render/*.png` → `public/promo/blender-*.jpg` |
| z-image 纹理（胶片颗粒 / 漏光 / 金尘 / 尼康红暗场） | 海报底层与视频氛围 | `public/promo/tex-*.jpg` |
| 真实水印渲染图（worker 池 + 内置样片真 EXIF） | 海报内容 / 幕布帧 / 玻璃格位 | 运行时渲染 |

- Blender 重渲染：`blender -b --python art/promo_stills.py -- --scene cinema|archive|closeup --sizes 16x9,3x4,9x16 [--preview]`（产物 art/promo_render/，转 JPEG 拷入 public/promo/）
- 干净水印帧捕获（Blender 贴图用）：`pnpm tsx promo/scripts/capture-wm-frames.ts` → `art/promo_render/textures/`

## 一、宣传海报（27 张）

源码：`../src/components/promo/posters/`（注册表 `registry.tsx`，设计基件 `parts.tsx` 含 backdrop 底图层）。
预览：`/promo`（列表）/ `/promo?poster=cin-xhs-cover`（单张）。

```bash
PROMO_BASE=http://localhost:3000 pnpm tsx promo/scripts/render-posters.ts
# 只出部分：--only cin-xhs-cover,arc-xhs-cover
```

产出 `out/posters/<id>.png`（deviceScaleFactor=2）。三套清单：

| 套 | 小红书 3:4 | X 1600×900 | bilibili | YouTube | 抖音 9:16 |
|---|---|---|---|---|---|
| studio 通用（gen-*） | cover / local / batch / exif | ✓ | ✓ | ✓ | ✓ |
| studio 尼康（nik-*） | cover / glyph / cinema | ✓ | ✓ | ✓ | ✓ |
| 放映室（cin-*） | cover / steps | ✓ | ✓ | ✓ | ✓ |
| 档案馆（arc-*） | cover / intake | ✓ | ✓ | ✓ | ✓ |

## 二、宣传片

**主成片（真实录屏）**：放映室与档案馆以真实产品交互录制——

```bash
PROMO_BASE=http://localhost:3000 pnpm tsx promo/scripts/record-cinema.ts   # /zh/cinema 装片→挑片→boot+片头预览→生成并下载（捕获产品真实成片 MP4）
PROMO_BASE=http://localhost:3000 pnpm tsx promo/scripts/record-archive.ts  # landing 档案墙巡览→解密→主题切换→征集 160 张→入馆重建
pnpm tsx promo/scripts/post-real.ts                                        # 分段变速剪取 + ASS 字幕（zh/en，无声）
```

注意：**必须用有头浏览器**（脚本已设 `headless: false`）——headless 的 SwiftShader 渲染与 AudioContext 时钟会让 cinema 导出卡死。产出 `out/video/cinema-real-16x9-{zh,en}.mp4`、`archive-real-16x9-{zh,en}.mp4`（无声）；副产品 `cinema-real-film.mp4` 是产品「生成并下载」的真实导出件（含片头与配乐原声，唯一保留音频的成片）。

**GSAP 场景版（补充/竖版素材）**：场景代码 `../src/components/promo/scenes/`（promo=studio 8 场景；cinema=放映厅/装片/放映/FIN/卖点；archive=档案墙/征集/解密/入馆/卖点；均含 9:16 布局）。预览 `/promo?scene=cinema&aspect=16x9`，`&capture=1` 暴露逐帧 seek。

```bash
PROMO_BASE=http://localhost:3000 pnpm tsx promo/scripts/record-promo.ts --scene promo|cinema|archive --aspect 16x9|9x16
```

逐帧截图（30fps）→ ffmpeg 合成 h264。**所有成片均为无声版**——背景音乐由投放方后期自行添加。产出 `out/video/<scene>-<aspect>.mp4`。

## 三、使用教程（~24s，中英双字幕版）

```bash
PROMO_BASE=http://localhost:3000 pnpm tsx promo/scripts/record-usage.ts   # 真实操作录屏 + 时间线
pnpm tsx promo/scripts/post-usage.ts                                      # 字幕烧录（无声）
```

录制脚本驱动 studio 完成真实工作流（导入尼康样片 → Z 字红标 → 翻帧 → A/B 对比 → 批量 → 下载 ZIP），虚拟光标跟随操作；步骤耗时写入 `usage-timeline.json`，后期据此对位字幕。产出 `out/video/usage-zh.mp4` / `usage-en.mp4`。

## 四、投放文案

`copy/` 下五平台各一份（小红书 / X / bilibili / YouTube / 抖音），每份含 studio 通用线、尼康线、放映室套、档案馆套的标题+正文+标签。

## 注意

- 音频/版权口径：成片统一为无声版（背景音乐由投放方后期添加）。唯一例外是 `cinema-real-film.mp4`——产品「生成并下载」的真实导出件，自带开场片段（Walter Mitty）与配乐（Radical Face）；二者来自网络、版权归原作者（`public/cinema/CREDITS.md`），仅作产品功能演示，权利人异议即删。
- Blender 投影仪为 `art/build_projector.py` 自制模型（零外部许可约束）；Eumig 扫描件（`prepare_projector_glb.py` 消费）在核实许可前不用于宣传渲染。
- 尼康 Z 字形 / NIKON 字标为学习性复刻（见 `public/fonts/brands/SOURCES.md`），宣传物料沿用同一口径：非官方产品，侵权即删。
- 样片署名见根目录 CREDITS.md。
- `renderPhoto` 主线程直调时 corner/center 模板的墨迹文字可能缺失（worker 路径正常）——海报/视频统一走 `src/workers/pool`，勿改回主线程直调（值得单开 issue 排查）。
