import { Quaternion, Vector3 } from 'three'

/** Anything solid to bump into: how far a point is from its surface (negative inside) and which way is out. */
export interface Solid {
  distance(x: number, y: number, z: number): number
  normal(out: { x: number; y: number; z: number }, x: number, y: number, z: number): unknown
}

export interface BodySphere { offset: Vector3; radius: number }

const arm = new Vector3()
const lever = new Vector3()
const push = new Vector3()
const pointVelocity = new Vector3()
const turn = new Quaternion()

/**
 * A weightless body of unit mass: it keeps whatever speed and spin it is given. Small enough to write
 * by hand, which saves downloading a physics engine for one floating figure.
 */
export class DriftingBody {
  readonly position = new Vector3()
  readonly velocity = new Vector3()
  readonly orientation = new Quaternion()
  /** Turning speed, as an axis scaled by radians per second. */
  readonly spin = new Vector3()

  /** `inertia` is how hard the body is to turn: its mass spread, in metres squared. */
  constructor(readonly inertia = 0.2) {}

  /** Moves on by one step under a force and a twisting force. */
  step(delta: number, force: Vector3, torque: Vector3) {
    this.velocity.addScaledVector(force, delta)
    this.spin.addScaledVector(torque, delta / this.inertia)
    this.position.addScaledVector(this.velocity, delta)
    const rate = this.spin.length()
    if (rate > 1e-6) {
      turn.setFromAxisAngle(arm.copy(this.spin).divideScalar(rate), rate * delta)
      this.orientation.premultiply(turn).normalize()
    }
  }

  /** A sudden shove at a point on the body (given as an offset from its centre, in scene axes): it moves and turns. */
  private knock(offset: Vector3, direction: Vector3, bounce: number) {
    pointVelocity.crossVectors(this.spin, offset).add(this.velocity)
    const closing = pointVelocity.dot(direction)
    if (closing >= 0) return 0
    lever.crossVectors(offset, direction)
    const impulse = (-(1 + bounce) * closing) / (1 + lever.lengthSq() / this.inertia)
    this.velocity.addScaledVector(direction, impulse)
    this.spin.addScaledVector(lever, impulse / this.inertia)
    return -closing
  }

  /**
   * Keeps the body out of a solid. Each sphere that has sunk in is moved back to the surface and its
   * approach speed is turned round. Returns the hardest hit, in metres per second, or 0 for none.
   */
  bump(spheres: readonly BodySphere[], solid: Solid, bounce: number) {
    let hardest = 0
    for (const sphere of spheres) {
      arm.copy(sphere.offset).applyQuaternion(this.orientation)
      const x = this.position.x + arm.x
      const y = this.position.y + arm.y
      const z = this.position.z + arm.z
      const depth = sphere.radius - solid.distance(x, y, z)
      if (depth <= 0) continue
      solid.normal(push, x, y, z)
      this.position.addScaledVector(push, depth)
      hardest = Math.max(hardest, this.knock(arm, push, bounce))
      // A little grip, so a glancing touch slows the slide instead of skating for ever.
      this.velocity.multiplyScalar(0.985)
      this.spin.multiplyScalar(0.985)
    }
    return hardest
  }

  /** Drags the body a short way along a direction by a point on it, stopping any movement against the pull. */
  haul(clip: Vector3, direction: Vector3, distance: number) {
    arm.copy(clip).applyQuaternion(this.orientation)
    this.position.addScaledVector(direction, distance)
    this.knock(arm, push.copy(direction), 0)
  }

  /**
   * The tether: the clip on the body can never be further than `length` from the anchor. When the line
   * snaps taut the body is stopped, tugged back a little and turned by the pull. Returns the speed it
   * was leaving at, or 0 while the line is slack.
   */
  restrain(anchor: Vector3, clip: Vector3, length: number, spring = 0.3) {
    arm.copy(clip).applyQuaternion(this.orientation)
    push.copy(this.position).add(arm).sub(anchor)
    const span = push.length()
    if (span <= length) return 0
    push.divideScalar(span)
    this.position.addScaledVector(push, length - span)
    return this.knock(arm, push.negate(), spring)
  }
}
