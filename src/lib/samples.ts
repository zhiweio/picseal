import { mediaUrl } from '@/core/media-url'
import { usePhotos } from '@/stores/photos'

/** Bundled originals with attribution in CREDITS.md. The first six are a mixed-format test roll. */
export const negatives = [
  'leica-m11-11',
  'nikon-z-8-04',
  'fujifilm-x-t5-11',
  'sony-ilce-7rm3-02',
  'canon-eos-5d-mark-iii-01',
  'hasselblad-x2d-100c-14',
  'ricoh-gr-iiix-10',
  'leica-m10-02',
  'panasonic-lumix-dc-s5-16',
  'fujifilm-x100v-06',
  'canon-eos-r5-13',
  'sony-ilce-7rm3-06',
  'nikon-z-8-16',
  'om-system-om-1-04',
  'leica-m11-13',
  'hasselblad-x2d-100c-06',
  'nikon-z-6-iii-05',
  'fujifilm-x100v-01',
  'sony-ilce-7rm5-07',
  'leica-m10-09'
] as const

interface SampleEntry {
  id: string
  file: string
}

export async function loadSampleList(signal?: AbortSignal): Promise<SampleEntry[]> {
  try {
    const res = await fetch(mediaUrl('/samples/manifest.json'), { cache: 'no-cache', signal })
    if (res.ok) {
      const list: SampleEntry[] = await res.json()
      if (
        Array.isArray(list) &&
        list.length >= negatives.length &&
        list.every((item) => typeof item?.id === 'string' && /^[\w-]+\.jpg$/i.test(item.file))
      )
        return list
    }
  } catch {
    signal?.throwIfAborted()
  }
  return negatives.map((id) => ({ id, file: id + '.jpg' }))
}

/** Only accepts a bundled filename. A user filename must never become a request. */
export async function sampleFile(name: string, signal?: AbortSignal): Promise<File> {
  if (!/^[\w-]+\.jpg$/i.test(name)) throw new Error('Invalid sample')
  const res = await fetch(mediaUrl('/samples/' + name), { signal })
  if (!res.ok) throw new Error(name)
  const blob = await res.blob()
  if (!blob.type.startsWith('image/')) throw new Error('Invalid sample response')
  return new File([blob], name, { type: 'image/jpeg' })
}

export async function addRoll(count: 6 | 20, signal?: AbortSignal) {
  const manifest = await loadSampleList(signal)
  const available = new Map(manifest.map((item) => [item.id, item.file]))
  const selected = negatives
    .slice(0, count)
    .map((id) => available.get(id))
    .filter((file): file is string => !!file)
  const names = [...new Set([...selected, ...available.values()])]
  const originals = await Promise.all(names.slice(0, count).map((name) => sampleFile(name, signal)))
  signal?.throwIfAborted()
  return usePhotos.getState().addFiles(originals)
}

export async function ingest(files: File[]) {
  const { added } = await usePhotos.getState().addFiles(files)
  if (!added) throw new Error('No supported photos')
  const state = usePhotos.getState()
  const first = state.items.at(-added)
  if (first) state.setCurrent(first.id)
}
