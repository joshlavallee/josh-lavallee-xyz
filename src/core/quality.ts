export interface QualityLimits { minimum: number; maximum: number }

/**
 * Adjusts render resolution to hold a smooth frame rate. After a drop the ceiling is lowered
 * slightly, which stops it bouncing between two resolutions. Full sharpness is tried again after a
 * long smooth spell, less often each time it turns out to be too much.
 */
export class AdaptiveResolution {
  pixelRatio: number
  private ceiling: number
  private elapsed = 0
  private frames = 0
  private calmWindows = 0
  private windowsUntilRetry = 120 // 90 seconds
  private settling = 0

  constructor(private readonly limits: QualityLimits) {
    this.pixelRatio = limits.maximum
    this.ceiling = limits.maximum
  }

  /** A new scene deserves a fresh start, and its first moments of loading say nothing about its speed. */
  startScene() {
    this.ceiling = this.limits.maximum
    this.settling = 1
    this.elapsed = this.frames = this.calmWindows = 0
    this.windowsUntilRetry = 120
  }

  /** Returns true when the resolution changed. */
  sample(deltaSeconds: number): boolean {
    if (deltaSeconds > 0.25) return false // tab switch or a one-off stall
    if (this.settling > 0) {
      this.settling -= deltaSeconds
      return false
    }
    this.elapsed += deltaSeconds
    this.frames += 1
    if (this.elapsed < 0.75) return false

    const averageMs = (this.elapsed / this.frames) * 1000
    this.elapsed = 0
    this.frames = 0
    const previous = this.pixelRatio

    if (averageMs > 21) {
      this.calmWindows = 0
      this.ceiling = Math.max(this.limits.minimum, this.pixelRatio * 0.95)
      this.pixelRatio = Math.max(this.limits.minimum, this.pixelRatio * (averageMs > 32 ? 0.7 : 0.85))
    } else if (averageMs < 17.5) {
      this.calmWindows += 1
      const isAtCeiling = this.pixelRatio >= this.ceiling
      if (isAtCeiling && this.ceiling < this.limits.maximum && this.calmWindows >= this.windowsUntilRetry) {
        this.ceiling = Math.min(this.limits.maximum, this.ceiling * 1.1)
        this.windowsUntilRetry *= 2
      }
      if (!isAtCeiling && this.calmWindows >= 4) {
        this.calmWindows = 0
        this.pixelRatio = Math.min(this.ceiling, this.pixelRatio * 1.1)
      }
    }
    return Math.abs(previous - this.pixelRatio) > 0.01
  }
}

export type QualityTier = 'high' | 'low'

export function detectTier(): QualityTier {
  const isTouch = matchMedia('(pointer: coarse)').matches
  return isTouch || (navigator.hardwareConcurrency ?? 8) <= 4 ? 'low' : 'high'
}
