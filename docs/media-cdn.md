# 样片、Cloudflare R2 与 Workers 部署

**个人照片永不上传。** 采集和同步脚本只处理公开演示媒体。个人照片、作品集、用户导入的音视频和导出结果保留在浏览器。部署和水印渲染都不需要访问个人文件。

## 资源位置

R2 桶为 `picseal-media`，账号为 `1a2be850ec8c4b3d5ea917c9636b7d72`，公开地址为 [media.zhiweio.me](https://media.zhiweio.me)。应用用 [mediaUrl()](../src/core/media-url.ts) 统一解析资源路径。

| 路径 | 默认来源 | 缓存 |
| --- | --- | --- |
| `/samples/manifest.json` | 应用，桶内副本仅作备份 | no-cache |
| `/samples/<机型及来源>-<哈希>.jpg` | R2，开发、生产、Docker 均相同 | public, max-age=31536000, immutable |
| `/audio/`、`/cinema/` 下的音视频 | Workers 构建使用 R2 分段读取，其他构建使用 public | immutable 一年 |
| `/audio/CREDITS.md`、`/cinema/CREDITS.md` | 应用 | no-cache |
| `/brands/`、`/fonts/`、`/assets/` | 应用 | immutable 一年 |
| `/promo/`、`/_next/` | 应用 | 由构建产物决定 |

新克隆只要 `pnpm install --frozen-lockfile` 和 `pnpm dev`，不需要下载原片、配置密钥或建桶。首次加载演示照片需要联网。旧版本可能将清单缓存一年，应用用 `?v=2` 读取，清单始终由当前站点提供。

可在构建前设置 `NEXT_PUBLIC_MEDIA_BASE`，覆盖样片并让其他可同步媒体也走指定域名。确认目标有完整字体、品牌和影音文件后再启用。修改后需重新构建。GLB 的本地地址为 `/assets/photo-case.glb?v=<SHA256 前 12 位>`，远端存为独立的 `assets/photo-case.<哈希>.glb`。所有带 immutable 缓存的文件更新时都要换名。

## 审片与重建

新库来源为 [WordPress Photo Directory](https://wordpress.org/photos/license/)、[Largephotos](https://largephotos.net/license/) 和 [Good Free Photos](https://www.goodfreephotos.com/)。每件作品的页面、作者、机身、许可和镜头补齐说明见 [CREDITS.md](../CREDITS.md)。

```sh
pnpm samples:fetch --query "night street" --query "aurora" --limit 24
pnpm samples:fetch --query "mountain" --camera "ILCE" --limit 12
pnpm samples:fetch --source https://www.goodfreephotos.com/public-domain-images/panorama-of-charles-bridge-over-the-river-prague-czech-republic.jpg.php
```

- 搜索 WordPress，或用可重复的 `--source` 指定 Largephotos、Good Free Photos 的作品页面。候选只写入 `.cache/samples/`，最新一轮索引为 `review.json`。检查构图、光线、主体、清晰度、作者和出处，剔除相似画面。将选中条目的 `source` 和原图 `sha256` 写入 [picks.json](../scripts/samples/picks.json)。具名的 20 张按清单顺序构成测试卷，前 6 张横竖交替。
- 检查标题、说明、分类和署名，先读原片头部再下载完整原图。品牌必须可识别，机型、镜头、焦距、光圈、快门、ISO、拍摄时间都要有效。只允许已列明的固定镜头机身按真实焦距匹配规格。可换镜头机身缺镜头型号直接淘汰。
- 原片长边至少 2400 px。按方向旋转，长边缩为 1600 px，mozjpeg 质量 81。只写入展示所需的 EXIF，不携带 GPS、序列号或嵌入缩略图。通过 exifr 与实际 readPhotoMeta 双重回读，成片名取最终 JPEG 的 SHA-256 前 8 位。
- 运行 `pnpm samples:fetch` 重建。默认至少 120 张，要求覆盖 11 个主要品牌，同一作者最多 3 张，同作者、机身、拍摄日组合不重复，竖幅占 20% 到 45%。原图哈希不匹配或无法通过校验时中止。需要重新检查来源时可先将本地采集缓存移到其他目录。
- 一起提交 `scripts/samples/picks.json`、`public/samples/manifest.json`、`src/lib/featured-samples.json` 和 `CREDITS.md`。清单按拍摄时间排序，精选卷的展示数据来自成片。不要提交 JPG、缓存或密钥。`test/fixtures/` 的小图是独立的测试输入，必须保留。

## 发布顺序

同步脚本从进程环境或本地 `.env.r2` 读取 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 和 `R2_BUCKET`。桶操作使用 Cloudflare REST API，凭据只供本地脚本和部署 CLI 使用。禁止使用 `NEXT_PUBLIC_` 前缀存放密钥。

```sh
pnpm sync:media --samples-only
pnpm sync:media --samples-only --apply
pnpm samples:verify
pnpm typecheck && pnpm test && pnpm build
pnpm build:cloudflare
pnpm deploy:cloudflare --dry-run
pnpm deploy:cloudflare
```

1. 样片专用同步只选当前清单列出的文件，校验内容哈希，核对 R2 ETag、MIME 与缓存头。JPEG 全部上传成功才写清单备份。验证命令通过公开域逐张 GET，检查 HTTP 200、CORS、缓存、字节、尺寸和 EXIF。
2. Workers 使用独立的静态导出构建。`scripts/pack-cloudflare.mjs` 生成 `.cloudflare/output/v1`，排除样片二进制和隐藏文件。构建保留中英文页面、静态 OG 图片和宣传页面。Worker 对无语言前缀的页面按 NEXT_LOCALE 和 Accept-Language 跳转。开发用 `.next-dev`，标准生产用 `.next`，Docker 仍用 `BUILD_STANDALONE=1`。静态导出后如需本地 `pnpm start`，先重新执行标准构建。
3. 部署 CLI 需要有 Workers 写权限的登录会话或进程环境变量，默认不会读取 `.env.r2`。首次发布先检查 [Workers 预览站](https://picseal.zhiweio.workers.dev)，再将 Cloudflare 区域路由 `picseal.zhiweio.me/*` 指向 `picseal`。保留原有代理 DNS。路由生效后，同名 Worker 的正式部署也会更新[线上站点](https://picseal.zhiweio.me)。后续发版需要预览隔离时使用独立的预览版本。
4. 核对线上 `/samples/manifest.json` 与本地内容一致且为 no-cache，查看档案墙、详情、工作台测试卷、宣传图和影音播放。确认所有仍服务用户的版本都能读取新样片之后，再单独清理旧对象。

```sh
pnpm sync:media --prune-samples
pnpm sync:media --prune-samples --apply
pnpm samples:verify
```

清理前要求本地整批成片齐全，远端清单、全部成片及其 HTTP 元数据一致。清理范围仅限 `samples/` 直接下属的未引用 JPG。清理不会触碰其他前缀。已缓存的旧文件在浏览器或边缘可能保留到过期。

## 其他媒体与回退

- `pnpm sync:media` 预览所有媒体，带 `--apply` 才写入。没有完整样片缓存时跳过样片和清单，继续其他目录。用 `--only assets/photo-case.glb` 等参数可限定路径，可重复传入。
- R2 自定义域需开启代理和 TLS，允许来源 `*`、方法 GET 和 HEAD、请求头 Range 与 Content-Type。用带 Origin 的请求检查 `Access-Control-Allow-Origin: *`。影音请求 `Range: bytes=0-1023` 应返回 206 和 Content-Range。
- 回退时先恢复旧版对应的 R2 样片，再回滚 Worker 版本或移除专属路由以恢复原始代理目标。可用旧清单、原文件缓存和仓库外的备份还原。切换镜像域需要同步媒体后设置 `NEXT_PUBLIC_MEDIA_BASE` 并重新构建，清空该变量仍会让样片使用默认 CDN。
