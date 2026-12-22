import { access, copyFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  cleanBuildOutputDir, getWorkerAssetsDir, getWorkerBundleDir,
  writeAssets, writeRootConfig, writeWorkerConfig
} from '@cloudflare/build-output-utils'

const root = resolve(import.meta.dirname, '..')
const sourceDirectory = join(root, 'out')
for (const file of ['en.html', 'zh.html', 'zh/studio.html', 'en/studio.html', 'samples/manifest.json']) {
  await access(join(sourceDirectory, file))
}
await cleanBuildOutputDir(root)
await writeRootConfig({ root, buildContext: { isPreview: false } })
await writeWorkerConfig({
  root,
  config: {
    name: 'picseal',
    compatibilityDate: '2026-12-22',
    assets: {
      notFoundHandling: '404-page',
      runWorkerFirst: ['/', '/studio', '/studio/', '/cinema', '/cinema/', '/about', '/about/']
    },
    observability: {
      enabled: true,
      logs: { enabled: true, headSamplingRate: 0.1 },
      traces: { enabled: true, headSamplingRate: 0.01 }
    }
  },
  manifest: { type: 'complete', mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm' } } }
})
await mkdir(getWorkerBundleDir(root), { recursive: true })
await copyFile(join(root, 'cloudflare/worker.mjs'), join(getWorkerBundleDir(root), 'worker.mjs'))
await writeAssets({
  root, sourceDirectory,
  filter: path => !/(^|\/)\./.test(path) && (!path.startsWith('samples/') || path === 'samples/manifest.json')
})
await copyFile(join(root, 'cloudflare/_headers'), join(getWorkerAssetsDir(root), '_headers'))
