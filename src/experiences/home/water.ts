/** Slow rolling swell. The same numbers drive the shader and the floating objects. */
export const SWELL = [
  { directionX: 0.8, directionZ: 0.6, frequency: 0.42, speed: 0.7, amplitude: 0.26 },
  { directionX: -0.5, directionZ: 0.87, frequency: 0.71, speed: 0.95, amplitude: 0.16 },
  { directionX: 0.98, directionZ: -0.17, frequency: 1.23, speed: 1.3, amplitude: 0.07 },
  { directionX: 0.2, directionZ: 0.98, frequency: 1.9, speed: 1.7, amplitude: 0.035 },
] as const

export function swellHeight(x: number, z: number, time: number) {
  let height = 0
  for (const wave of SWELL) {
    height += Math.sin((x * wave.directionX + z * wave.directionZ) * wave.frequency + time * wave.speed) * wave.amplitude
  }
  return height
}

const WAVE_SPEED = 4.2
const DAMPING = 0.55
const RESTORE = 0.5

/** Two-dimensional wave equation on a grid: disturbances really travel, cross and fade. */
export class WaterSurface {
  readonly heights: Float32Array<ArrayBuffer>
  /** Vertical speed of each cell. */
  readonly velocities: Float32Array
  private readonly spacing: number

  constructor(readonly cells: number, readonly extent: number) {
    this.heights = new Float32Array(cells * cells)
    this.velocities = new Float32Array(cells * cells)
    this.spacing = extent / (cells - 1)
  }

  step(delta: number) {
    const { cells, heights, velocities } = this
    const tension = (WAVE_SPEED * WAVE_SPEED) / (this.spacing * this.spacing)
    const decay = Math.exp(-DAMPING * delta)
    for (let row = 1; row < cells - 1; row++) {
      for (let column = 1; column < cells - 1; column++) {
        const index = row * cells + column
        const curvature = heights[index - 1] + heights[index + 1] + heights[index - cells] + heights[index + cells] - 4 * heights[index]
        velocities[index] = (velocities[index] + (curvature * tension - heights[index] * RESTORE) * delta) * decay
      }
    }
    for (let index = 0; index < heights.length; index++) heights[index] += velocities[index] * delta
  }

  /** Adds vertical speed in a soft circle. */
  disturb(x: number, z: number, radius: number, impulse: number) {
    const centerColumn = this.toCell(x)
    const centerRow = this.toCell(z)
    const reach = Math.ceil((radius * 2) / this.spacing)
    for (let row = Math.max(1, Math.floor(centerRow - reach)); row <= Math.min(this.cells - 2, centerRow + reach); row++) {
      for (let column = Math.max(1, Math.floor(centerColumn - reach)); column <= Math.min(this.cells - 2, centerColumn + reach); column++) {
        const distance = Math.hypot(column - centerColumn, row - centerRow) * this.spacing
        this.velocities[row * this.cells + column] += impulse * Math.exp(-((distance / radius) ** 2))
      }
    }
  }

  heightAt(x: number, z: number) {
    const column = this.toCell(x)
    const row = this.toCell(z)
    if (column < 0 || row < 0 || column >= this.cells - 1 || row >= this.cells - 1) return 0
    const left = Math.floor(column)
    const top = Math.floor(row)
    const alongX = column - left
    const alongZ = row - top
    const index = top * this.cells + left
    const near = this.heights[index] * (1 - alongX) + this.heights[index + 1] * alongX
    const far = this.heights[index + this.cells] * (1 - alongX) + this.heights[index + this.cells + 1] * alongX
    return near * (1 - alongZ) + far * alongZ
  }

  private toCell(position: number) { return (position / this.extent + 0.5) * (this.cells - 1) }
}
