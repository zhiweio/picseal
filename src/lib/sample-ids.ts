import featured from './featured-samples.json'

export const sampleIds = featured.ids
export const sampleLabels = featured.labels
export const SAMPLE_FILE = /^[\w-]+-[0-9a-f]{8}\.jpg$/i

export function samplePath(role: keyof typeof sampleIds) {
  return `/samples/${sampleIds[role]}.jpg`
}
