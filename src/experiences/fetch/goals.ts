import { BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry, type BufferGeometry, type Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { World } from '@dimforge/rapier3d-compat'
import { smoothstep } from '../../core/math'
import type { Rapier } from '../../core/physics'
import type { Obstacle, Point } from './dog-brain'
import type { Terrain } from './terrain'

const RING = 1.3
const RING_HEIGHT = 2.25
/** The ring leans back, to face a toy that is coming down. */
const TILT = 0.5
const LEAN_UP = Math.sin(TILT)
const LEAN_OUT = Math.cos(TILT)
/** The ring's middle sits this far behind its post, so its lowest point is on top of the post. */
const SET_BACK = RING * LEAN_UP
/** How far ahead a near miss is seen, in seconds, and how hard it is pulled in. */
const PULL_SECONDS = 0.36
const PULL = 7
/** Where the hoop stands in turn. All inside the throwing lane, clear of the crates. */
const SPOTS: readonly Point[] = [{ x: -1.9, z: -3.5 }, { x: 2.2, z: -8.5 }, { x: -1.4, z: -13 }, { x: -2.8, z: -9.5 }, { x: 2.6, z: -14 }, { x: 0.3, z: -6.5 }]
const MOVE_SECONDS = 1.5

function tinted(geometry: BufferGeometry, color: (index: number) => string) {
  geometry.deleteAttribute('uv')
  const positions = geometry.getAttribute('position')
  const colors = new Float32Array(positions.count * 3)
  const shade = new Color()
  for (let index = 0; index < positions.count; index++) shade.set(color(index)).toArray(colors, index * 3)
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}

/** A hoop on a post to throw through. It moves to a new place each time a toy goes through. */
export function createHoop(RAPIER: Rapier, world: World, terrain: Terrain, player: Point) {
  const segments = 40
  const POST = RING_HEIGHT - RING * LEAN_OUT
  const ring = tinted(new TorusGeometry(RING, 0.06, 10, segments).rotateX(-TILT).translate(0, RING_HEIGHT, -SET_BACK), (index) => (Math.floor((index % (segments + 1)) / 5) % 2 ? '#f6f1e6' : '#e3412d'))
  const post = tinted(new CylinderGeometry(0.045, 0.06, POST + 0.4, 8).translate(0, (POST - 0.4) / 2, 0), () => '#f6f1e6')
  const foot = tinted(new ConeGeometry(0.28, 0.2, 10).translate(0, 0.06, 0), () => '#e3412d')
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, emissive: '#ffd27a', emissiveIntensity: 0 })
  const mesh = new Mesh(mergeGeometries([ring, post, foot]), material)
  for (const part of [ring, post, foot]) part.dispose()
  mesh.castShadow = true
  const group = new Group()
  group.add(mesh)

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased())
  const beads = 22
  for (let bead = 0; bead < beads; bead++) {
    const turn = (bead / beads) * Math.PI * 2
    world.createCollider(RAPIER.ColliderDesc.ball(0.07).setTranslation(Math.cos(turn) * RING, RING_HEIGHT + Math.sin(turn) * RING * LEAN_OUT, -SET_BACK - Math.sin(turn) * RING * LEAN_UP).setRestitution(0.5), body)
  }
  world.createCollider(RAPIER.ColliderDesc.cylinder(POST / 2, 0.06).setTranslation(0, POST / 2, 0).setRestitution(0.4), body)

  const obstacle: Obstacle = { x: 0, z: 0, radius: 0.12 }
  const place = { x: 0, y: 0, z: 0 }
  const normal = { x: 0, y: LEAN_UP, z: LEAN_OUT }
  const middle = { x: 0, y: 0, z: 0 }
  const next = { x: 0, y: 0, z: 0 }
  let spot = 0
  let moving = 0
  let flash = 0
  let sunk = 0

  const stand = (index: number) => {
    spot = index % SPOTS.length
    const { x, z } = SPOTS[spot]
    const heading = Math.atan2(player.x - x, player.z - z)
    Object.assign(place, { x, y: terrain.heightAt(x, z), z })
    Object.assign(normal, { x: Math.sin(heading) * LEAN_OUT, z: Math.cos(heading) * LEAN_OUT })
    Object.assign(middle, { x: x - Math.sin(heading) * SET_BACK, y: place.y + RING_HEIGHT, z: z - Math.cos(heading) * SET_BACK })
    Object.assign(obstacle, { x, z })
    group.rotation.y = heading
    body.setNextKinematicRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) })
  }
  stand(0)
  body.setTranslation(place, true)
  body.setRotation({ x: 0, y: Math.sin(group.rotation.y / 2), z: 0, w: Math.cos(group.rotation.y / 2) }, true)

  return {
    group, obstacle,
    /** The middle of the ring, for effects. */
    centre(target: Vector3) { return target.set(middle.x, middle.y - sunk, middle.z) },
    /** True when the toy has just passed through the ring, between two physics steps. */
    passed(before: { x: number; y: number; z: number }, after: { x: number; y: number; z: number }) {
      if (moving > 0) return false
      const sideBefore = (before.x - middle.x) * normal.x + (before.y - middle.y) * normal.y + (before.z - middle.z) * normal.z
      const sideAfter = (after.x - middle.x) * normal.x + (after.y - middle.y) * normal.y + (after.z - middle.z) * normal.z
      if (sideBefore * sideAfter >= 0) return false
      const along = sideBefore / (sideBefore - sideAfter)
      const offsetX = before.x + (after.x - before.x) * along - middle.x
      const offsetY = before.y + (after.y - before.y) * along - middle.y
      const offsetZ = before.z + (after.z - before.z) * along - middle.z
      return Math.hypot(offsetX, offsetY, offsetZ) < RING - 0.05
    },
    /**
     * A toy about to pass just outside the ring is drawn a little towards its middle: enough to turn a
     * near miss into a rattle through, not enough to save a poor throw. Changes `velocity` and returns
     * true when it did.
     */
    pull(position: { x: number; y: number; z: number }, velocity: { x: number; y: number; z: number }, gravity: number, step: number) {
      if (moving > 0) return false
      const side = (position.x - middle.x) * normal.x + (position.y - middle.y) * normal.y + (position.z - middle.z) * normal.z
      const closing = -(velocity.x * normal.x + velocity.y * normal.y + velocity.z * normal.z)
      if (side <= 0 || closing <= 0.5) return false
      const seconds = side / closing
      if (seconds > PULL_SECONDS) return false
      // Where it would cross the ring's plane, measured from the middle and kept within the plane.
      let offsetX = position.x + velocity.x * seconds - middle.x
      let offsetY = position.y + velocity.y * seconds - 0.5 * gravity * seconds * seconds - middle.y
      let offsetZ = position.z + velocity.z * seconds - middle.z
      const off = offsetX * normal.x + offsetY * normal.y + offsetZ * normal.z
      offsetX -= off * normal.x
      offsetY -= off * normal.y
      offsetZ -= off * normal.z
      const miss = Math.hypot(offsetX, offsetY, offsetZ)
      if (miss < RING * 0.45 || miss > RING * 1.5) return false
      velocity.x -= offsetX * PULL * step
      velocity.y -= offsetY * PULL * step
      velocity.z -= offsetZ * PULL * step
      return true
    },
    /** Celebrates, then sinks and comes up somewhere new. */
    score(isCalm: boolean) {
      flash = 1
      moving = isCalm ? 0.01 : MOVE_SECONDS
    },
    step(delta: number) {
      if (moving > 0) {
        const before = moving
        moving = Math.max(0, moving - delta)
        // Wait a moment, sink, change place underground, rise.
        const half = MOVE_SECONDS * 0.4
        if (before > half && moving <= half) stand(spot + 1)
        sunk = moving > half ? smoothstep(MOVE_SECONDS * 0.75, half, moving) * 3.6 : smoothstep(0, half, moving) * 3.6
        if (moving === 0) sunk = 0
      }
      next.x = place.x
      next.y = place.y - sunk
      next.z = place.z
      body.setNextKinematicTranslation(next)
    },
    update(delta: number, night: number) {
      flash = Math.max(0, flash - delta * 1.4)
      material.emissiveIntensity = flash * 1.6 + night * 0.08
      group.position.set(place.x, place.y - sunk, place.z)
    },
  }
}

/** A pennant planted where the longest throw landed. */
export function createRecordFlag(terrain: Terrain) {
  const pole = tinted(new CylinderGeometry(0.018, 0.022, 1.5, 6).translate(0, 0.65, 0), () => '#f6f1e6')
  const pennant = tinted(new ConeGeometry(0.16, 0.5, 3, 1).rotateZ(-Math.PI / 2).scale(1, 1, 0.08).translate(0.27, 1.22, 0), () => '#ff8a3d')
  const mesh = new Mesh(mergeGeometries([pole, pennant]), new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: '#ff8a3d', emissiveIntensity: 0 }))
  pole.dispose()
  pennant.dispose()
  mesh.castShadow = true
  mesh.visible = false
  let rise = 1
  return {
    mesh,
    plant(spot: Point, isNew: boolean) {
      mesh.position.set(spot.x, terrain.heightAt(spot.x, spot.z), spot.z)
      mesh.visible = true
      rise = isNew ? 0 : 1
    },
    update(delta: number, elapsed: number, night: number) {
      rise = Math.min(1, rise + delta * 2.5)
      mesh.scale.setScalar(Math.max(0.001, rise * (2 - rise)))
      mesh.rotation.y = Math.sin(elapsed * 2.1) * 0.25 + 0.5
      mesh.material.emissiveIntensity = night * 0.35
    },
  }
}
