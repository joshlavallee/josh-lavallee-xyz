import { clamp, createRandom } from '../../core/math'
import type { QualityTier } from '../../core/quality'

/**
 * The winds of the gas giant, worked out on the processor: a crowd of small vortices that carry
 * each other around, the way point vortices do in a real two-dimensional fluid, and a few slow
 * streams between them. The graphics card reads them back, adds its own cascade of eddies and
 * pushes the dye along, so there is no pressure solve and nothing to blow up.
 *
 * Lengths are in "view units": one unit is the distance across the picture that spans one unit of
 * height at a distance of one, so a 45 degree camera sees about 0.83 of them from top to bottom.
 */

export const MAX_VORTICES = 160
export const FIRE_ZONES = 3
export const DRIFT_MODES = 4
const TAU = Math.PI * 2

export const VIEW_HEIGHT = 2 * Math.tan((45 / 2) * (Math.PI / 180))

/** How the window maps on to the clouds. Shared by the shader and by whatever is pinned to the screen. */
export const VIEW = {
  /** Clouds bunch up towards the top of the window, as they do towards a horizon. */
  foreshorten: 0.2,
  /** And draw together there a little from the sides. */
  narrow: 0.1,
} as const

export interface Layout {
  /** Size of the wrapping patch of cloud, in view units. */
  domainWidth: number
  domainHeight: number
  dyeWidth: number
  dyeHeight: number
  /** The planet is vast: its storms are drawn far smaller than the ship, and smaller again on a phone. */
  featureScale: number
}

/** Dye texels: enough for folds a few pixels wide on a large screen. */
export const TEXEL_BUDGET: Record<QualityTier, number> = { high: 2560 * 1440, low: 1280 * 768 }
const roundToBlock = (size: number) => Math.max(128, Math.round(size / 32) * 32)
/** The widest the picture gets, at its top, as a multiple of the window's own width. */
const WIDEST = 1 + VIEW.narrow
const viewWidthOf = (aspect: number) => VIEW_HEIGHT * clamp(aspect, 0.4, 3.6)

/** The patch of cloud a window of this shape needs, and the texture that holds it. */
export function chooseLayout(aspect: number, tier: QualityTier): Layout {
  // Room to spare at the sides, so that a window dragged a little wider keeps its weather.
  const domainWidth = Math.max(viewWidthOf(aspect) * WIDEST * 1.1, 0.46)
  const domainHeight = VIEW_HEIGHT * 1.04
  const shape = domainWidth / domainHeight
  const dyeHeight = roundToBlock(Math.sqrt(TEXEL_BUDGET[tier] / shape))
  const dyeWidth = roundToBlock(dyeHeight * shape)
  const featureScale = clamp(0.1 + 0.12 * aspect, 0.15, 0.31)
  return { domainWidth, domainHeight, dyeWidth, dyeHeight, featureScale }
}

/** True when a resized window has outgrown its patch, which would repeat, or left most of it unseen. */
export function layoutIsStale(layout: Layout, aspect: number) {
  const needed = viewWidthOf(aspect) * WIDEST
  return needed > layout.domainWidth || (layout.domainWidth > needed * 1.5 && layout.domainWidth > 0.47)
}

/**
 * Where a point of the window lands on the patch, as fractions of it. Across runs from -1 at the
 * left edge to 1 at the right, up from -1 at the bottom to 1 at the top. The shader does the same sum.
 */
export function screenToPatch(across: number, up: number, aspect: number, layout: Layout) {
  const halfHeight = VIEW_HEIGHT / 2
  return {
    x: 0.5 + (across * halfHeight * aspect * (1 + VIEW.narrow * up)) / layout.domainWidth,
    y: 0.5 + (halfHeight * (up + VIEW.foreshorten * (up * up - 1))) / layout.domainHeight,
  }
}

export interface Vortex {
  x: number
  y: number
  radius: number
  /** Turns of the core, radians a second. The sign is the direction. */
  rate: number
  age: number
  life: number
}

const FADE_IN = 9
const FADE_OUT = 14

const wrapDistance = (distance: number, size: number) => distance - size * Math.round(distance / size)
const wrapPlace = (place: number, size: number) => ((place % size) + size) % size

/** Strength over a vortex's life: it swells out of nothing and sinks back, so none ever pops. */
export function lifeEnvelope(age: number, life: number) {
  const rise = clamp(age / FADE_IN, 0, 1)
  const fall = clamp((life - age) / FADE_OUT, 0, 1)
  return rise * rise * (3 - 2 * rise) * fall * fall * (3 - 2 * fall)
}

/** How fast the gas turns at a distance from a vortex: a tight core inside a wide, weak skirt. */
export function swirlRate(distanceSquared: number, radius: number, rate: number) {
  const radiusSquared = radius * radius
  return rate * (Math.exp(-distanceSquared / radiusSquared) + 0.1 * Math.exp(-distanceSquared / (radiusSquared * 9)))
}

/** Few enough that the cascade of eddies between them does most of the folding. */
const vortexCount = (layout: Layout) => Math.min(MAX_VORTICES, Math.round((layout.domainWidth * layout.domainHeight * 16) / layout.featureScale ** 2))

export class Winds {
  readonly vortices: Vortex[] = []
  /** Slow, planet-wide currents: wave numbers, phase and strength of each. */
  readonly drifts: { waveX: number; waveY: number; phase: number; pace: number; strength: number }[] = []
  /** Laid out as the shaders expect them. */
  readonly vortexData = new Float32Array(MAX_VORTICES * 4)
  readonly driftData = new Float32Array(DRIFT_MODES * 4)
  time = 0
  private readonly random: () => number
  private readonly velocityX = new Float32Array(MAX_VORTICES)
  private readonly velocityY = new Float32Array(MAX_VORTICES)

  constructor(readonly layout: Layout, seed = 7) {
    this.random = createRandom(seed)
    const count = vortexCount(layout)
    while (this.vortices.length < count) this.spawn(true)
    for (let index = 0; index < DRIFT_MODES; index++) {
      // The first two are streams running along the planet, which shear whatever lies between them.
      const waveX = index < 2 ? 0 : Math.round(this.range(-2, 2))
      const waveY = index < 2 ? index + 2 : Math.round(this.range(1, 3))
      // Each current is sized by the speed it should reach, whatever the size of the patch.
      const speed = this.range(0.0032, 0.0058) * layout.featureScale
      this.drifts.push({
        waveX, waveY,
        phase: this.range(0, TAU),
        pace: this.range(0.01, 0.03) * (this.random() < 0.5 ? -1 : 1),
        strength: speed / (TAU * Math.hypot(waveX / layout.domainWidth, waveY / layout.domainHeight)),
      })
    }
    this.pack()
  }

  private range(low: number, high: number) { return low + (high - low) * this.random() }

  /** Storms come in three sizes, a very few large ones among many small. */
  private spawn(isOpening: boolean, partner?: Vortex) {
    const { layout } = this
    const choice = this.random()
    const scale = layout.featureScale
    let radius: number
    let rate: number
    let life: number
    if (partner) {
      radius = partner.radius * this.range(0.85, 1.15)
      rate = -partner.rate * this.range(0.9, 1.1)
      life = partner.life
    } else if (choice < 0.06) {
      radius = this.range(0.045, 0.07) * scale
      rate = this.range(0.14, 0.22)
      life = this.range(110, 220)
    } else if (choice < 0.45) {
      radius = this.range(0.02, 0.036) * scale
      rate = this.range(0.3, 0.5)
      life = this.range(60, 140)
    } else {
      radius = this.range(0.009, 0.018) * scale
      rate = this.range(0.5, 0.9)
      life = this.range(35, 80)
    }
    if (!partner && this.random() < 0.5) rate = -rate
    const angle = this.range(0, TAU)
    const [freeX, freeY] = partner ? [0, 0] : this.emptiestPlace(radius)
    const vortex: Vortex = {
      x: partner ? partner.x + Math.cos(angle) * partner.radius * 1.7 : freeX,
      y: partner ? partner.y + Math.sin(angle) * partner.radius * 1.7 : freeY,
      radius, rate, life,
      // The opening storms start at every stage of life, so they don't all fade together later.
      age: isOpening ? this.range(FADE_IN, life - FADE_OUT) : partner ? partner.age : 0,
    }
    this.vortices.push(vortex)
    // A pair turning opposite ways drives itself forward and leaves a mushroom behind it.
    const mayPair = !partner && radius < 0.038 * scale && this.vortices.length < MAX_VORTICES
    if (mayPair && this.random() < 0.3) this.spawn(isOpening, vortex)
    return vortex
  }

  /** The best of a few random places: the one with most room, so no stretch of sky is left becalmed. */
  private emptiestPlace(radius: number): [number, number] {
    const { domainWidth, domainHeight } = this.layout
    let best: [number, number] = [0, 0]
    let bestRoom = -Infinity
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidateX = this.range(0, domainWidth)
      const candidateY = this.range(0, domainHeight)
      let room = Infinity
      for (const vortex of this.vortices) {
        const gap = Math.hypot(wrapDistance(candidateX - vortex.x, domainWidth), wrapDistance(candidateY - vortex.y, domainHeight))
        room = Math.min(room, gap - (vortex.radius + radius) * 1.2)
      }
      if (room > bestRoom) {
        bestRoom = room
        best = [candidateX, candidateY]
      }
    }
    return best
  }

  /** The wind at a place, from everything except the vortex standing there. */
  velocityAt(placeX: number, placeY: number, skip?: Vortex): [number, number] {
    const { domainWidth, domainHeight } = this.layout
    let velocityX = 0
    let velocityY = 0
    for (const vortex of this.vortices) {
      if (vortex === skip) continue
      const offsetX = wrapDistance(placeX - vortex.x, domainWidth)
      const offsetY = wrapDistance(placeY - vortex.y, domainHeight)
      const turning = swirlRate(offsetX * offsetX + offsetY * offsetY, vortex.radius, vortex.rate * lifeEnvelope(vortex.age, vortex.life))
      velocityX -= offsetY * turning
      velocityY += offsetX * turning
    }
    for (const drift of this.drifts) {
      const angle = TAU * ((drift.waveX * placeX) / domainWidth + (drift.waveY * placeY) / domainHeight) + drift.phase
      const slope = Math.cos(angle) * drift.strength * TAU
      velocityX += (slope * drift.waveY) / domainHeight
      velocityY -= (slope * drift.waveX) / domainWidth
    }
    return [velocityX, velocityY]
  }

  step(delta: number) {
    const { vortices, layout } = this
    this.time += delta
    for (const drift of this.drifts) drift.phase += drift.pace * delta
    vortices.forEach((vortex, index) => {
      const [velocityX, velocityY] = this.velocityAt(vortex.x, vortex.y, vortex)
      this.velocityX[index] = velocityX
      this.velocityY[index] = velocityY
    })
    // A neighbour's core would fling a small storm clean across the sky; the gas is slower than that.
    const speedLimit = 0.03 * layout.featureScale
    for (let index = vortices.length - 1; index >= 0; index--) {
      const vortex = vortices[index]
      const speed = Math.hypot(this.velocityX[index], this.velocityY[index])
      const easing = speed > speedLimit ? speedLimit / speed : 1
      vortex.x = wrapPlace(vortex.x + this.velocityX[index] * easing * delta, layout.domainWidth)
      vortex.y = wrapPlace(vortex.y + this.velocityY[index] * easing * delta, layout.domainHeight)
      vortex.age += delta
      if (vortex.age >= vortex.life) vortices.splice(index, 1)
    }
    const wanted = vortexCount(layout)
    while (vortices.length < wanted) this.spawn(false)

    this.pack()
  }

  private pack() {
    this.vortexData.fill(0)
    this.vortices.forEach((vortex, index) => {
      const strength = lifeEnvelope(vortex.age, vortex.life)
      this.vortexData.set([vortex.x, vortex.y, vortex.radius, vortex.rate * strength], index * 4)
    })
    this.drifts.forEach((drift, index) => this.driftData.set([drift.waveX, drift.waveY, drift.phase, drift.strength], index * 4))
  }
}
