import { Quaternion, Vector3 } from 'three'
import { clamp, damp, wrapAngle } from '../../core/math'
import type { CharacterView, Gesture } from '../village/characters'
import type { DogBody, Point } from './dog-brain'
import type { Terrain } from './terrain'

const UP = new Vector3(0, 1, 0)
const ACROSS = new Vector3(1, 0, 0)
/** Winnie is drawn a little larger than life here, so she reads from across the field. */
const SIZE = 1.25

/**
 * Places Winnie on the ground and tells her view what she is doing. How she looks and moves her
 * legs belongs to the view (see village/characters.ts); this adds the slope, the bow and her mood.
 */
export class DogView {
  readonly body: DogBody
  /** Where a carried toy sits. */
  readonly mouth: Vector3
  readonly place = new Vector3()
  private readonly slope = new Vector3(0, 1, 0)
  private readonly tilt = new Quaternion()
  private readonly turn = new Quaternion()
  private readonly normal = new Vector3()
  private bow = 0
  private joy = 0
  private stillFor = 0
  private look = 0

  constructor(private readonly view: CharacterView, start: Point) {
    this.body = { ...start, heading: 0, speed: 0, lift: 0, liftSpeed: 0 }
    this.mouth = view.grip
    view.object.scale.setScalar(SIZE)
  }

  /** Dips the front end, for picking up or dropping a toy. */
  nod() { this.bow = 0.45 }
  /** Sits and wags for a while. */
  celebrate(seconds = 1.6) { this.joy = seconds }

  update(delta: number, elapsed: number, terrain: Terrain, state: { isCarrying: boolean; isAlert: boolean; watch: Vector3 | null }) {
    const { body, view } = this
    this.bow = Math.max(0, this.bow - delta)
    this.joy = Math.max(0, this.joy - delta)
    this.stillFor = body.speed < 0.3 ? this.stillFor + delta : 0
    const isAirborne = body.lift > 0.02

    let gesture: Gesture = 'none'
    if (state.isCarrying) gesture = 'read' // a mouth full of toy
    else if (this.joy > 0) gesture = 'pet'
    else if (!state.isAlert && this.stillFor > 1.4) gesture = 'sit'
    const towards = state.watch ? wrapAngle(Math.atan2(state.watch.x - body.x, state.watch.z - body.z) - body.heading) : 0
    this.look = damp(this.look, clamp(towards, -1, 1) * (body.speed < 2 ? 1 : 0.3), 6, delta)

    terrain.normalAt(body.x, body.z, this.normal)
    this.slope.lerp(this.normal.lerp(UP, isAirborne ? 0.8 : 0.25), 1 - Math.exp(-10 * delta)).normalize()
    this.place.set(body.x, terrain.heightAt(body.x, body.z) + body.lift, body.z)
    view.object.position.copy(this.place)
    this.tilt.setFromUnitVectors(UP, this.slope)
    view.object.quaternion.copy(this.tilt).multiply(this.turn.setFromAxisAngle(UP, body.heading))
    const dip = Math.sin((this.bow / 0.45) * Math.PI) * (body.speed < 2.5 ? 0.3 : 0.12) + (isAirborne ? -clamp(body.liftSpeed * 0.07, -0.3, 0.3) : 0)
    view.object.quaternion.multiply(this.turn.setFromAxisAngle(ACROSS, dip))
    // Her stride is measured at her own size, so her feet keep pace with the ground.
    view.update(delta, { speed: body.speed / SIZE, isAirborne, gesture, look: this.look, elapsed })
  }
}
