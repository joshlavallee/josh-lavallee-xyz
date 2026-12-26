/**
 * The ship's shape as plain numbers: stepped drums around one axis, plus rounded limbs for the side
 * modules, the mast and the neck. The model is built from these, and the astronaut and the tether
 * collide with them, so what you see is what you bump into. No rendering code in here.
 *
 * Ship space: the hull's axis is the Z axis, running away from the viewer towards -Z, with +Y up.
 */

export interface Drum { near: number; far: number; nearRadius: number; farRadius: number }
export interface Limb { from: readonly [number, number, number]; to: readonly [number, number, number]; radius: number }
export interface Spot { x: number; y: number; z: number }

/** Where ship space sits in the scene: below the camera, nose tipped up a little so the far end rises into view. */
export const SHIP_ORIGIN: Spot = { x: 0, y: -5.1, z: 9 }
export const SHIP_PITCH = 0.157
const PITCH_COS = Math.cos(SHIP_PITCH)
const PITCH_SIN = Math.sin(SHIP_PITCH)

export const NEAR_COLLAR: Drum = { near: 1, far: -6.35, nearRadius: 2.1, farRadius: 2.1 }
export const FLANGE: Drum = { near: -6.35, far: -6.95, nearRadius: 2.25, farRadius: 2.25 }
export const BARREL: Drum = { near: -6.95, far: -12, nearRadius: 2.0, farRadius: 1.5 }
export const RAIL_COLLAR: Drum = { near: -12, far: -12.9, nearRadius: 1.56, farRadius: 1.56 }
export const FAR_DRUM: Drum = { near: -12.9, far: -16.2, nearRadius: 1.38, farRadius: 1.2 }
export const NECK: Drum = { near: -16.2, far: -24, nearRadius: 0.62, farRadius: 0.62 }
/** The trussed ring at the far end, treated as a solid disc so nobody slips between its spokes. */
export const RING = { z: -16.6, radius: 1.9, depth: 0.34 }
const RING_DISC: Drum = { near: RING.z + RING.depth / 2 + 0.05, far: RING.z - RING.depth / 2 - 0.05, nearRadius: RING.radius + 0.1, farRadius: RING.radius + 0.1 }

export const DRUMS: readonly Drum[] = [NEAR_COLLAR, FLANGE, BARREL, RAIL_COLLAR, FAR_DRUM, NECK, RING_DISC]

/** The mast stands on top of the far drum. */
export const MAST = { z: -14.3, base: 1.28, height: 2.05 }
/** The side modules: where each leaves the hull, where it ends, and the fat pod near its tip. */
export const RIGHT_ARM = { from: [1.1, 0.5, -12.45], to: [11.5, -0.1, -16.2], radius: 0.6, podFrom: 0.56, podTo: 0.82, podRadius: 1.05 } as const
export const LEFT_ARM = { from: [-1.1, 0.1, -12.45], to: [-6.2, -1.5, -14.6], radius: 0.52, podFrom: 0.6, podTo: 1, podRadius: 0.9 } as const

/** Two fat tanks slung either side of the near collar, lying along the hull. */
export const SPONSONS: readonly Limb[] = [
  { from: [3.4, 0.7, 1], to: [3.4, 0.7, -6.6], radius: 1.6 },
  { from: [-3.4, 0.7, 1], to: [-3.4, 0.7, -6.6], radius: 1.6 },
]

const along = (arm: typeof RIGHT_ARM | typeof LEFT_ARM, amount: number): [number, number, number] => [
  arm.from[0] + (arm.to[0] - arm.from[0]) * amount,
  arm.from[1] + (arm.to[1] - arm.from[1]) * amount,
  arm.from[2] + (arm.to[2] - arm.from[2]) * amount,
]

export const LIMBS: readonly Limb[] = [
  ...SPONSONS,
  { from: RIGHT_ARM.from, to: RIGHT_ARM.to, radius: RIGHT_ARM.radius + 0.08 },
  { from: along(RIGHT_ARM, RIGHT_ARM.podFrom), to: along(RIGHT_ARM, RIGHT_ARM.podTo), radius: RIGHT_ARM.podRadius },
  { from: LEFT_ARM.from, to: LEFT_ARM.to, radius: LEFT_ARM.radius + 0.08 },
  { from: along(LEFT_ARM, LEFT_ARM.podFrom), to: along(LEFT_ARM, LEFT_ARM.podTo), radius: LEFT_ARM.podRadius },
  { from: [0, MAST.base, MAST.z], to: [0, MAST.base + MAST.height - 0.3, MAST.z], radius: 0.36 },
  { from: [-0.55, MAST.base + MAST.height, MAST.z], to: [0.55, MAST.base + MAST.height, MAST.z], radius: 0.32 },
]

/** Radius of a drum at a place along the axis. */
export function drumRadius(drum: Drum, z: number) {
  const amount = Math.min(Math.max((drum.near - z) / (drum.near - drum.far), 0), 1)
  return drum.nearRadius + (drum.farRadius - drum.nearRadius) * amount
}

/** Distance from a point in ship space to the ship's surface: negative inside. */
export function distanceInShipSpace(x: number, y: number, z: number) {
  const reach = Math.hypot(x, y)
  let nearest = Infinity
  for (const drum of DRUMS) {
    const radial = reach - drumRadius(drum, z)
    const axial = Math.max(z - drum.near, drum.far - z)
    const distance = radial > 0 && axial > 0 ? Math.hypot(radial, axial) : Math.max(radial, axial)
    if (distance < nearest) nearest = distance
  }
  for (const limb of LIMBS) {
    const spanX = limb.to[0] - limb.from[0]
    const spanY = limb.to[1] - limb.from[1]
    const spanZ = limb.to[2] - limb.from[2]
    const offsetX = x - limb.from[0]
    const offsetY = y - limb.from[1]
    const offsetZ = z - limb.from[2]
    const amount = Math.min(Math.max((offsetX * spanX + offsetY * spanY + offsetZ * spanZ) / (spanX * spanX + spanY * spanY + spanZ * spanZ), 0), 1)
    const distance = Math.hypot(offsetX - spanX * amount, offsetY - spanY * amount, offsetZ - spanZ * amount) - limb.radius
    if (distance < nearest) nearest = distance
  }
  return nearest
}

/** Scene coordinates to ship space. */
export function toShipSpace(out: Spot, x: number, y: number, z: number) {
  const offsetY = y - SHIP_ORIGIN.y
  const offsetZ = z - SHIP_ORIGIN.z
  out.x = x - SHIP_ORIGIN.x
  out.y = offsetY * PITCH_COS + offsetZ * PITCH_SIN
  out.z = -offsetY * PITCH_SIN + offsetZ * PITCH_COS
  return out
}

/** Ship space to scene coordinates. */
export function toScene(out: Spot, x: number, y: number, z: number) {
  out.x = x + SHIP_ORIGIN.x
  const sceneY = y * PITCH_COS - z * PITCH_SIN
  const sceneZ = y * PITCH_SIN + z * PITCH_COS
  out.y = sceneY + SHIP_ORIGIN.y
  out.z = sceneZ + SHIP_ORIGIN.z
  return out
}

const scratch: Spot = { x: 0, y: 0, z: 0 }
/** How far below the hull's axis a floating body may sink before it is turned back. */
const FLOOR = -0.2

/**
 * The ship as a body floating beside it meets it: the hull itself, plus an unseen floor level with its
 * waist. Without the floor a hard pull slides the astronaut down a flank and out of sight underneath.
 */
export function keepOutDistance(x: number, y: number, z: number) {
  toShipSpace(scratch, x, y, z)
  return Math.min(distanceInShipSpace(scratch.x, scratch.y, scratch.z), scratch.y - FLOOR)
}

/** The direction away from the ship and its floor at a point in the scene. */
export function keepOutNormal(out: Spot, x: number, y: number, z: number) {
  const step = 0.02
  const slopeX = keepOutDistance(x + step, y, z) - keepOutDistance(x - step, y, z)
  const slopeY = keepOutDistance(x, y + step, z) - keepOutDistance(x, y - step, z)
  const slopeZ = keepOutDistance(x, y, z + step) - keepOutDistance(x, y, z - step)
  const size = Math.hypot(slopeX, slopeY, slopeZ) || 1
  out.x = slopeX / size
  out.y = slopeY / size
  out.z = slopeZ / size
  return out
}

/** Distance from a point in the scene to the ship's surface: negative inside. */
export function shipDistance(x: number, y: number, z: number) {
  toShipSpace(scratch, x, y, z)
  return distanceInShipSpace(scratch.x, scratch.y, scratch.z)
}

/** The direction straight away from the ship at a point in the scene. */
export function shipNormal(out: Spot, x: number, y: number, z: number) {
  const step = 0.02
  const slopeX = shipDistance(x + step, y, z) - shipDistance(x - step, y, z)
  const slopeY = shipDistance(x, y + step, z) - shipDistance(x, y - step, z)
  const slopeZ = shipDistance(x, y, z + step) - shipDistance(x, y, z - step)
  const size = Math.hypot(slopeX, slopeY, slopeZ) || 1
  out.x = slopeX / size
  out.y = slopeY / size
  out.z = slopeZ / size
  return out
}
