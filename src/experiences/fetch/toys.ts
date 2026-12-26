import { CapsuleGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector2, Vector3 } from 'three'
import type { RigidBody, World } from '@dimforge/rapier3d-compat'
import type { Rapier } from '../../core/physics'
import { createTennisBallTexture } from '../shared/tennis-ball'

export type ToyId = 'ball' | 'frisbee' | 'stick'
export const TOYS: readonly { id: ToyId; label: string }[] = [{ id: 'ball', label: 'Ball' }, { id: 'frisbee', label: 'Frisbee' }, { id: 'stick', label: 'Stick' }]
export const GRAVITY = 9.81

export interface Throw { x: number; y: number; z: number }

const velocity = new Vector3()
const axis = new Vector3()
const force = new Vector3()
const rotation = new Quaternion()

/** Quadratic air drag: how strongly air slows each toy, per kilogram. */
const DRAG: Record<ToyId, number> = { ball: 0.012, frisbee: 0.006, stick: 0.02 }

/** Acceleration from lift for a level disc at a given speed. Shared by the flight and the aim guide. */
export const frisbeeLift = (speed: number) => Math.min(0.052 * speed * speed, GRAVITY * 0.97)

export class Toy {
  readonly group = new Group()
  readonly body: RigidBody

  constructor(readonly id: ToyId, RAPIER: Rapier, world: World) {
    const description = RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setAngularDamping(id === 'ball' ? 0.7 : 0.35)
    this.body = world.createRigidBody(description)
    if (id === 'ball') {
      this.group.add(new Mesh(new SphereGeometry(0.13, 28, 20), new MeshStandardMaterial({ map: createTennisBallTexture(), roughness: 0.95 })))
      world.createCollider(RAPIER.ColliderDesc.ball(0.13).setRestitution(0.72).setFriction(0.8).setDensity(6), this.body)
      this.body.setLinearDamping(0.12)
    } else if (id === 'frisbee') {
      const outline = [[0, 0.028], [0.19, 0.028], [0.26, 0.012], [0.285, -0.022], [0.27, -0.03], [0.25, -0.004], [0.18, 0.014], [0, 0.014]].map(([radius, height]) => new Vector2(radius, height))
      const disc = new Mesh(new LatheGeometry(outline, 48), new MeshStandardMaterial({ color: '#ff4d3d', roughness: 0.4 }))
      // Painted rings on top: flat bands a hair above the disc, drawn from both sides so their winding does not matter.
      const band = (from: number, to: number, color: string) => new Mesh(new LatheGeometry([new Vector2(from, 0.0292), new Vector2(to, 0.0292)], 48), new MeshStandardMaterial({ color, roughness: 0.5, side: DoubleSide }))
      this.group.add(disc, band(0.085, 0.15, '#fff4dc'), band(0.166, 0.182, '#ffd166'), band(0, 0.03, '#fff4dc'))
      world.createCollider(RAPIER.ColliderDesc.cylinder(0.028, 0.275).setRestitution(0.25).setFriction(0.7).setDensity(12), this.body)
    } else {
      const bark = new MeshStandardMaterial({ color: '#7b5534', roughness: 1 })
      const branch = new Mesh(new CapsuleGeometry(0.035, 0.62, 4, 8), bark)
      const twig = new Mesh(new CapsuleGeometry(0.018, 0.16, 3, 6), bark)
      twig.position.set(0.055, 0.12, 0)
      twig.rotation.z = -0.8
      // Pale wood where it snapped, and a knot, so it reads as a stick and not a rod.
      const wood = new MeshStandardMaterial({ color: '#d9bd8c', roughness: 0.9 })
      const ends = [-1, 1].map((end) => {
        const cut = new Mesh(new CylinderGeometry(0.03, 0.034, 0.03, 8), wood)
        cut.position.y = end * 0.335
        return cut
      })
      const knot = new Mesh(new SphereGeometry(0.042, 8, 6), bark)
      knot.position.set(-0.012, -0.14, 0.01)
      knot.scale.set(1, 0.7, 1)
      this.group.add(branch, twig, knot, ...ends)
      world.createCollider(RAPIER.ColliderDesc.capsule(0.31, 0.035).setRestitution(0.3).setFriction(0.9).setDensity(60), this.body)
      world.createCollider(RAPIER.ColliderDesc.capsule(0.08, 0.018).setTranslation(0.055, 0.12, 0).setRotation({ x: 0, y: 0, z: Math.sin(-0.4), w: Math.cos(-0.4) }).setDensity(60), this.body)
    }
    this.group.traverse((child) => { child.castShadow = true })
    this.setActive(false)
  }

  setActive(isActive: boolean) {
    this.body.setEnabled(isActive)
    if (isActive) this.body.wakeUp()
  }

  launch(from: Vector3, speed: Throw) {
    this.setActive(true)
    this.body.setTranslation(from, true)
    this.body.setLinvel(speed, true)
    const flat = Math.hypot(speed.x, speed.z) || 1
    const sideX = speed.z / flat
    const sideZ = -speed.x / flat
    if (this.id === 'frisbee') {
      // Nose slightly up, spinning fast: the spin keeps it level.
      rotation.setFromAxisAngle(axis.set(-sideX, 0, -sideZ), 0.1)
      this.body.setRotation(rotation, true)
      axis.set(0, 1, 0).applyQuaternion(rotation).multiplyScalar(32)
      this.body.setAngvel(axis, true)
    } else {
      const spin = this.id === 'ball' ? -9 : 13
      rotation.setFromAxisAngle(axis.set(speed.x / flat, 0, speed.z / flat), Math.PI / 2)
      this.body.setRotation(rotation, true)
      this.body.setAngvel({ x: sideX * spin, y: this.id === 'stick' ? 4 : 0, z: sideZ * spin }, true)
    }
  }

  /** Air forces, once per physics step. */
  applyAir(step: number) {
    const mass = this.body.mass()
    velocity.copy(this.body.linvel())
    const speed = velocity.length()
    if (speed < 0.5) return
    force.copy(velocity).multiplyScalar(-DRAG[this.id] * speed)
    if (this.id === 'ball') {
      // Magnus effect: spin curves the flight.
      axis.copy(this.body.angvel()).cross(velocity).multiplyScalar(0.006)
      force.add(axis)
    } else if (this.id === 'frisbee') {
      rotation.copy(this.body.rotation())
      axis.set(0, 1, 0).applyQuaternion(rotation)
      const along = Math.abs(velocity.dot(axis)) / speed
      const forward = speed * Math.sqrt(Math.max(0, 1 - along * along))
      force.addScaledVector(axis, frisbeeLift(forward) * (axis.y > 0 ? 1 : 0.2))
      force.addScaledVector(axis, -velocity.dot(axis) * 1.4)
    }
    this.body.applyImpulse(force.multiplyScalar(mass * step), true)
  }

  syncFromBody() {
    this.group.position.copy(this.body.translation())
    this.group.quaternion.copy(this.body.rotation())
  }
}

/** Speed for a drag gesture. `power` is 0 to 1, `turn` is the sideways angle in radians. */
export function throwSpeed(toy: ToyId, power: number, turn: number): Throw {
  const speed = 5.5 + power * (toy === 'frisbee' ? 7.5 : 15)
  const rise = toy === 'frisbee' ? 0.2 : 0.62
  return { x: Math.sin(turn) * Math.cos(rise) * speed, y: Math.sin(rise) * speed, z: -Math.cos(turn) * Math.cos(rise) * speed }
}

/** Fills `positions` with the expected path of a throw. */
export function predictPath(toy: ToyId, from: Throw, speed: Throw, positions: Float32Array, spacing = 0.055) {
  let { x, y, z } = from
  let { x: speedX, y: speedY, z: speedZ } = speed
  for (let index = 0; index < positions.length; index += 3) {
    positions[index] = x
    positions[index + 1] = y
    positions[index + 2] = z
    const total = Math.hypot(speedX, speedY, speedZ)
    const drag = DRAG[toy] * total
    const lift = toy === 'frisbee' ? frisbeeLift(Math.hypot(speedX, speedZ)) - speedY * 1.4 : 0
    speedX -= speedX * drag * spacing
    speedY += (lift - GRAVITY - speedY * drag) * spacing
    speedZ -= speedZ * drag * spacing
    x += speedX * spacing
    y += speedY * spacing
    z += speedZ * spacing
  }
}
