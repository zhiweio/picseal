import { decodeHTML } from 'entities'
import { require } from 'tsx/cjs/api'

const { matchBrand } = require('../../src/core/brands/index.ts', import.meta.url)

export function clean(value) {
  if (typeof value !== 'string') return ''
  return decodeHTML(value.replace(/<[^>]*>/g, ' '))
    .replace(/<[^>]*>|[<>|\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ').trim()
}

export const cc0 = 'https://creativecommons.org/publicdomain/zero/1.0/'
export const publicDomain = 'https://creativecommons.org/publicdomain/mark/1.0/'
const grSpec = 'https://www.ricoh-imaging.co.jp/english/products/gr-3/spec/'

export function licenseInfo(license, url) {
  license = clean(license)
  if (/^public domain$/i.test(license) && (!url || url === publicDomain)) return { license, url: publicDomain }
  if (/^CC0(?: 1\.0)?$/i.test(license) && url === cc0) return { license, url }
  const cc = /^CC (BY(?:-SA)?) (1\.0|2\.0|2\.5|3\.0|4\.0)$/i.exec(license)
  if (cc && url === `https://creativecommons.org/licenses/${cc[1].toLowerCase()}/${cc[2]}/`) return { license, url }
}

const excluded = /\b(?:museums?|paintings?|reproductions?|plaques?|graves?|gravestones?|cemeter(?:y|ies)|funerals?|screenshots?|scans?|scann(?:ed|ing)|documents?|maps?|diagrams?|logos?|specimens?|coins?|stamps?|postcards?|engravings?|illustrations?|lithographs?|graffiti|portraits? of paintings|sculptures?|tombs?|headstones?|manuscripts?|drawings?|reprints?|fossils?|artworks?|posters?|inscriptions?|taxidermy|statues?|flags?|herbari(?:um|a)|memorials?|signboards?|collages?|photomontages?|composites?|renders?|dioramas?|models? of|museum\w+|musée\w*|museo\w*|gemälde\w*|музей\w*)\b|博物馆|博物館|翻拍|扫描|墓碑|纪念碑|標本|标本|油画|画作|郵票|邮票/iu

export function rejectedSubject(...fields) {
  return fields.some(value => excluded.test(clean(value).replace(/_/g, ' ')))
}

function rational(x) {
  if (typeof x === 'number') return x
  if (typeof x !== 'string' || !/^\d+(?:\.\d+|\/\d+)?$/.test(x)) return NaN
  const [numerator, denominator = 1] = x.split('/').map(Number)
  return numerator / denominator
}

function cameraText(value) {
  return typeof value === 'string' && /^[\x20-\x7e]+$/.test(value)
    && !/^(?:unknown.*|n\/a|none|null|undefined|not defined|manual lens|0+|[-.? ]+)$/i.test(value.trim())
    && /[a-z0-9]/i.test(value) && !/[<>?]/.test(value)
}

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(value)) return false
  const stamp = value.slice(0, 10).replaceAll(':', '-') + 'T' + value.slice(11) + '.000Z'
  const date = new Date(stamp)
  return Number.isFinite(+date) && date.toISOString() === stamp && date.getUTCFullYear() >= 1970
    && +date <= Date.now() + 86400000
}

export function camera(raw) {
  const { Make, Model, DateTimeOriginal } = raw
  const FocalLength = rational(raw.FocalLength)
  let LensModel = raw.LensModel
  let inferred
  // Only these two fixed-lens bodies, and only with a matching original focal length.
  if (!LensModel && /^(?:RICOH IMAGING COMPANY, LTD\.|RICOH)$/i.test(Make)) {
    if (/^RICOH GR III$/i.test(Model) && FocalLength === 18.3) LensModel = 'GR LENS 18.3mm F2.8'
    if (/^RICOH GR IIIx$/i.test(Model) && [26, 26.1].includes(FocalLength)) LensModel = 'GR LENS 26.1mm F2.8'
    if (LensModel) inferred = grSpec
  }
  if (![Make, Model, LensModel].every(cameraText) || !validDate(DateTimeOriginal)) return
  const brand = matchBrand(Make, Model)
  if (!brand || !matchBrand(Make) || !/(?:\d|\bGR II(?:I[xX]?)?\b|\bZ f\b)/i.test(Model) || (!/\d/.test(LensModel) || /--|^0+(?:\.0+)? ?mm/i.test(LensModel))) return
  const FNumber = rational(raw.FNumber)
  const ExposureTime = rational(raw.ExposureTime)
  // Some cameras write a SHORT array with zero padding (e.g. [100, 0]).
  const speed = raw.ISOSpeedRatings ?? raw.ISO
  const ISO = rational((ArrayBuffer.isView(speed) || Array.isArray(speed)) &&
    speed.slice(1).every(n => n === 0) ? speed[0] : speed)
  if (![FocalLength, FNumber, ExposureTime, ISO].every(n => Number.isFinite(n) && n > 0)) return
  if (!Number.isInteger(ISO) || ISO >= 65535 || FNumber > 128 || FocalLength > 5000) return
  return {
    brand: brand.id, Make: Make.trim(), Model: Model.trim(), LensModel: LensModel.trim(),
    DateTimeOriginal, FocalLength, FNumber, ExposureTime, ISO, inferred
  }
}

export function authorKey(artist) {
  return artist.normalize('NFKC').toLowerCase()
    .replace(/ from .*$|\s*\(.*?\)/g, '').replace(/\s+/g, ' ').trim()
}

export function knownAuthor(artist) {
  const key = authorKey(clean(artist))
  return !!key && !/^(?:public domain|anonymous|unknown|n\/a|cc0|none)$/i.test(key)
}

export function checkCollection(photos) {
  const counts = new Map()
  const seen = new Set()
  const brands = new Set()
  let portraits = 0
  for (const photo of photos) {
    if (!knownAuthor(photo.artist) || !clean(photo.title) || !licenseInfo(photo.license, photo.url) ||
        rejectedSubject(photo.title) || !/^[a-f0-9]{64}$/.test(photo.sha256)) throw new Error(`Invalid credit or photo: ${photo.id}`)
    const artist = authorKey(photo.artist)
    const count = (counts.get(artist) ?? 0) + 1
    const shoot = [artist, photo.Model, photo.DateTimeOriginal.slice(0, 10)].join(':')
    if (count > 3) throw new Error(`Too many works by ${artist}`)
    if (seen.has(shoot) || seen.has(photo.sha256) || seen.has(photo.id)) throw new Error(`Repeated image or shoot: ${photo.title}`)
    counts.set(artist, count)
    seen.add(photo.id)
    seen.add(shoot)
    seen.add(photo.sha256)
    brands.add(photo.brand)
    if (photo.width < photo.height) portraits++
  }
  const required = ['leica', 'nikon', 'canon', 'sony', 'fujifilm', 'hasselblad', 'ricoh',
    'olympus', 'panasonic', 'pentax', 'apple']
  for (const brand of required) if (!brands.has(brand)) throw new Error(`Missing brand: ${brand}`)
  if (portraits < photos.length * 0.2 || portraits > photos.length * 0.45) throw new Error('Check portrait ratio')
}

function cell(text) {
  return clean(text).replace(/([\\[\]*_`])/g, '\\$1')
}

export function credits(photos) {
  return [
    '# 示例照片署名 / Sample Photo Credits',
    '',
    '每张照片均经旋转校正、缩放、JPEG 重编码和 EXIF 精简。点击作品标题可查看原作。',
    'Photos were auto-oriented, resized and re-encoded with reduced EXIF. Each retains its listed license. Titles link to the originals.',
    '',
    '[旧版宣传素材与测试夹具 / Retained artwork and fixtures](docs/retained-photo-credits.md)',
    '',
    '| 文件 / File | 机型 / Camera | 作者 / Author | 许可 / License | 原作 / Source |',
    '|---|---|---|---|---|',
    ...photos.map(p => {
      const rights = licenseInfo(p.license, p.url)
      const spec = p.inferred ? ` [固定镜头 / Lens spec](${p.inferred})` : ''
      return `| ${p.file} | ${cell(p.Model)}${spec} | ${cell(p.artist)} | [${cell(rights.license)}](${rights.url}) | [${cell(p.title)}](${new URL(p.source).href}) |`
    }),
    ''
  ].join('\n')
}
