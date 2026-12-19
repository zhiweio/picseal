import { formatDate } from './exif/reader'
import type { OutputSettings, PhotoMeta } from './types'

export function outputName(
  file: { name: string },
  meta: PhotoMeta,
  settings: OutputSettings,
  index: number
): string {
  const base = file.name.replace(/\.[^.]+$/, '').replace(/[\\/]/g, '_') || 'frame'
  const date = meta.dateTimeOriginal
  const captured = date && Number.isFinite(date.getTime()) ? date : undefined
  let stem = base
  switch (settings.naming) {
    case 'datetime':
      if (captured) stem = formatDate(captured, 'YYYYMMdd_HHmmss')
      break
    case 'index':
      stem = String(index + 1).padStart(4, '0')
      break
    case 'sequence':
      stem = [captured && formatDate(captured, 'YYYYMMdd'), String(index + 1).padStart(3, '0'), base]
        .filter(Boolean)
        .join('_')
      break
  }
  return stem + '.' + (settings.format === 'jpeg' ? 'jpg' : settings.format)
}

/** ZIP recipients may extract to a case-insensitive volume. Never overwrite another frame. */
export function distinctNames(names: string[]) {
  const used = new Set<string>()
  return names.map((name, i) => {
    let candidate = name
    let n = i + 1
    while (used.has(candidate.toLowerCase())) candidate = String(n++).padStart(4, '0') + '_' + name
    used.add(candidate.toLowerCase())
    return candidate
  })
}
