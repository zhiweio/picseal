import { mediaUrl } from '@/core/media-url'
import { usePhotos } from '@/stores/photos'
import { sampleIds, SAMPLE_FILE } from './sample-ids'

/** First six frames alternate landscape and portrait for the studio test roll. */
export const negatives = Object.values(sampleIds)

interface SampleEntry {
  id: string
  file: string
}

export async function loadSampleList(signal?: AbortSignal): Promise<SampleEntry[]> {
  try {
    const res = await fetch(mediaUrl('/samples/manifest.json?v=2'), { cache: 'no-cache', signal })
    if (res.ok) {
      const list: SampleEntry[] = await res.json()
      if (
        Array.isArray(list) &&
        list.length >= negatives.length &&
        list.every((item) => typeof item?.id === 'string' && item.file === item.id + '.jpg' && SAMPLE_FILE.test(item.file))
      )
        return list
    }
  } catch {
    signal?.throwIfAborted()
  }
  return negatives.map((id) => ({ id, file: id + '.jpg' }))
}

/** Only accepts a versioned sample filename. A user filename must never become a request. */
export async function sampleFile(name: string, signal?: AbortSignal): Promise<File> {
  if (!SAMPLE_FILE.test(name)) throw new Error('Invalid sample')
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
