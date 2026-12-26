import { clamp, damp, wrapAngle } from '../../core/math'
import type { Obstacle } from '../fetch/dog-brain'
import { alongBridge, bridgeAt, EDGE } from './layout'

/** Movement rules for the person. No rendering, so they can be tested directly. */
export interface Solid extends Obstacle {
  /** Height of a flat top you can stand on. Without one, it is a wall. */
  top?: number
  /** Slim enough for the camera to look past. */
  isSlim?: boolean
}

export interface Walker { x: number; y: number; z: number; heading: number; speed: number; fall: number; isGrounded: boolean }
export interface Steering { /** Where to go, in world space; length 0 to 1. */ x: number; z: number; isRunning: boolean; jump: boolean }

export const WALK_SPEED = 3
export const RUN_SPEED = 6.4
const GRAVITY = 17
const JUMP_SPEED = 6.6
const BODY = 0.32
const STEP = 0.4
/** Metres up per metre along. Anything steeper is a bank to go round, not up. */
export const STEEPEST = 0.95
const SLIPPERY = 1.15
const PROBE = 0.35

/** Whether the ground rises too sharply from one spot to another nearby. Going down is always allowed. */
export const isTooSteep = (fromHeight: number, toHeight: number, distance: number) => toHeight - fromHeight > STEEPEST * distance

/** Handrails: someone on a deck stays on it until they walk off an end. */
function keepOnBridge(walker: Walker, wasX: number, wasZ: number) {
  const deck = bridgeAt(wasX, wasZ)
  if (!deck || walker.y < deck.height - STEP || walker.y > deck.height + 1) return
  const { bridge } = deck
  const { along, aside, length } = alongBridge(bridge, walker.x, walker.z)
  const excess = Math.abs(aside) - (bridge.halfWidth - 0.25)
  if (along < 0 || along > 1 || excess <= 0) return
  const back = excess * Math.sign(aside)
  walker.x += (back * (bridge.to[1] - bridge.from[1])) / length
  walker.z -= (back * (bridge.to[0] - bridge.from[0])) / length
}

/** What is underfoot. Standing below a bridge or stump is not the same as standing on it. */
export function floorAt(x: number, y: number, z: number, land: (x: number, z: number) => number, solids: readonly Solid[]) {
  let floor = land(x, z)
  const deck = bridgeAt(x, z)
  if (deck && y > deck.height - STEP) floor = Math.max(floor, deck.height)
  for (const solid of solids) {
    if (solid.top !== undefined && y > solid.top - 0.15 && Math.hypot(x - solid.x, z - solid.z) < solid.radius + 0.12) floor = Math.max(floor, solid.top)
  }
  return floor
}

/** Slides a point out of anything solid, and keeps it inside the village. */
export function pushOut(body: { x: number; y: number; z: number }, solids: readonly Solid[], size = BODY) {
  for (const solid of solids) {
    if (solid.top !== undefined && body.y > solid.top - 0.15) continue
    const offsetX = body.x - solid.x
    const offsetZ = body.z - solid.z
    const distance = Math.hypot(offsetX, offsetZ)
    const minimum = solid.radius + size
    if (distance >= minimum || distance === 0) continue
    body.x = solid.x + (offsetX / distance) * minimum
    body.z = solid.z + (offsetZ / distance) * minimum
  }
  const fromMiddle = Math.hypot(body.x, body.z)
  if (fromMiddle > EDGE) {
    body.x *= EDGE / fromMiddle
    body.z *= EDGE / fromMiddle
  }
}

export function walk(walker: Walker, steering: Steering, land: (x: number, z: number) => number, solids: readonly Solid[], delta: number) {
  const push = clamp(Math.hypot(steering.x, steering.z), 0, 1)
  const topSpeed = steering.isRunning ? RUN_SPEED : WALK_SPEED
  if (push > 0.05) {
    const turn = wrapAngle(Math.atan2(steering.x, steering.z) - walker.heading)
    walker.heading = wrapAngle(walker.heading + turn * (1 - Math.exp(-(walker.isGrounded ? 13 : 4) * delta)))
    const cornering = clamp(1 - (Math.abs(turn) - 0.9) / 2.4, 0.25, 1)
    walker.speed = damp(walker.speed, topSpeed * push * cornering, 9, delta)
  } else walker.speed = damp(walker.speed, 0, walker.isGrounded ? 13 : 2, delta)

  const wasX = walker.x
  const wasZ = walker.z
  let aheadX = Math.sin(walker.heading)
  let aheadZ = Math.cos(walker.heading)
  const under = (x: number, z: number) => floorAt(x, walker.y, z, land, solids)
  const here = under(wasX, wasZ)
  // In the air only what is out of reach blocks the way; on foot, anything too steep does.
  const isBlocked = (x: number, z: number) => (walker.isGrounded ? isTooSteep(here, under(wasX + x * PROBE, wasZ + z * PROBE), PROBE) : under(wasX + x * PROBE, wasZ + z * PROBE) > walker.y + STEP)
  if (walker.speed > 0.01 && isBlocked(aheadX, aheadZ)) {
    // Slide along the foot of the bank.
    const bankX = under(wasX + PROBE, wasZ) - under(wasX - PROBE, wasZ)
    const bankZ = under(wasX, wasZ + PROBE) - under(wasX, wasZ - PROBE)
    const steepness = Math.hypot(bankX, bankZ) || 1
    const uphill = Math.max(0, (aheadX * bankX + aheadZ * bankZ) / steepness)
    aheadX -= (bankX / steepness) * uphill
    aheadZ -= (bankZ / steepness) * uphill
    if (isBlocked(aheadX, aheadZ)) aheadX = aheadZ = 0
  }
  walker.x += aheadX * walker.speed * delta
  walker.z += aheadZ * walker.speed * delta
  keepOnBridge(walker, wasX, wasZ)
  pushOut(walker, solids)

  const slopeX = (land(walker.x + PROBE, walker.z) - land(walker.x - PROBE, walker.z)) / (PROBE * 2)
  const slopeZ = (land(walker.x, walker.z + PROBE) - land(walker.x, walker.z - PROBE)) / (PROBE * 2)
  const slope = Math.hypot(slopeX, slopeZ)
  if (steering.jump && walker.isGrounded && slope < SLIPPERY) {
    walker.fall = JUMP_SPEED
    walker.isGrounded = false
  }
  let floor = floorAt(walker.x, walker.y, walker.z, land, solids)
  if (slope > SLIPPERY && walker.isGrounded && floor === land(walker.x, walker.z)) {
    // Too steep to stand on: slither back down.
    walker.x -= (slopeX / slope) * 4 * delta
    walker.z -= (slopeZ / slope) * 4 * delta
    floor = floorAt(walker.x, walker.y, walker.z, land, solids)
  }
  if (walker.isGrounded && walker.y - floor < STEP) {
    walker.y = floor
    walker.fall = 0
    return
  }
  walker.isGrounded = false
  walker.fall -= GRAVITY * delta
  walker.y += walker.fall * delta
  if (walker.y <= floor && walker.fall <= 0) {
    walker.y = floor
    walker.fall = 0
    walker.isGrounded = true
  }
}
