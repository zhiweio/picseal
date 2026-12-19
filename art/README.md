# PICSEAL 光学模型

模型和审查图都可以在项目根目录生成。先执行 `pnpm install`。运行网站无需 Blender，也不依赖外部环境贴图。基础导出工具 `lib/pipeline.py` 移植自 Rhine-Music-Demo 的 `art/build_music_cd.py`（MIT，© LBEILC / RonaldDeng）。

## 照片档案匣

`scripts/build-photo-case-glb.mjs` 定义闭合实体的截面、三角面和加权法线。共有两种导出方式。

```sh
# 有 Blender 时生成可编辑的 .blend、GLB 和指纹
blender -b --factory-startup --python-exit-code 1 -P art/build_photo_case.py

# 仅用 Node 和 Three.js 生成同构 GLB 和指纹
node scripts/build-photo-case-glb.mjs

# 检查几何、绕序、装配空间与导出文件指纹
pnpm exec vitest run src/three/wall/card.test.ts
```

Blender 调用 Node 的 `--mesh` 模式，焊接重合位置，按面角保留法线并写入 `art/photo-case.blend`。统一用 Three.js 的 Y 向上坐标建模，Blender 中的坐标为 `(x, -z, y)`。导出的外廓为 4.45 × 3.35 × 0.14，中心高度 1.85。

| GLB 材质 | 结构 |
| --- | --- |
| Ivory_Edges | 一体式斜接框，0.26 书脊，0.009 外倒角，双止口 |
| Frosted_Polymer | 前盖，z 从 +0.028 到 +0.062，0.004 倒角 |
| Optical_Diffuser | 后扩散板和 15° 装裱斜面，底板 z = +0.002 |
| Titanium_Fasteners | 上下定位销和抽取肩 |
| Champagne_Index | 书脊前棱的单处基准线 |

印刷面由 `src/three/wall/card.ts` 在 z = +0.006 装入。运行时的清透玻璃、斜面折射、书脊字标及环境反射分别见 `glass.ts`、`liquid.ts`、`engraving.ts` 和 `environment.ts`。前盖上不印文字和花纹。

两个导出器均写入 `public/assets/photo-case.glb`，并由实际二进制的 SHA256 前 12 位生成 `src/three/wall/asset.ts`。导出器的元数据和顶点排列可以不同。发布时请将 GLB 和相应指纹一起更新。启用可选媒体域名的部署还需按 [媒体同步说明](../docs/media-cdn.md) 更新发布资源。

## 工作台物镜

```sh
# Cycles 输出 1920 × 1440 透明底物镜分解图
blender -b --factory-startup --python-exit-code 1 -P art/build_studio_optic.py

# 可选的低采样审查图及可编辑场景
blender -b --factory-startup --python-exit-code 1 -P art/build_studio_optic.py -- --proof /tmp/picseal-optic.png --blend /tmp/picseal-optic.blend
```

脚本逐件构建镜筒、滚花环、光圈叶片和镀膜镜片。工作台只读取 `public/assets/objective-50-v2.webp`，不加载 Three.js。更新图像时同步更换文件名和引用。

## 放映机和暗房

当前放映厅由 `src/three/cinema/projector.ts` 在浏览器本地生成机身、卷盘、绕片、调焦筒和镜头。静态零件按材质合并，双盘与对焦环独立旋转。竖屏时出光口沿转接筒移出收片盘的遮挡范围。`framing.ts` 负责构图，`darkroom.ts` 负责地面反射和银幕回光。

```sh
pnpm exec vitest run src/three/cinema/framing.test.ts
```

原有的 `build_projector.py`、`prepare_projector_glb.py` 和旧放映机模型供历史渲染工程使用。当前站内放映厅不请求旧扫描件，单独使用扫描件前仍需核对其许可。宣传静帧与审查脚本见 [宣传素材说明](../promo/README.md)。
