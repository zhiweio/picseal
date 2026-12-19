import { beforeEach, describe, it, expect, vi } from 'vitest'
import { BUILTIN_TEMPLATES } from '@/core/templates/builtin'
import type { TaskRequest } from '@/workers/pool'
import type { WorkerResponse } from '@/workers/protocol'
import { queueSummary, useQueue } from './queue'

const { run } = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock('@/workers/pool', () => ({ getRenderPool: () => ({ size: 2, run }) }))
vi.mock('@/lib/resize-kernel', () => ({ getResizeKernel: () => 'pica' }))

const photos = Array.from({ length: 5 }, (_, n) => ({
  name: String(n) + '.jpg',
  id: String(n),
  file: new Blob([]) as File,
  size: 1,
  metaStatus: 'ok' as const
}))
const start = () =>
  useQueue.getState().start(
    photos,
    BUILTIN_TEMPLATES[0]!,
    {
      format: 'jpeg',
      longEdge: 0,
      naming: 'index',
      quality: 1,
      keepExif: true
    },
    'test'
  )
const ok = (i: number): WorkerResponse => ({
  ok: true,
  kind: 'export',
  id: String(i),
  filename: i + '.jpg',
  blob: new Blob(['test'])
})
const drain = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('batch dispatch', () => {
  beforeEach(() => {
    useQueue.getState().reset()
    run
      .mockReset()
      .mockImplementation(async (req: TaskRequest) => ok(req.kind === 'export' ? req.index : 0))
  })
  it('dispatches only available slots and pauses at a frame boundary', async () => {
    start()
    expect(useQueue.getState().frames.map((f) => f.status)).toEqual([
      'rendering',
      'rendering',
      'pending',
      'pending',
      'pending'
    ])
    useQueue.getState().pause()
    await drain()
    expect(run).toHaveBeenCalledTimes(2)
    expect(queueSummary(useQueue.getState().frames)).toMatchObject({ pending: 3, done: 2 })
    expect(useQueue.getState().running).toBe(true)
    useQueue.getState().resume()
    await drain()
    expect(queueSummary(useQueue.getState().frames)).toMatchObject({ pending: 0, done: 5 })
    expect(useQueue.getState().finishedAt).toBeTypeOf('number')
    expect(run.mock.calls[4]?.[0]).toMatchObject({ resizeKernel: 'pica', index: 4 })
  })
  it('ignores stale completions even when a new batch uses the same IDs', async () => {
    let settle!: (r: WorkerResponse) => void
    run.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          settle = resolve
        })
    )
    start()
    useQueue.getState().cancel()
    expect(queueSummary(useQueue.getState().frames).cancelled).toBe(5)
    start()
    await drain()
    settle(ok(999))
    await drain()
    expect(useQueue.getState().frames[0]?.filename).toBe('0.jpg')
    expect(useQueue.getState().running).toBe(false)
  })
  it('retries the failed file at its original index', async () => {
    run.mockResolvedValueOnce(ok(0)).mockRejectedValueOnce(new Error('retry'))
    start()
    await drain()
    expect(queueSummary(useQueue.getState().frames).failed).toBe(1)
    useQueue.getState().retryFailed()
    await drain()
    expect(run).toHaveBeenCalledTimes(6)
    expect(useQueue.getState().frames[1]?.filename).toBe('1.jpg')
    expect(queueSummary(useQueue.getState().frames).done).toBe(5)
  })
})
