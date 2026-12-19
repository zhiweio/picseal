// The brackets, focus line and reveal share the cover's projected coordinates.
// Hold just long enough for the rack to settle before opening the clear aperture.
const HOLD_SECONDS = 0.22
const SWEEP_SECONDS = 1.46

export class DecryptionController {
  clarity = 0
  private active = false
  private elapsed = 0
  private start = 0

  get clear(): boolean {
    return this.active && this.clarity === 1
  }

  enter(alreadyClear = false): void {
    if (this.active) return
    this.active = true
    this.elapsed = 0
    this.start = this.clarity
    if (alreadyClear) this.clarity = 1
  }

  leave(): void {
    this.active = false
  }

  select(clarity = 0): void {
    this.leave()
    this.clarity = clarity
  }

  update(dt: number, ready: boolean, reduced: boolean): void {
    if (reduced) {
      this.clarity = this.active ? 1 : 0
      return
    }
    const delta = Math.max(0, dt)
    if (!this.active) {
      this.clarity *= Math.exp(-delta * 9)
      if (this.clarity < 0.0001) this.clarity = 0
    } else if (ready && !this.clear) {
      this.elapsed += delta
      const x = Math.min(1, Math.max(0, (this.elapsed - HOLD_SECONDS) / SWEEP_SECONDS))
      // Nearly constant speed within the print. Ease across the unprinted rim.
      this.clarity = this.start + (1 - this.start) * x * (0.72 + 0.28 * x * (3 - 2 * x))
    }
  }
}
