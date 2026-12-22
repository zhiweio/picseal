# 测试夹具 / Test Fixtures

`writer.test.ts` 需要两张小体积 JPEG：

| 文件 | 说明 |
|---|---|
| `exif-sony.jpg` | 含 Sony ILCE-7RM3 测试 EXIF 的 JPEG（长边 800px，EXIF 保留、Orientation 已归零） |
| `target.jpg` | 无 EXIF 的普通 JPEG（长边 800px），作为 EXIF 拷贝目标 |

两份测试文件的像素来自同一张[波士顿马拉松照片](../../docs/retained-photo-credits.md)，索尼参数是测试数据。夹具独立入库，不随线上样片轮换。请保留这两个二进制文件。
