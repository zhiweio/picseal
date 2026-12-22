import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import exifr from 'exifr'
import piexif from 'piexifjs'
import sharp from 'sharp'
import { require } from 'tsx/cjs/api'
import { cache, cached, request } from './http.mjs'
import { camera } from './selection.mjs'

const { readPhotoMeta, formatParams, formatDate } = require('../../src/core/exif/reader.ts', import.meta.url)
const pick = ['Make', 'Model', 'LensModel', 'FocalLength', 'FNumber', 'ExposureTime', 'ISO', 'DateTimeOriginal']
const read = async bytes => camera(await exifr.parse(bytes, { pick, reviveValues: false }) ?? {})
export const digest = bytes => createHash('sha256').update(bytes).digest('hex')

export async function verify(bytes, expected) {
  const raw = await read(bytes)
  // exifr on Node takes a Buffer. In the browser readPhotoMeta receives a Blob.
  const meta = await readPhotoMeta(bytes)
  if (!raw || raw.inferred || !meta.modelPretty || !meta.lens || !meta.dateTimeOriginal ||
      meta.brandId !== raw.brand || meta.make !== raw.Make || meta.model !== raw.Model ||
      meta.focalLength !== raw.FocalLength || meta.fNumber !== raw.FNumber ||
      meta.iso !== raw.ISO || meta.exposureTime !== raw.ExposureTime ||
      formatDate(meta.dateTimeOriginal, 'YYYY:MM:dd HH:mm:ss') !== raw.DateTimeOriginal ||
      !/^\S+mm f\/\S+ \S+s ISO\d+$/.test(formatParams(meta)) ||
      /[\ufffd\p{Cc}]/u.test(meta.modelPretty + meta.lens)) throw new Error('Incomplete photo metadata')
  if (expected && !pick.every(key => raw[key] === expected[key])) throw new Error('EXIF changed in conversion')
  const { width, height, format } = await sharp(bytes).metadata()
  if (format !== 'jpeg' || Math.max(width, height) !== 1600 || meta.width !== width || meta.height !== height) {
    throw new Error('Unexpected JPEG dimensions')
  }
  const label = {
    model: meta.model, lens: meta.lens, params: formatParams(meta),
    taken: formatDate(meta.dateTimeOriginal, 'YYYY-MM-dd HH:mm:ss')
  }
  return { ...raw, width, height, label }
}

function inject(jpeg, size, tags, exifBlock) {
  const I = piexif.ImageIFD
  const E = piexif.ExifIFD
  const source = piexif.load(exifBlock.toString('binary')).Exif
  const exif = {
    [E.LensModel]: tags.LensModel,
    [E.DateTimeOriginal]: tags.DateTimeOriginal,
    [E.ISOSpeedRatings]: tags.ISO,
    [E.PixelXDimension]: size.width,
    [E.PixelYDimension]: size.height,
    [E.ExifVersion]: '0232'
  }
  for (const key of [E.FocalLength, E.ExposureTime, E.FNumber]) exif[key] = source[key]
  const focal35 = source[E.FocalLengthIn35mmFilm]
  if (Number.isInteger(focal35) && focal35 > 0 && focal35 < 65535) exif[E.FocalLengthIn35mmFilm] = focal35
  const data = piexif.dump({
    '0th': { [I.Make]: tags.Make, [I.Model]: tags.Model, [I.Orientation]: 1, [I.Software]: 'PICSEAL' },
    Exif: exif
  })
  return Buffer.from(piexif.insert(data, jpeg.toString('binary')), 'binary')
}

async function fetchBytes(url, limit, partial = false) {
  const response = await request(url, partial ? { Range: `bytes=0-${limit - 1}` } : {})
  const reader = response.body.getReader()
  const chunks = []
  let length = 0
  try {
    if (!partial && Number(response.headers.get('content-length')) > limit) throw new Error('Original too large')
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit && !partial) throw new Error('Original too large')
      chunks.push(value)
      if (partial && length >= limit) break
    }
    return Buffer.concat(chunks).subarray(0, limit)
  } finally {
    await reader.cancel()
  }
}

export async function preflight(photo) {
  const path = join(cache, 'headers', digest(photo.original))
  const header = await cached(path, () => fetchBytes(photo.original, 128 * 1024, true))
  const tags = await read(header)
  if (!tags) throw new Error('Original EXIF incomplete or invalid')
  return { header, tags }
}

export async function develop(photo) {
  const { header, tags } = await preflight(photo)
  const path = join(cache, 'originals', digest(photo.original) + '.jpg')
  const original = await cached(path, () => fetchBytes(photo.original, 90 * 1024 ** 2))
  const sha256 = digest(original)
  if (photo.sha256 && sha256 !== photo.sha256) throw new Error('Original changed since review')
  if (!original.subarray(0, header.length).equals(header)) throw new Error('JPEG does not match preflight')
  const input = sharp(original)
  const { width, height, exif } = await input.metadata()
  if (!(Math.max(width, height) >= 2400) || Math.max(width, height) / Math.min(width, height) > 2.5) throw new Error('Small original')
  const { data, info } = await input.rotate().resize(1600, 1600, { fit: 'inside' })
    .jpeg({ quality: 81, mozjpeg: true }).toBuffer({ resolveWithObject: true })
  const { channels } = await sharp(data).stats()
  if (!channels.every(ch => Number.isFinite(ch.stdev)) || Math.max(...channels.map(ch => ch.max - ch.min)) < 32) {
    throw new Error('Flat image')
  }
  const output = inject(data, info, tags, exif)
  const checked = await verify(output, tags)
  const slug = tags.Model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const model = slug.startsWith(tags.brand + '-') ? slug : tags.brand + '-' + slug
  const file = `${model}-${photo.id}-${digest(output).slice(0, 8)}.jpg`
  await mkdir(cache, { recursive: true })
  await writeFile(join(cache, file), output)
  return { ...photo, ...checked, inferred: tags.inferred, sha256, file, bytes: output.length }
}
