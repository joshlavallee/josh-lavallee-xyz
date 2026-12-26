import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, Vector3, type Material } from 'three'
import type { DriftingBody, Solid } from './drift'

/** Slack kept in the line beyond the straight distance, so it hangs in a curve instead of a ruled line. */
const SLACK = 0.12
const SLACK_FLOOR = 0.22
/** How fast the reel winds line back in, in metres per second. Paying out is immediate. */
const REEL_SPEED = 1.1

/**
 * How much line should be out. The reel lets line run freely as the astronaut leaves, up to the
 * tether's full length, and winds the spare back slowly when they return.
 */
export function payOut(current: number, span: number, maximum: number, delta: number) {
  const wanted = Math.min(maximum, span * (1 + SLACK) + SLACK_FLOOR)
  if (wanted >= current) return wanted
  return Math.max(wanted, current - REEL_SPEED * delta)
}

/** How far past its length the drawn line may stretch before it holds: a chain of points is never quite rigid. */
export const ROPE_GIVE = 1.03

const out = { x: 0, y: 0, z: 0 }
const pull = new Vector3()

/**
 * Wrapped round the hull, the line runs out before the straight distance does. Then it is the line's
 * own length that holds the body, pulling along its last stretch. Returns how far it was hauled back.
 */
export function holdOnLine(body: DriftingBody, rope: Rope, clip: Vector3, length: number) {
  const overrun = rope.length - length * ROPE_GIVE
  if (overrun <= 0) return 0
  body.haul(clip, rope.lastStretch(pull), overrun)
  return overrun
}

/** The line itself: a chain of points kept a fixed distance apart (Verlet integration), pinned at both ends. */
export class Rope {
  readonly points: Float32Array
  private readonly previous: Float32Array
  private isLaid = false

  constructor(readonly links: number) {
    this.points = new Float32Array((links + 1) * 3)
    this.previous = new Float32Array((links + 1) * 3)
  }

  /** Total length of the chain as it currently lies. */
  get length() {
    let total = 0
    for (let offset = 3; offset < this.points.length; offset += 3) {
      total += Math.hypot(this.points[offset] - this.points[offset - 3], this.points[offset + 1] - this.points[offset - 2], this.points[offset + 2] - this.points[offset - 1])
    }
    return total
  }

  /** The direction the line leaves the far end in, back towards the anchor: the way a taut line pulls. */
  lastStretch(out: Vector3) {
    const last = this.links * 3
    return out.set(this.points[last - 3] - this.points[last], this.points[last - 2] - this.points[last + 1], this.points[last - 1] - this.points[last + 2]).normalize()
  }

  /**
   * Moves the line on by one step. `length` is how much line is out; `drape` is a gentle pull (metres
   * per second squared, in scene axes) that settles slack into a tidy curve; `solid` is what it lies over.
   */
  step(anchor: Vector3, clip: Vector3, length: number, delta: number, drape: Vector3, solid?: Solid) {
    const { points, previous, links } = this
    if (!this.isLaid) {
      for (let node = 0; node <= links; node++) {
        const amount = node / links
        const sag = Math.sin(amount * Math.PI) * 0.2
        points[node * 3] = anchor.x + (clip.x - anchor.x) * amount
        points[node * 3 + 1] = anchor.y + (clip.y - anchor.y) * amount - sag
        points[node * 3 + 2] = anchor.z + (clip.z - anchor.z) * amount
      }
      previous.set(points)
      this.isLaid = true
    }
    const keep = Math.exp(-delta * 2.2)
    const fall = delta * delta
    for (let offset = 3; offset < points.length - 3; offset += 3) {
      for (let axis = 0; axis < 3; axis++) {
        const moved = (points[offset + axis] - previous[offset + axis]) * keep
        previous[offset + axis] = points[offset + axis]
        points[offset + axis] += moved + drape.getComponent(axis) * fall
      }
    }
    const spacing = length / links
    const last = links * 3
    for (let pass = 0; pass < 10; pass++) {
      points[0] = anchor.x; points[1] = anchor.y; points[2] = anchor.z
      points[last] = clip.x; points[last + 1] = clip.y; points[last + 2] = clip.z
      for (let node = 1; node <= links; node++) {
        const here = node * 3
        const before = here - 3
        const gapX = points[here] - points[before]
        const gapY = points[here + 1] - points[before + 1]
        const gapZ = points[here + 2] - points[before + 2]
        const gap = Math.hypot(gapX, gapY, gapZ) || 1e-6
        // The pinned ends cannot move, so their neighbour takes the whole correction.
        const beforeShare = node === 1 ? 0 : node === links ? 1 : 0.5
        const excess = (gap - spacing) / gap
        points[before] += gapX * excess * beforeShare
        points[before + 1] += gapY * excess * beforeShare
        points[before + 2] += gapZ * excess * beforeShare
        points[here] -= gapX * excess * (1 - beforeShare)
        points[here + 1] -= gapY * excess * (1 - beforeShare)
        points[here + 2] -= gapZ * excess * (1 - beforeShare)
      }
    }
    points[last] = clip.x; points[last + 1] = clip.y; points[last + 2] = clip.z
    if (!solid) return
    // Lift any part of the line that has sunk into the hull back onto its skin.
    for (let offset = 3; offset < last; offset += 3) {
      const depth = 0.035 - solid.distance(points[offset], points[offset + 1], points[offset + 2])
      if (depth <= 0) continue
      solid.normal(out, points[offset], points[offset + 1], points[offset + 2])
      points[offset] += out.x * depth
      points[offset + 1] += out.y * depth
      points[offset + 2] += out.z * depth
    }
  }
}

/** Draws a rope as a thin four-sided tube that is rebuilt in place every frame. */
export function createTetherMesh(rope: Rope, material: Material, thickness = 0.013) {
  const rings = rope.links + 1
  const positions = new BufferAttribute(new Float32Array(rings * 4 * 3), 3).setUsage(DynamicDrawUsage)
  const indices: number[] = []
  for (let ring = 0; ring < rings - 1; ring++) {
    for (let side = 0; side < 4; side++) {
      const here = ring * 4 + side
      const round = ring * 4 + ((side + 1) % 4)
      indices.push(here, round, round + 4, here, round + 4, here + 4)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setIndex(indices)
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false // its bounds change every frame
  const along = new Vector3()
  const across = new Vector3()
  const over = new Vector3()
  const towardsViewer = new Vector3(0, 0, 1)

  return {
    mesh,
    update() {
      const { points } = rope
      for (let ring = 0; ring < rings; ring++) {
        const here = ring * 3
        const from = Math.max(ring - 1, 0) * 3
        const to = Math.min(ring + 1, rings - 1) * 3
        along.set(points[to] - points[from], points[to + 1] - points[from + 1], points[to + 2] - points[from + 2]).normalize()
        across.crossVectors(along, towardsViewer)
        if (across.lengthSq() < 1e-4) across.set(1, 0, 0)
        across.normalize().multiplyScalar(thickness)
        over.crossVectors(across, along)
        for (let side = 0; side < 4; side++) {
          const sideways = side === 0 ? 1 : side === 2 ? -1 : 0
          const upwards = side === 1 ? 1 : side === 3 ? -1 : 0
          positions.setXYZ(ring * 4 + side, points[here] + across.x * sideways + over.x * upwards, points[here + 1] + across.y * sideways + over.y * upwards, points[here + 2] + across.z * sideways + over.z * upwards)
        }
      }
      positions.needsUpdate = true
    },
  }
}
