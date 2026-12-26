import { PerspectiveCamera, Vector3 } from 'three'
import { clamp, damp, wrapAngle } from '../../core/math'
import type { Solid } from './walker'

export interface CameraTarget { x: number; y: number; z: number; heading: number; speed: number }

/** A camera that trails behind, can be turned by hand, and never hides inside a house or hill. */
export class FollowCamera {
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 240)
  /** Direction the camera looks, in the same terms as a heading. */
  yaw = Math.PI
  pitch = 0.27
  distance = 5.4
  private reach = 5.4
  private readonly focus = new Vector3()
  private readonly place = new Vector3()
  private isFresh = true

  snap(yaw: number) {
    this.yaw = yaw
    this.pitch = 0.27
    this.isFresh = true
  }

  resize(width: number, height: number) {
    this.camera.aspect = width / height
    this.camera.fov = this.camera.aspect < 0.9 ? 62 : 50
    this.camera.updateProjectionMatrix()
  }

  /** `subject` is a sign being read: the camera moves to show it over the shoulder. */
  update(target: CameraTarget, subject: { x: number; z: number; facing: number } | null, turn: { x: number; y: number; zoom: number }, sinceTurn: number, landAt: (x: number, z: number) => number, solids: readonly Solid[], delta: number) {
    this.distance = clamp(this.distance + turn.zoom, 2.6, 9)
    let distance = this.distance
    let height = 1.35
    if (subject) {
      const goal = subject.facing + Math.PI + 0.5
      this.yaw = wrapAngle(this.yaw + wrapAngle(goal - this.yaw) * (1 - Math.exp(-4.5 * delta)))
      this.pitch = damp(this.pitch, 0.12, 4.5, delta)
      distance = Math.min(distance, 3.7)
      height = 1.3
    } else {
      this.yaw = wrapAngle(this.yaw + turn.x)
      this.pitch = clamp(this.pitch + turn.y, -0.12, 1.15)
      if (sinceTurn > 1.1 && target.speed > 0.6) {
        // Drift round behind. Using the sine means running at the camera does not whip it about.
        this.yaw = wrapAngle(this.yaw + Math.sin(target.heading - this.yaw) * Math.min(target.speed, 5) * 0.34 * delta)
        this.pitch = damp(this.pitch, 0.27, 0.9, delta)
      }
    }
    const ease = (rate: number) => (this.isFresh ? 1 : 1 - Math.exp(-rate * delta))
    const focusX = subject ? (target.x + subject.x) / 2 : target.x
    const focusZ = subject ? (target.z + subject.z) / 2 : target.z
    this.focus.x += (focusX - this.focus.x) * ease(12)
    this.focus.z += (focusZ - this.focus.z) * ease(12)
    this.focus.y += (target.y + height - this.focus.y) * ease(7)

    const flat = Math.cos(this.pitch)
    const backX = -Math.sin(this.yaw) * flat
    const backZ = -Math.cos(this.yaw) * flat
    let clear = distance
    for (const solid of solids) {
      if (solid.top !== undefined || solid.isSlim || solid.radius < 0.7) continue
      // Distance along the line from the person to the camera at which it would enter this obstacle.
      const offsetX = solid.x - this.focus.x
      const offsetZ = solid.z - this.focus.z
      const along = (offsetX * backX + offsetZ * backZ) / (flat * flat)
      const gap = Math.hypot(offsetX - backX * along, offsetZ - backZ * along)
      const radius = solid.radius + 0.35
      if (along <= 0 || gap >= radius) continue
      clear = Math.min(clear, along - Math.sqrt(radius * radius - gap * gap) / flat)
    }
    // Nor with a bank between the camera and the person.
    const rise = Math.sin(this.pitch)
    for (let piece = 2; piece <= 12; piece++) {
      const along = (distance * piece) / 12
      if (along >= clear) break
      if (landAt(this.focus.x + backX * along, this.focus.z + backZ * along) + 0.25 > this.focus.y + rise * along) { clear = along - distance / 12; break }
    }
    clear = Math.max(clear, 1.3)
    // Move in at once when something is in the way, and ease back out.
    this.reach = this.isFresh || clear < this.reach ? Math.min(clear, this.isFresh ? clear : damp(this.reach, clear, 18, delta)) : damp(this.reach, clear, 3, delta)
    this.place.set(this.focus.x + backX * this.reach, this.focus.y + Math.sin(this.pitch) * this.reach, this.focus.z + backZ * this.reach)
    this.place.y = Math.max(this.place.y, landAt(this.place.x, this.place.z) + 0.45)
    this.camera.position.copy(this.place)
    this.camera.lookAt(this.focus)
    this.isFresh = false
  }

  /**
   * The slow flight behind the title. It hangs over the pond's western shore and looks up the valley:
   * the waterfall ahead with the Great Tree standing over it, the bridge and the high ground to the
   * right, and old dark trees behind the words on the left. Scenery keeps this view clear (TITLE_VIEW).
   */
  drift(elapsed: number, isStill: boolean) {
    const sway = isStill ? 0 : Math.sin(elapsed * 0.06)
    const isTall = this.camera.aspect < 0.9 // on a phone the words sit at the bottom, over the water
    this.camera.position.set(-30 + sway * 1.6, 7.8 + (isStill ? 0 : Math.sin(elapsed * 0.045 + 1) * 0.3), 25 - Math.abs(sway) * 0.6)
    this.camera.lookAt((isTall ? -4 : -6.5) + sway * 0.6, isTall ? 12.5 : 11, -30)
    this.isFresh = true
  }
}
