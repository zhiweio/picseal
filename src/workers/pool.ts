import type { WorkerRequest, WorkerResponse } from './protocol'

type Task = {
  request: WorkerRequest
  resolve: (value: WorkerResponse) => void
  reject: (err: Error) => void
  signal?: AbortSignal
  detach?: () => void
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
export type TaskRequest = DistributiveOmit<WorkerRequest, 'id'>

export class TaskCancelled extends Error {
  constructor() {
    super('cancelled')
    this.name = 'TaskCancelled'
  }
}

/** One bitmap at a time per worker. A failed worker must not invalidate its neighbours. */
export class RenderPool {
  private readonly workers = new Set<Worker>()
  private readonly idle: Worker[] = []
  private readonly queue: Task[] = []
  private readonly pending = new Map<Worker, Task>()
  private nextId = 0

  constructor(size = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 1))) {
    for (let i = 0; i < size; i += 1) this.spawn()
  }

  private spawn() {
    const worker = new Worker(new URL('./render.worker.ts', import.meta.url), {
      type: 'module',
      name: 'picseal-render'
    })
    this.workers.add(worker)
    this.idle.push(worker)
    worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const response = event.data
      const task = this.pending.get(worker)
      if (!task || task.request.id !== response.id) return
      this.pending.delete(worker)
      this.idle.push(worker)
      if (task.signal?.aborted) task.reject(new TaskCancelled())
      else if (response.ok) task.resolve(response)
      else task.reject(new Error(response.error))
      this.drain()
    })
    worker.addEventListener('error', (event) => {
      if (!this.workers.delete(worker)) return
      const task = this.pending.get(worker)
      const error = new Error(event.message || 'Worker unavailable')
      this.pending.delete(worker)
      const index = this.idle.indexOf(worker)
      if (index >= 0) this.idle.splice(index, 1)
      worker.terminate()
      // Do not keep respawning a script that fails before it accepts work.
      if (task) {
        task.reject(error)
        this.spawn()
      } else if (!this.size) {
        this.clearQueue(error)
      }
      this.drain()
    })
  }

  run(request: TaskRequest, signal?: AbortSignal): Promise<WorkerResponse> {
    if (signal?.aborted) return Promise.reject(new TaskCancelled())
    if (!this.size) return Promise.reject(new Error('Worker unavailable'))
    const id = 't' + ++this.nextId
    return new Promise<WorkerResponse>((resolve, reject) => {
      const task: Task = { request: { ...request, id }, resolve, reject, signal }
      if (signal) {
        const cancel = () => {
          const index = this.queue.indexOf(task)
          if (index >= 0) this.queue.splice(index, 1)
          reject(new TaskCancelled())
        }
        signal.addEventListener('abort', cancel, { once: true })
        task.detach = () => signal.removeEventListener('abort', cancel)
      }
      // The active loupe should not wait for a roll of hundreds of thumbnails.
      if (request.kind === 'preview' && request.maxLongEdge >= 1000) this.queue.unshift(task)
      else this.queue.push(task)
      this.drain()
    })
  }

  private clearQueue(reason: Error) {
    for (const task of this.queue.splice(0)) {
      task.detach?.()
      task.reject(reason)
    }
  }

  private drain(): void {
    while (this.queue.length && this.idle.length) {
      const task = this.queue.shift()!
      const worker = this.idle.shift()!
      task.detach?.()
      this.pending.set(worker, task)
      try {
        worker.postMessage(task.request)
      } catch (e) {
        this.pending.delete(worker)
        this.idle.push(worker)
        task.reject(e instanceof Error ? e : new Error(String(e)))
      }
    }
  }

  get size(): number {
    return this.workers.size
  }
  get busy(): number {
    return this.pending.size
  }
  get queued(): number {
    return this.queue.length
  }

  terminate(): void {
    const error = new TaskCancelled()
    this.clearQueue(error)
    for (const task of this.pending.values()) task.reject(error)
    this.pending.clear()
    for (const worker of this.workers) worker.terminate()
    this.workers.clear()
    this.idle.length = 0
  }
}

let shared: RenderPool | null = null

export function getRenderPool(): RenderPool {
  if (!shared || !shared.size) shared = new RenderPool()
  return shared
}
