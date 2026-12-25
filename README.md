<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/assets/brand/logo-lockup-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="public/assets/brand/logo-lockup-light.svg" />
  <img src="public/assets/brand/logo-lockup-dark.svg" alt="PICSEAL" width="320" />
</picture>

**影像档案终端 · Photo Archive Terminal**

相机品牌风格照片水印，完全在你的浏览器本地生成。
Camera-brand style photo watermarks, generated entirely in your browser.

[![License: MIT](https://img.shields.io/badge/License-MIT-8c9b7b.svg)](LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000.svg)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](https://www.typescriptlang.org/)
[![Tests](https://img.shields.io/badge/tests-Vitest-6e9f18.svg)](#快速开始)
[![Deploy](https://img.shields.io/badge/Deploy-Cloudflare_Workers-F38020.svg)](#部署)

**简体中文** · [English](README.en.md)

</div>

---

PICSEAL 为照片生成相机品牌风格的信息水印 —— 机型 / 镜头 / 拍摄参数 / 时间 / 品牌 logo，参照小米·徕卡、尼康 Z、索尼等官方水印美学。解码、合成、导出全部在浏览器本地完成，**照片永不上传**。

产品主线：**导入 → 调样 → 定稿 → 批量 → 交付** —— 单张调样看效果，满意后锁定配置，整卷照片一键产出，ZIP 打包交付；选出的作品还能进**放映室**（特调尼康 Z 模式），一键剪出"尼康战歌"配乐的作品集电影，直传 bilibili。

## 在线体验

- [浏览 3D 影像档案墙](https://picseal.zhiweio.me/zh)，打开单帧查看机身、镜头、曝光参数和拍摄时间。
- [进入工作台](https://picseal.zhiweio.me/zh/studio)，载入横竖交替的 6 张跨品牌测试卷，预览 8 款水印。
- [打开放映室](https://picseal.zhiweio.me/zh/cinema)，编排照片并在浏览器里导出 1920 × 1080 影片。

## ✨ 特性

- **8 款内置模板** 横幅 Banner / 夜色横幅 / 装裱卡片 / 雾面卡片 / Z 字红标 / 角标参数 / 图注 / 居中标识。排版度量逐项移植自 [semi-utils](https://github.com/leslievan/semi-utils) 的 WatermarkFilter：12% 底边距、30% 槽位行盒高、5% 行间距、行盒对齐、右栏贴分隔线、同一横幅共享字号（超宽自动收缩）；渲染内核可切换——pica（WebGL Lanczos）+ unsharp 锐化（默认）或渐进半缩，保障小字号与品牌 Logo 的位图质量
- **11 款水印字体**：Archivo（默认）/ Roboto / 阿里巴巴普惠体 / MiSans / Bebas Neue / Oswald / Playfair Display / 思源宋体 / 霞鹜文楷 / 得意黑 / 马善政毛笔楷书，按族分组、大小可调
- **批量生产线**：拖拽 / 粘贴 / 文件夹 / **ZIP 压缩包** 五通道导入 → 实时预览 + A/B 对比 → 预设定稿（localStorage / JSON 导入导出）→ Worker 池并行批量 → **流式 ZIP 打包下载**（边产边压，File System Access 直写磁盘优先）
- **EXIF 完整保留**：导出时把原始拍摄信息写回文件，覆盖全部输出格式（JPEG / PNG / WebP），支持跨格式（HEIC 原图 → JPEG 输出），写入时自动重置 Orientation 防止二次旋转
- **3D 放映室 · 特调尼康 Z 模式**：16–48 张照片按拍摄时间等距预选、可手动增删，一键剪成"尼康战歌"（Radical Face — *Welcome Home*）默认配乐的作品集电影——尼康红（与"Z 字红标"同款）点染片头卡 / END 卡 / REC HUD，每帧沿用真实水印横幅，《白日梦想家》经典片段作片头。**1920×1080 MP4 一键导出**（12 Mbps，WebM 回退），即录即传 bilibili。片头与演示配乐随仓库分发（仅作演示、版权归原作者、侵删，见 `public/cinema/CREDITS.md`），可在素材栏一键切换内置原创摄影集配乐（*PICSEAL — 银盐地平线*）或载入本地音源（仅存 IndexedDB），无演示素材时自动回退至原创配乐
- **3D 影像档案墙**（落地页）：墨色 / 暖调双主题画廊 + 铺满视场的磨砂玻璃档案盒阵列（物理透射材质）+ 指针波场与悬停抬升 + 点击检视（焦点滑动转场，单帧以真实水印横幅实渲）+ SSAO / 景深 / SMAA 后处理。交互与动效深度移植自 [Rhine-Music-Demo](https://github.com/RonaldDeng/Rhine-Music-Demo)（MIT）
- **节拍律动 BGM**：WebAudio 谱通量检测低频瞬态，墙面随节奏泛起涟漪；内置原创画廊配乐 *PICSEAL — 琥珀光廊（Glass Archive）*（见 `public/audio/CREDITS.md`），支持载入你自己的音源（仅存本地 IndexedDB）或恢复内置配乐，可一键关闭
- **深浅双主题 · 中英双语 · PWA** · RhineLab 终端视觉（直角 / 1px 规则线 / 双语微标签 / 650ms 变量插值切换）
- **本地处理** 无需账号，个人照片始终留在浏览器。公开样片通过 CDN 加载，首次浏览需要联网。

## 🚀 快速开始

```bash
pnpm install
pnpm dev        # http://localhost:3000
```

```bash
pnpm test       # Vitest 测试套件
pnpm typecheck  # tsc --noEmit
pnpm build      # 生产构建
```

样片库收录 99 位作者的 132 张 CC0 和公有领域作品。应用自身分发[样片清单](public/samples/manifest.json)，JPEG 从 Cloudflare R2 加载，新克隆仓库即可运行。仅重建样片库时需要执行 `pnpm samples:fetch`，逐张署名见 [CREDITS.md](CREDITS.md)。

## 🐳 部署

**Cloudflare Workers** 托管[在线站点](https://picseal.zhiweio.me/zh)。运行 `pnpm build:cloudflare` 导出站点，使用 `pnpm deploy:cloudflare --dry-run` 预检。权限、上线顺序和回退步骤见[运维手册](docs/media-cdn.md)。

**Vercel**（零配置）：仓库已含 [`vercel.json`](vercel.json)（Next.js 框架预设，区域 hkg1），一键导入即可：

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/zhiweio/picseal)

**Docker**：GitHub Actions 在每次发布 tag（如 `1.0.0`）时自动构建 **amd64 / arm64 双架构镜像**并推送 Docker Hub（见 [docker-build.yml](.github/workflows/docker-build.yml)），直接使用预构建镜像：

```bash
docker run -d -p 3000:3000 zhiweio/picseal:latest
```

或使用仓库自带的 [`docker-compose.yml`](docker-compose.yml)：

```bash
docker compose up -d
```

也可本地自建镜像：`docker build -t picseal .`

## 📋 格式与能力矩阵

| 环节 | 格式 | 实现 |
|---|---|---|
| 输入解码 | JPEG / PNG / WebP / AVIF | 浏览器原生 |
| | HEIC / HEIF | Safari 原生（其余浏览器解码支持进行中） |
| 输出编码 | JPEG / PNG / WebP | Canvas 原生 |
| 成片导出 | 1080p MP4（WebM 回退） | MediaRecorder（放映室「生成并下载」，12 Mbps） |
| EXIF 读取 | JPEG / HEIF / WebP | [exifr](https://github.com/MikeKovarik/exifr)（批量 pick 快路径） |
| EXIF 写入 | JPEG / PNG / WebP | [little_exif](https://github.com/TechnikTobi/little_exif)（Rust→WASM） |

## 🏗 架构

```
rust/exif-writer/        little_exif 薄封装（wasm-bindgen，产物预构建提交）
src/core/                水印引擎（纯 TS 零 DOM，Vitest 覆盖）
  exif/ brands/ render/ templates/ export/ cinema/
src/three/wall/          3D 档案墙（motion / camera / materials / atlas / scene）
src/three/cinema/        放映室 3D 舞台（放映机 / 光路 / 胶片队列）
src/three/audio/         节拍引擎（谱通量 onset + 低频包络）
src/workers/             OffscreenCanvas 渲染 worker + 线程池
src/stores/              Zustand：photos / settings / queue / preferences（persist）
app/[locale]/            zh / en 路由（落地页 / studio / cinema / about）
scripts/                 样片采集 / WASM 构建
```

详见 [DESIGN.md](DESIGN.md)（视觉语言与设计 token）。

## ❓ 常见问题

**批量处理的照片在刷新后还在吗？** 不在——File 句柄随页面失效，批次不持久；但你的预设（模板 + 输出配置）持久保存。

**为什么 PNG 输出体积大？** PNG 无损；社交分享建议 JPEG 92 或 WebP。

**如何使用《Welcome Home, Son》作背景音乐？** 墙面 BGM 支持载入你拥有的音源：点击落地页右上角音乐上传按钮，仅保存在你的浏览器 IndexedDB。放映室随仓库附带的开场片段（《白日梦想家》影迷剪辑）与配乐（Radical Face — Welcome Home）仅为产品演示，版权归原作者所有，侵权请联系删除（见 `public/cinema/CREDITS.md`）；也可以在放映室内载入本地素材或直接停用。

## 🙏 致谢

本项目站在这些优秀开源项目的肩膀上，诚挚感谢：

- **[semi-utils](https://github.com/leslievan/semi-utils)** —— 相机照片批量水印工具。PICSEAL 全部模板的排版度量（页边距比例、横幅公式、锚点体系）逐项移植自它的 `WatermarkFilter`，品牌 logo 资源与 Roboto 字体亦取自该仓库。
- **[Rhine-Music-Demo](https://github.com/RonaldDeng/Rhine-Music-Demo)**（MIT，© LBEILC / RonaldDeng，源自 [RhineLabUI](https://github.com/LBEILC/RhineLabUI)）—— 落地页 3D 档案墙的设计与动效来源：磨砂玻璃档案盒、纵深巷道、长焦压缩视场、临界阻尼弹簧、波场位移与后处理链路均移植自它的实现。
- [little_exif](https://github.com/TechnikTobi/little_exif)（MIT/Apache）· [exifr](https://github.com/MikeKovarik/exifr)（MIT）· [fflate](https://github.com/101arrowz/fflate)（MIT）· [pica](https://github.com/nodeca/pica) · [idb-keyval](https://github.com/jakearchibald/idb-keyval) · [three.js](https://github.com/mrdoob/three.js) · [Next.js](https://nextjs.org/) · [Radix UI](https://www.radix-ui.com/) · [Tailwind CSS](https://tailwindcss.com/) · [Zustand](https://github.com/pmndrs/zustand) · [Zod](https://zod.dev/)
- 字体：Archivo · Bebas Neue · Oswald · Playfair Display · Roboto · Noto Serif SC · 霞鹜文楷 · 得意黑 · 马善政毛笔楷书（均 OFL）、阿里巴巴普惠体、MiSans（免费商用授权，许可文本见 `public/fonts/licenses/`）
- 内置原创配乐：*PICSEAL — Glass Archive（琥珀光廊）* 与 *PICSEAL — Silver Horizon（银盐地平线）*（见 `public/audio/CREDITS.md`）；放映室演示素材：开场片段《白日梦想家》(2013) 影迷剪辑 © 20th Century Fox、默认配乐 *Welcome Home* — Radical Face © Bear Tree Records（均来自网络、仅作演示、侵删，见 `public/cinema/CREDITS.md`）；样片来源和许可见 [CREDITS.md](CREDITS.md)

## 📄 License

[MIT](LICENSE) © Wang Zhiwei
