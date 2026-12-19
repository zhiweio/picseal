import { afterEach, describe, it, expect, vi } from 'vitest'
import { RenderPool, TaskCancelled } from './pool'
import type { WorkerRequest } from './protocol'

class WorkerStub extends EventTarget {
  static all: WorkerStub[] = []
  sent: WorkerRequest[] = []
  constructor() {
    super()
    WorkerStub.all.push(this)
  }
  terminate = vi.fn()
  postMessage(r: WorkerRequest) {
    this.sent.push(r)
  }
  respond() {
    this.dispatchEvent(
      new MessageEvent('message', { data: { id: this.sent.at(-1)?.id, ok: true, kind: 'thumbnail' } })
    )
  }
}
const request = { kind: 'thumbnail' as const, file: new Blob([]) as File, longEdge: 100 }

describe('render pool', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    WorkerStub.all = []
  })
  it('replaces a crashed worker once and leaves neighbouring jobs intact', async () => {
    vi.stubGlobal('Worker', WorkerStub)
    const pool = new RenderPool(2)
    const failed = pool.run(request)
    const ok = pool.run(request)
    const third = pool.run(request)
    const fourth = pool.run(request)
    WorkerStub.all[0]!.dispatchEvent(new Event('error'))
    await expect(failed).rejects.toThrow()
    expect(pool.size).toBe(2)
    expect(pool.busy).toBe(2)
    expect(pool.queued).toBe(1)
    expect(WorkerStub.all[2]?.sent.length).toBe(1)
    WorkerStub.all[1]!.respond()
    WorkerStub.all[2]!.respond()
    WorkerStub.all[1]!.respond()
    await Promise.all([ok, third, fourth])
    expect(pool.busy).toBe(0)
    pool.terminate()
  })
  it('cancels queued work without stopping the active renderer', async () => {
    vi.stubGlobal('Worker', WorkerStub)
    const pool = new RenderPool(1)
    const ctrl = new AbortController()
    const active = pool.run(request)
    const stale = pool.run(request, ctrl.signal)
    ctrl.abort()
    await expect(stale).rejects.toBeInstanceOf(TaskCancelled)
    expect(pool.queued).toBe(0)
    expect(pool.busy).toBe(1)
    pool.terminate()
    await expect(active).rejects.toBeInstanceOf(TaskCancelled)
  })
})
