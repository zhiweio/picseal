/** Only shipped demo assets reach the CDN. User photos and portfolio blobs stay local. */
const APP_SERVED = new Set(['/samples/manifest.json', '/cinema/CREDITS.md', '/audio/CREDITS.md'])
const MEDIA_BASE = (process.env.NEXT_PUBLIC_MEDIA_BASE ?? '').replace(/\/+$/, '')
const CDN = MEDIA_BASE || 'https://media.zhiweio.me'

export function mediaUrl(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/_next/')) return path
  const pathname = path.split(/[?#]/, 1)[0] ?? ''
  if (APP_SERVED.has(pathname)) return path
  if (/^\/samples\/[\w-]+\.jpg$/i.test(pathname)) return CDN + path
  // Use R2's byte-range responses for seeking in the static Workers build.
  if (process.env.BUILD_CLOUDFLARE === '1' && /^\/(?:audio|cinema)\/[\w-]+\.(?:mp3|mp4|m4a)$/.test(pathname)) {
    return CDN + path
  }
  if (!MEDIA_BASE || !/^\/(?:assets|audio|brands|cinema|fonts)\//.test(pathname)) return path
  // R2 stores each geometry revision separately so older deployments keep their own mesh.
  return (
    MEDIA_BASE +
    path.replace(/^\/assets\/photo-case\.glb\?v=([a-f0-9]{12})$/, '/assets/photo-case.$1.glb')
  )
}
