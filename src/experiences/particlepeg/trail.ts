/** How long a touch on the picture lasts before the dots are fully back. */
export const TRAIL_SECONDS = 2
/** The share of that time spent swelling; the rest is spent settling. */
const SWELL_SHARE = 0.3
/** How strongly one point marks the trail. Points along a stroke add up. */
const POINT_STRENGTH = 0.2
const MOST_POINTS = 700

const easeOutSine = (amount: number) => Math.sin((amount * Math.PI) / 2)

/** 0 when a trail point is made, 1 at its fullest, 0 again when it has faded. */
export function trailIntensity(ageSeconds: number, lifeSeconds = TRAIL_SECONDS) {
  if (ageSeconds <= 0 || ageSeconds >= lifeSeconds) return 0
  const swell = lifeSeconds * SWELL_SHARE
  return ageSeconds < swell ? easeOutSine(ageSeconds / swell) : easeOutSine(1 - (ageSeconds - swell) / (lifeSeconds - swell))
}

/**
 * How hard a pointer movement pushes, from 0 to 1. `distance` is a share of the view. A still
 * pointer does nothing and a fast stroke pushes fully: one hundredth of the view in one sixtieth of
 * a second is enough. Measured by speed, so displays that report twice as often behave the same.
 */
export function strokeForce(distance: number, seconds: number) {
  if (!(seconds > 0) || !(distance > 0)) return 0
  const perSixtieth = distance / (seconds * 60)
  return Math.min(perSixtieth * perSixtieth * 10000, 1)
}

/** How many evenly spaced points fill a movement, so a fast stroke leaves no gaps. Never fewer than one. */
export function strokeSteps(distance: number, spacing: number, most = 32) {
  if (!(distance > 0) || !(spacing > 0)) return 1
  return Math.min(Math.max(Math.ceil(distance / spacing), 1), most)
}

/**
 * Each point of a movement counts for this much. Slow movements count by the time they took, so the
 * rate of pointer events does not matter; fast ones count by the ground they covered.
 */
export function strokeWeight(distance: number, seconds: number, spacing: number, steps: number) {
  return Math.min(Math.max(seconds * 60, spacing > 0 ? distance / spacing : 0) / Math.max(steps, 1), 1)
}

export interface TrailPoint {
  /** Position as a share of the picture, from the bottom left. */
  x: number
  y: number
  /** Radius at its fullest, as a share of the picture's height. */
  radius: number
  force: number
  weight: number
  age: number
}

/**
 * A small greyscale picture of where the pointer has recently been. Every point is a soft round
 * mark that swells and fades with age; the dots read it to know how far to fly.
 */
export class Trail {
  /** One byte per cell, row by row from the bottom. */
  readonly values: Uint8Array
  private readonly sums: Float32Array
  private points: TrailPoint[] = []
  private isClear = true

  constructor(readonly width: number, readonly height: number) {
    this.values = new Uint8Array(width * height)
    this.sums = new Float32Array(width * height)
  }

  get pointCount() { return this.points.length }

  add(x: number, y: number, radius: number, force: number, weight = 1) {
    if (force <= 0 || weight <= 0 || radius <= 0) return
    this.points.push({ x, y, radius, force, weight, age: 0 })
    if (this.points.length > MOST_POINTS) this.points.shift()
  }

  clear() { this.points.length = 0 }

  /** Ages the points and redraws. Returns whether the picture changed. */
  update(deltaSeconds: number) {
    for (const point of this.points) point.age += deltaSeconds
    this.points = this.points.filter((point) => point.age < TRAIL_SECONDS)
    if (this.points.length === 0 && this.isClear) return false

    const { width, height, sums, values } = this
    sums.fill(0)
    for (const point of this.points) {
      const wanted = point.radius * trailIntensity(point.age) * point.force * height
      if (wanted <= 0.01) continue
      // A mark smaller than a cell is drawn one cell wide and fainter, so it neither vanishes nor flickers.
      const radius = Math.max(wanted, 1)
      const strength = POINT_STRENGTH * point.weight * (wanted / radius) ** 2
      const centreX = point.x * width - 0.5
      const centreY = point.y * height - 0.5
      const firstRow = Math.max(Math.ceil(centreY - radius), 0)
      const lastRow = Math.min(Math.floor(centreY + radius), height - 1)
      const firstColumn = Math.max(Math.ceil(centreX - radius), 0)
      const lastColumn = Math.min(Math.floor(centreX + radius), width - 1)
      for (let row = firstRow; row <= lastRow; row++) {
        for (let column = firstColumn; column <= lastColumn; column++) {
          const distance = Math.hypot(column - centreX, row - centreY) / radius
          if (distance >= 1) continue
          // Full strength in the middle quarter, easing to nothing at the edge.
          const falloff = Math.min((1 - distance) / 0.75, 1)
          sums[row * width + column] += strength * falloff * falloff * (3 - 2 * falloff)
        }
      }
    }
    for (let cell = 0; cell < sums.length; cell++) values[cell] = Math.min(sums[cell], 1) * 255
    this.isClear = this.points.length === 0
    return true
  }
}
