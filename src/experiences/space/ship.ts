import { Color, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type Texture } from 'three'
import { createRandom, mix, smoothstep } from '../../core/math'
import { Forge, place } from './forge'
import { BARREL, FAR_DRUM, FLANGE, LEFT_ARM, MAST, NEAR_COLLAR, NECK, RAIL_COLLAR, RIGHT_ARM, RING, SHIP_ORIGIN, SHIP_PITCH, SPONSONS, drumRadius, type Drum } from './hull-shape'
import { addRimLight, type RimLight } from './rim'

/** A small light on the ship, in ship space. `period` of 0 means it stays on. */
export interface ShipLamp { position: Vector3; color: Color; size: number; period: number; phase: number }

const DEGREES = Math.PI / 180
/** Only the upper part of each drum is ever seen, so detail is spent there. */
const DETAIL_ARC = 118 * DEGREES
const FRAME_DARK = '#15181a'
const FRAME_MID = '#262b2d'
const FRAME_PALE = '#4a5153'

/** A frame on the hull's skin: Y points out of the hull, Z runs back towards the viewer, X around the hull. */
function onSkin(z: number, angle: number, radius: number) {
  const outward = new Vector3(Math.sin(angle), Math.cos(angle), 0)
  const around = new Vector3(Math.cos(angle), -Math.sin(angle), 0)
  return new Matrix4().makeBasis(around, outward, new Vector3(0, 0, 1)).setPosition(outward.clone().multiplyScalar(radius).setZ(z))
}

/** A frame whose Y axis runs from one point to another, for building along an arm. */
function alongLine(from: readonly [number, number, number], to: readonly [number, number, number]) {
  const start = new Vector3(...from)
  const direction = new Vector3(...to).sub(start)
  const span = direction.length()
  const frame = new Matrix4().compose(start, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.divideScalar(span)), new Vector3(1, 1, 1))
  return { frame, span }
}

/** How strongly the planet lights an edge at a place round the hull: bright on the upper right, fading out to the left. */
const edgeLevel = (angle: number) => 0.03 + 0.97 * smoothstep(-45 * DEGREES, 55 * DEGREES, angle) * (1 - 0.65 * smoothstep(70 * DEGREES, 118 * DEGREES, angle))
/**
 * How much of the planet a plate gives back, by where it sits round the hull: little on the left flank
 * and beside the spine, most on the upper right shoulder. Mirror-like metal seen end on would reflect
 * evenly, so the gradient is built into the plates themselves.
 */
const sheen = (angle: number) => 0.1 + 1.3 * smoothstep(-25 * DEGREES, 42 * DEGREES, angle) * (1 - 0.6 * smoothstep(58 * DEGREES, 100 * DEGREES, angle)) * (0.45 + 0.55 * smoothstep(4 * DEGREES, 22 * DEGREES, Math.abs(angle))) + 0.1 * smoothstep(-35 * DEGREES, -75 * DEGREES, angle)
const lit = (level: number) => new Color(level, level, level)

const steel = (level: number, warmth = 0) => new Color(level * (1 + warmth * 0.2), level * 1.02, level * (0.96 - warmth * 0.25))

/** A curved plate standing proud of a drum, with skirts down to the skin so the gaps between plates read as dark seams. */
function plate(forge: Forge, drum: Drum, near: number, far: number, angleFrom: number, angleTo: number, lift: number, color: Color, slant = 0) {
  const steps = Math.max(1, Math.round((angleTo - angleFrom) / (7 * DEGREES)))
  const points: number[] = []
  const triangles: number[] = []
  for (let step = 0; step <= steps; step++) {
    for (const z of [near, far]) {
      // A slant shifts the far edge round the drum, which turns the seams between plates into diagonals.
      const angle = mix(angleFrom, angleTo, step / steps) + (z === far ? slant : 0)
      const sine = Math.sin(angle)
      const cosine = Math.cos(angle)
      const radius = drumRadius(drum, z)
      points.push(sine * (radius + lift), cosine * (radius + lift), z, sine * (radius - 0.02), cosine * (radius - 0.02), z)
    }
  }
  // Four points per step: near top, near bottom, far top, far bottom.
  for (let step = 0; step < steps; step++) {
    const here = step * 4
    const next = here + 4
    triangles.push(here, next, next + 2, here, next + 2, here + 2)
    triangles.push(here + 1, next + 1, next, here + 1, next, here)
    triangles.push(next + 3, here + 3, here + 2, next + 3, here + 2, next + 2)
  }
  const last = steps * 4
  triangles.push(3, 1, 0, 3, 0, 2, last + 1, last + 3, last + 2, last + 1, last + 2, last)
  forge.mesh(points, triangles, color)
}

/** The plain skin of a drum, open at both ends. */
function skin(forge: Forge, drum: Drum, sides: number, color: Color | string, inset = 0) {
  const length = drum.near - drum.far
  forge.prism(drum.nearRadius - inset, drum.farRadius - inset, length, sides, place(0, 0, (drum.near + drum.far) / 2, Math.PI / 2, 0, 0), color, true)
}

/** A flat ring closing the step between two drums of different size. */
function step(forge: Forge, z: number, innerRadius: number, outerRadius: number, color: Color | string) {
  const sides = 48
  const points: number[] = []
  const triangles: number[] = []
  for (let side = 0; side <= sides; side++) {
    const angle = (side / sides) * Math.PI * 2
    points.push(Math.sin(angle) * outerRadius, Math.cos(angle) * outerRadius, z, Math.sin(angle) * innerRadius, Math.cos(angle) * innerRadius, z)
  }
  for (let side = 0; side < sides; side++) {
    const here = side * 2
    // Both windings: the step is seen from whichever side is the smaller drum.
    triangles.push(here, here + 1, here + 2, here + 2, here + 1, here + 3, here + 2, here + 1, here, here + 3, here + 1, here + 2)
  }
  forge.mesh(points, triangles, color)
}

/**
 * A thin bright line round a drum: the lip of a rim catching the planet. Drawn as lit geometry, not as a
 * reflection, so it stays a crisp line however far away it is.
 */
function lip(forge: Forge, radius: number, z: number, width: number, strength = 1) {
  const ring: Drum = { near: z + width / 2, far: z - width / 2, nearRadius: radius, farRadius: radius }
  const pieces = 30
  for (let piece = 0; piece < pieces; piece++) {
    const from = mix(-DETAIL_ARC, DETAIL_ARC, piece / pieces)
    const to = mix(-DETAIL_ARC, DETAIL_ARC, (piece + 1) / pieces)
    plate(forge, ring, ring.near, ring.far, from, to, 0, lit(edgeLevel((from + to) / 2) * strength))
  }
}

interface Plating {
  lift: number; gap: number; level: number
  /** Half-width, in radians, of a channel left clear along the crown. */
  skipSpine?: number
  /** How far each row leans, as a share of one plate's width. */
  slant?: number
  rivets?: Forge
  /** Where the few polished plates go: they catch the light when their neighbours do not. */
  gloss?: Forge
  /** Where bright lips along plate edges go. */
  lips?: Forge
}

/**
 * A continuous skin of plates over the visible arc of a drum, parted only by thin dark seams. Plates
 * differ a little in tone, a few are polished, and rows lean alternate ways.
 */
function plating(forge: Forge, drum: Drum, rows: number, columns: number, random: () => number, options: Plating) {
  const length = drum.near - drum.far
  const cell = (DETAIL_ARC * 2) / columns
  for (let row = 0; row < rows; row++) {
    // Offset alternate rows like brickwork.
    const shift = row % 2 === 0 ? 0 : 0.5
    const slant = (options.slant ?? 0) * cell * (row % 2 === 0 ? 1 : -1)
    for (let column = -1; column < columns; column++) {
      let angleFrom = Math.max(-DETAIL_ARC, mix(-DETAIL_ARC, DETAIL_ARC, (column + shift) / columns))
      let angleTo = Math.min(DETAIL_ARC, mix(-DETAIL_ARC, DETAIL_ARC, (column + 1 + shift) / columns))
      // Plates stop short of the crown where a spine runs along it, leaving a clean channel.
      if (options.skipSpine) {
        const keepClear = options.skipSpine + Math.abs(slant)
        if ((angleFrom + angleTo) / 2 > 0) angleFrom = Math.max(angleFrom, keepClear)
        else angleTo = Math.min(angleTo, -keepClear)
      }
      if (angleTo - angleFrom < 2 * DEGREES) continue
      const near = drum.near - (row / rows) * length - options.gap
      const far = drum.near - ((row + 1) / rows) * length + options.gap
      const radius = drumRadius(drum, (near + far) / 2)
      const seam = options.gap / radius
      const roll = random()
      const isPolished = options.gloss !== undefined && roll > 0.8
      const level = options.level * sheen((angleFrom + angleTo) / 2) * (roll < 0.15 ? 0.6 : 0.85 + random() * 0.3)
      plate(isPolished ? options.gloss! : forge, drum, near, far, angleFrom + seam, angleTo - seam, options.lift, steel(level, random() * 0.4 - 0.1), slant)
      if (options.lips && random() < 0.35) {
        const middle = (angleFrom + angleTo) / 2
        plate(options.lips, drum, far + 0.011, far, angleFrom + seam + slant, angleTo - seam + slant, options.lift + 0.004, lit(edgeLevel(middle) * (0.35 + random() * 0.5)))
      }
      if (!options.rivets) continue
      for (const [angle, z] of [[angleFrom + seam * 4, near - 0.04], [angleTo - seam * 4, near - 0.04]]) {
        options.rivets.box(0.02, 0.014, 0.02, onSkin(z, angle, drumRadius(drum, z) + options.lift + 0.004), FRAME_PALE)
      }
    }
  }
}

/** A handrail standing off the skin on short posts, running along the hull. */
function handrail(forge: Forge, edges: Forge, drum: Drum, near: number, far: number, angle: number, posts: number, height = 0.11) {
  const ends: Vector3[] = []
  for (let post = 0; post < posts; post++) {
    const z = mix(near, far, post / (posts - 1))
    const frame = onSkin(z, angle, drumRadius(drum, z))
    const foot = new Vector3(0, 0, 0).applyMatrix4(frame)
    const top = new Vector3(0, height, 0).applyMatrix4(frame)
    forge.beam(foot, top, 0.016, FRAME_MID)
    ends.push(top)
  }
  for (let post = 1; post < ends.length; post++) edges.beam(ends[post - 1], ends[post], 0.009, lit(edgeLevel(angle) * 0.85), 4)
}

/** A block with sloping sides, so that some face of it always catches the planet's light. */
function block(forge: Forge, width: number, height: number, depth: number, at: Matrix4, color: Color | string, taper = 0.78) {
  forge.prism(Math.SQRT1_2 * taper, Math.SQRT1_2, height, 4, at.clone().multiply(place(0, 0, 0, 0, Math.PI / 4)).scale(new Vector3(width, 1, depth)), color)
}

/** A small bolted box of equipment sitting on the skin. */
function crate(forge: Forge, frame: Matrix4, width: number, height: number, depth: number, color: Color | string, random: () => number) {
  forge.within(frame, () => {
    block(forge, width, height, depth, place(0, height / 2, 0), color)
    forge.box(width * 1.12, 0.03, depth * 1.12, place(0, 0.015, 0), FRAME_DARK)
    forge.box(width * 0.5, 0.035, depth * 0.45, place(0, height + 0.017, (random() - 0.5) * depth * 0.2), FRAME_PALE)
    if (random() < 0.6) forge.prism(width * 0.16, width * 0.16, 0.06, 6, place(width * 0.2, height + 0.05, depth * 0.15), FRAME_MID)
  })
}

export function createShip(options: { isDetailed: boolean; reflections: Texture; rim: RimLight }) {
  const random = createRandom(2187)
  const plates = new Forge()
  const gloss = new Forge()
  const frames = new Forge()
  const matte = new Forge()
  const edges = new Forge()
  const glows = new Forge()
  const lamps: ShipLamp[] = []
  const around = options.isDetailed ? 40 : 28
  const lamp = (position: Vector3, color: string, size: number, period = 0, phase = 0) => lamps.push({ position, color: new Color(color), size, period, phase })
  /** A tiny lit square with a soft halo. */
  const statusLight = (frame: Matrix4, color: string, size = 0.035, period = 0) => {
    glows.box(size, 0.012, size, frame.clone().multiply(place(0, 0.01, 0)), color)
    lamp(new Vector3(0, 0.02, 0).applyMatrix4(frame), color, size * 5, period, random() * 6)
  }

  // Skins and the steps between them.
  skin(frames, NEAR_COLLAR, around, '#101314')
  skin(frames, FLANGE, around, '#1a1e20')
  skin(frames, BARREL, around, '#0c0e0f')
  skin(frames, RAIL_COLLAR, around, '#16191b')
  skin(frames, FAR_DRUM, around, '#0c0e0f')
  skin(frames, NECK, 12, '#141718')
  step(frames, FLANGE.near, NEAR_COLLAR.farRadius, FLANGE.nearRadius, '#1d2123')
  step(frames, FLANGE.far, BARREL.nearRadius, FLANGE.farRadius, '#1d2123')
  step(frames, BARREL.far, BARREL.farRadius, RAIL_COLLAR.nearRadius, '#1d2123')
  step(frames, RAIL_COLLAR.far, FAR_DRUM.nearRadius, RAIL_COLLAR.farRadius, '#1d2123')
  step(frames, FAR_DRUM.far, NECK.nearRadius, FAR_DRUM.farRadius, '#181b1d')

  // Near collar: the dark, busy end under the viewer, all in greys. Two broad raised bands curve
  // across the frame with a ribbed trough between them; in it sit round bolted ports, the boxy unit with
  // its round fitting on the crown, a fat ribbed hose over the left shoulder and pipes round the right.
  const collarRadius = NEAR_COLLAR.farRadius
  const troughNear = -5.3
  const troughFar = -6.05
  const troughMiddle = (troughNear + troughFar) / 2
  plating(plates, { ...NEAR_COLLAR, near: -3.4, far: -4.95 }, 2, 12, random, { lift: 0.02, gap: 0.015, level: 0.3, slant: 0.2 })
  for (const [near, far] of [[-4.95, troughNear], [troughFar, NEAR_COLLAR.far]]) {
    const band: Drum = { near, far, nearRadius: collarRadius + 0.1, farRadius: collarRadius + 0.1 }
    skin(frames, band, around, '#3b4245')
    step(frames, near, collarRadius, band.nearRadius, '#4b5356')
    step(frames, far, collarRadius, band.nearRadius, '#2a3033')
    lip(edges, band.nearRadius + 0.004, far + 0.006, 0.007, 0.55)
    for (let bolt = -13; bolt <= 13; bolt++) frames.box(0.045, 0.03, 0.045, onSkin((near + far) / 2, bolt * 8.4 * DEGREES, band.nearRadius + 0.01), '#596164')
  }
  for (let rib = -12; rib <= 12; rib++) {
    if (Math.abs(rib) < 2) continue
    frames.box(0.07, 0.11, troughNear - troughFar, onSkin(troughMiddle, rib * 9 * DEGREES, collarRadius).multiply(place(0, 0.045, 0)), rib % 2 === 0 ? '#474f52' : '#343b3e')
  }
  // Round ports with bolted caps.
  for (const [angle, size] of [[22.5, 0.2], [49.5, 0.17], [-49.5, 0.17], [76.5, 0.17], [-76.5, 0.17], [103.5, 0.16]]) {
    frames.within(onSkin(troughMiddle, angle * DEGREES, collarRadius), () => {
      frames.prism(size, size * 1.15, 0.13, 10, place(0, 0.065, 0), '#3f474a')
      frames.prism(size * 0.7, size * 0.7, 0.04, 10, place(0, 0.15, 0), '#596164')
      frames.prism(size * 0.28, size * 0.34, 0.05, 6, place(0, 0.19, 0), '#6a7376')
      for (let bolt = 0; bolt < 6; bolt++) frames.box(0.03, 0.03, 0.03, place(Math.cos(bolt * 1.047) * size * 0.88, 0.14, Math.sin(bolt * 1.047) * size * 0.88), '#6a7376')
    })
  }
  // The boxy unit on the crown, with its round fitting nearest the viewer.
  frames.within(onSkin(-5.68, 0, collarRadius).multiply(new Matrix4().makeScale(0.74, 0.74, 0.74)), () => {
    frames.box(0.9, 0.16, 1.5, place(0, 0.08, 0), '#2b3134')
    block(frames, 0.66, 0.26, 0.6, place(0, 0.29, -0.4), '#434b4e', 0.72)
    block(frames, 0.36, 0.14, 0.32, place(0, 0.49, -0.4), '#596164', 0.7)
    frames.box(0.5, 0.03, 0.05, place(0, 0.43, -0.12), '#6a7376')
    for (const slot of [-0.16, 0, 0.16]) frames.box(0.1, 0.12, 0.02, place(slot, 0.28, -0.09), '#1c2022')
    frames.prism(0.3, 0.34, 0.14, 12, place(0, 0.23, 0.36), '#3f474a')
    frames.prism(0.21, 0.21, 0.05, 12, place(0, 0.325, 0.36), '#596164')
    frames.prism(0.09, 0.11, 0.07, 8, place(0, 0.38, 0.36), '#6f787b')
    for (let bolt = 0; bolt < 8; bolt++) frames.box(0.035, 0.03, 0.035, place(Math.cos(bolt * 0.785) * 0.265, 0.31, 0.36 + Math.sin(bolt * 0.785) * 0.265), '#6f787b')
    for (const side of [-1, 1]) {
      frames.box(0.07, 0.2, 1.36, place(side * 0.52, 0.1, 0), '#363d40')
      block(frames, 0.2, 0.15, 0.26, place(side * 0.3, 0.235, -0.82), '#434b4e')
    }
    glows.box(0.05, 0.02, 0.05, place(0.12, 0.57, -0.3), '#7dff9a')
    glows.box(0.05, 0.02, 0.05, place(-0.1, 0.57, -0.3), '#ffb054')
  })
  // The hose: fat, ribbed, snaking up over the left shoulder and into the flange.
  const hose = [[-1.2, -4.7], [-1.0, -5.1], [-0.92, -5.5], [-0.72, -5.9], [-0.64, -6.3]].map(([x, z], index) => {
    const reach = collarRadius + 0.33 + Math.sin(index * 1.3) * 0.04
    const angle = Math.asin(x / reach)
    return new Vector3(x, Math.cos(angle) * reach, z)
  })
  frames.pipe(hose, 0.18, 8, '#2b3134', 16)
  for (let rib = 0; rib < 15; rib++) {
    const stretch = Math.min(Math.floor((rib / 15) * 4), 3)
    const from = new Vector3().lerpVectors(hose[stretch], hose[stretch + 1], (rib / 15) * 4 - stretch)
    const to = hose[stretch + 1].clone().sub(hose[stretch]).normalize().multiplyScalar(0.05).add(from)
    frames.beam(from, to, 0.215, rib % 5 === 4 ? '#6a7376' : '#4b5356', 8)
  }
  // Pipes curving round the right-hand corner, and one round the left beyond the hose.
  for (const [startAngle, endAngle, radius, lift, side] of [[30, 76, 0.065, 0.22, 1], [36, 88, 0.05, 0.32, 1], [42, 96, 0.04, 0.18, 1], [44, 96, 0.055, 0.24, -1]]) {
    const points = [0, 0.3, 0.6, 1].map((amount) => new Vector3(0, lift, 0).applyMatrix4(onSkin(mix(-4.75, troughFar - 0.2, amount * amount), side * mix(startAngle, endAngle, 1 - amount) * DEGREES, collarRadius)))
    frames.pipe(points, radius, 5, '#4b5356', 10)
  }

  // Sponsons: two fat tanks slung either side of the collar. On a wide screen they carry the deck
  // across the whole foot of the frame, near black, drawn only by the light on their bands; a tall
  // screen is too narrow to see them.
  for (const sponson of SPONSONS) {
    const tank: Drum = { near: sponson.from[2], far: sponson.to[2], nearRadius: sponson.radius, farRadius: sponson.radius }
    const frame = place(sponson.from[0], sponson.from[1], 0)
    matte.within(frame, () => {
      skin(matte, tank, 18, '#0d0f10')
      matte.prism(sponson.radius * 0.35, sponson.radius, 1.5, 18, place(0, 0, tank.far - 0.75, -Math.PI / 2), '#0d0f10')
      matte.prism(sponson.radius * 0.2, sponson.radius * 0.35, 0.5, 8, place(0, 0, tank.far - 1.75, -Math.PI / 2), '#141718')
      for (let band = 0; band < 5; band++) matte.hoop(sponson.radius + 0.02, 0.05, 18, 5, place(0, 0, tank.far + 0.1 + band * 0.7), '#141718')
      for (const [angle, z] of [[-20, 1.2], [25, 2.1], [0, 2.8]]) {
        matte.within(onSkin(tank.far + z, angle * DEGREES, sponson.radius), () => {
          matte.prism(0.17, 0.2, 0.14, 10, place(0, 0.07, 0), '#141718')
          matte.prism(0.11, 0.11, 0.04, 10, place(0, 0.16, 0), '#1d2123')
        })
      }
    })
    edges.within(frame, () => {
      for (let band = 0; band < 5; band++) lip(edges, sponson.radius + 0.075, tank.far + 0.1 + band * 0.7, 0.018, band === 0 ? 0.55 : 0.3)
    })
  }

  // Flange: a heavy bolted band with clamps, the step up from the collar to the barrel.
  const flangeLength = FLANGE.near - FLANGE.far
  for (let band = 0; band < 2; band++) {
    const z = FLANGE.near - 0.1 - band * (flangeLength - 0.2)
    frames.hoop(FLANGE.nearRadius + 0.02, 0.05, around, 5, place(0, 0, z), '#3b4245')
    lip(edges, FLANGE.nearRadius + 0.075, z, 0.007, band === 0 ? 0.4 : 0.8)
  }
  for (let bolt = -17; bolt <= 17; bolt++) {
    const angle = bolt * 6.5 * DEGREES
    frames.prism(0.03, 0.03, 0.05, 6, onSkin(FLANGE.near - 0.3, angle, FLANGE.nearRadius), '#596164')
    if (bolt % 3 === 0) frames.box(0.16, 0.07, flangeLength + 0.16, onSkin((FLANGE.near + FLANGE.far) / 2, angle, FLANGE.nearRadius + 0.03), '#30373a')
  }

  // Main barrel: the glossy plated cone that carries most of the planet's reflection.
  plating(plates, BARREL, options.isDetailed ? 8 : 6, options.isDetailed ? 20 : 14, random, { lift: 0.014, gap: 0.011, level: 0.5, skipSpine: 0.1, slant: 0.12, rivets: options.isDetailed ? frames : undefined, gloss, lips: edges })
  lip(edges, BARREL.farRadius + 0.02, BARREL.far + 0.02, 0.012, 0.9)
  // The ladder-like spine down the crown.
  const spineLength = BARREL.near - BARREL.far
  for (const side of [-1, 1]) {
    const near = new Vector3(side * 0.13, BARREL.nearRadius + 0.07, BARREL.near - 0.1)
    const far = new Vector3(side * 0.13, BARREL.farRadius + 0.07, BARREL.far + 0.1)
    frames.beam(near, far, 0.022, FRAME_MID)
    edges.beam(near.clone().setY(near.y + 0.024), far.clone().setY(far.y + 0.024), 0.005, lit(side > 0 ? 0.6 : 0.2))
  }
  for (let rung = 0; rung < 30; rung++) {
    const z = BARREL.near - 0.2 - (rung / 29) * (spineLength - 0.4)
    const radius = drumRadius(BARREL, z)
    frames.box(0.3, 0.02, 0.07, place(0, radius + 0.06, z, Math.atan2(BARREL.nearRadius - BARREL.farRadius, spineLength)), rung % 5 === 0 ? FRAME_PALE : FRAME_MID)
  }
  plates.box(0.2, 0.02, spineLength - 0.3, place(0, (BARREL.nearRadius + BARREL.farRadius) / 2 + 0.012, (BARREL.near + BARREL.far) / 2, Math.atan2(BARREL.nearRadius - BARREL.farRadius, spineLength)), steel(0.08))
  for (const angle of [-62, -31, 31, 62]) handrail(frames, edges, BARREL, BARREL.near - 0.5, BARREL.far + 0.5, angle * DEGREES, 9)
  // A dark slatted vent on the left flank.
  frames.within(onSkin(-8.35, -37 * DEGREES, drumRadius(BARREL, -8.35) + 0.05), () => {
    frames.box(1.22, 0.05, 0.86, place(0, 0, 0), '#050606')
    for (let slat = 0; slat < 10; slat++) frames.box(0.075, 0.05, 0.7, place(-0.5 + slat * 0.111, 0.045, 0, 0, 0, 0.6), '#1b1f21')
    for (const side of [-1, 1]) {
      frames.box(1.3, 0.07, 0.06, place(0, 0.035, side * 0.43), FRAME_PALE)
      frames.box(0.06, 0.07, 0.9, place(side * 0.63, 0.035, 0), FRAME_MID)
    }
  })
  // Closed hatches: thick framed plates with a wheel.
  for (const [z, angle] of [[-11.1, -24], [-7.7, 56]] as const) {
    plates.within(onSkin(z, angle * DEGREES, drumRadius(BARREL, z) + 0.05), () => plates.box(0.5, 0.05, 0.62, place(0, 0.03, 0), steel(0.4)))
    frames.within(onSkin(z, angle * DEGREES, drumRadius(BARREL, z) + 0.05), () => {
      frames.box(0.6, 0.035, 0.72, place(0, 0, 0), FRAME_DARK)
      frames.prism(0.1, 0.1, 0.04, 8, place(0, 0.08, 0), FRAME_PALE)
      for (const corner of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) frames.prism(0.022, 0.022, 0.03, 5, place(corner[0] * 0.26, 0.03, corner[1] * 0.32), FRAME_PALE)
    })
  }
  // Fine diagonal lines crossing the plates on each flank.
  for (const side of [-1, 1]) {
    for (let strake = 0; strake < 9; strake++) {
      const near = BARREL.near - 0.3 - strake * 0.52
      const points = [0, 0.33, 0.66, 1].map((amount) => {
        const z = near - amount * 0.9
        return new Vector3(0, 0.03, 0).applyMatrix4(onSkin(z, side * (40 + amount * 30) * DEGREES, drumRadius(BARREL, z)))
      })
      for (let piece = 1; piece < points.length; piece++) frames.beam(points[piece - 1], points[piece], 0.011, strake % 3 === 0 ? FRAME_PALE : FRAME_DARK)
    }
  }
  for (let unit = 0; unit < (options.isDetailed ? 5 : 3); unit++) {
    const z = mix(BARREL.near - 0.5, BARREL.far + 0.5, random())
    const angle = (random() * 2 - 1) * 78 * DEGREES
    if (Math.abs(angle) < 0.14) continue
    crate(frames, onSkin(z, angle, drumRadius(BARREL, z) + 0.04), 0.12 + random() * 0.16, 0.05 + random() * 0.07, 0.14 + random() * 0.2, steel(0.09 + random() * 0.08), random)
  }

  // Rail collar: a ring rail on posts, clustered boxes, and the cleat the tether clips to.
  const collarMiddle = (RAIL_COLLAR.near + RAIL_COLLAR.far) / 2
  plating(plates, RAIL_COLLAR, 1, 18, random, { lift: 0.015, gap: 0.012, level: 0.4, gloss })
  for (const z of [RAIL_COLLAR.near - 0.12, RAIL_COLLAR.far + 0.12]) {
    frames.hoop(RAIL_COLLAR.nearRadius + 0.17, 0.02, around, 5, place(0, 0, z), FRAME_MID)
    lip(edges, RAIL_COLLAR.nearRadius + 0.195, z, 0.01, 1)
    for (let post = -9; post <= 9; post++) {
      const frame = onSkin(z, post * 12 * DEGREES, RAIL_COLLAR.nearRadius)
      frames.beam(new Vector3(0, 0, 0).applyMatrix4(frame), new Vector3(0, 0.17, 0).applyMatrix4(frame), 0.016, FRAME_MID)
    }
  }
  for (const angle of [-66, -47, -21, 33, 52, 71]) {
    const frame = onSkin(collarMiddle, angle * DEGREES, RAIL_COLLAR.nearRadius + 0.025)
    crate(frames, frame, 0.2 + random() * 0.14, 0.1 + random() * 0.1, 0.3 + random() * 0.2, steel(0.1 + random() * 0.08), random)
    if (random() < 0.7) statusLight(frame.clone().multiply(place(0.05, 0.24, 0.05)), random() < 0.5 ? '#63ff8a' : '#ffb054', 0.03)
  }
  const cleat = new Vector3(-0.22, RAIL_COLLAR.nearRadius + 0.2, collarMiddle)
  frames.within(onSkin(collarMiddle, Math.asin(cleat.x / RAIL_COLLAR.nearRadius), RAIL_COLLAR.nearRadius + 0.02), () => {
    frames.box(0.24, 0.05, 0.3, place(0, 0.025, 0), FRAME_MID)
    frames.prism(0.045, 0.06, 0.14, 6, place(0, 0.1, 0), FRAME_PALE)
    frames.hoop(0.06, 0.015, 8, 4, place(0, 0.2, 0, 0, Math.PI / 2), FRAME_PALE)
  })

  // Far drum: fine ribs, like a wound coil.
  const ribs = options.isDetailed ? 15 : 10
  const drumLength = FAR_DRUM.near - FAR_DRUM.far
  for (let rib = 0; rib < ribs; rib++) {
    const near = FAR_DRUM.near - (rib / ribs) * drumLength - 0.02
    const far = FAR_DRUM.near - ((rib + 1) / ribs) * drumLength + 0.02
    if (rib % 2 === 0) lip(edges, drumRadius(FAR_DRUM, far) + 0.026, far + 0.012, 0.01, 0.75)
    const breaks = [-DETAIL_ARC, -DETAIL_ARC * (0.3 + random() * 0.3), DETAIL_ARC * (random() * 0.3 - 0.1), DETAIL_ARC * (0.45 + random() * 0.25), DETAIL_ARC]
    for (let piece = 0; piece < 4; piece++) plate(random() > 0.75 ? gloss : plates, FAR_DRUM, near, far, breaks[piece] + 0.008, breaks[piece + 1] - 0.008, 0.02, steel((0.45 + random() * 0.15) * sheen((breaks[piece] + breaks[piece + 1]) / 2), random() * 0.4 - 0.1))
  }
  for (const angle of [-45, 45]) handrail(frames, edges, FAR_DRUM, FAR_DRUM.near - 0.3, FAR_DRUM.far + 0.4, angle * DEGREES, 7, 0.1)
  for (let unit = 0; unit < 6; unit++) {
    const z = mix(FAR_DRUM.near - 0.4, FAR_DRUM.far + 0.5, random())
    const angle = (random() < 0.5 ? -1 : 1) * (20 + random() * 50) * DEGREES
    crate(frames, onSkin(z, angle, drumRadius(FAR_DRUM, z) + 0.03), 0.14 + random() * 0.14, 0.07 + random() * 0.08, 0.18 + random() * 0.16, steel(0.1 + random() * 0.07), random)
  }

  // The ring: two hoops laced together, standing on spokes at the far end.
  const hoopSides = 24
  const ringFront = RING.z + RING.depth / 2
  const ringBack = RING.z - RING.depth / 2
  for (const z of [ringFront, ringBack]) {
    frames.hoop(RING.radius, 0.045, hoopSides, 5, place(0, 0, z), FRAME_MID)
    lip(edges, RING.radius + 0.05, z, 0.02, 0.7)
    frames.hoop(RING.radius - 0.24, 0.03, hoopSides, 4, place(0, 0, z), FRAME_MID)
  }
  for (let bay = 0; bay < hoopSides; bay++) {
    const angle = (bay / hoopSides) * Math.PI * 2
    const next = ((bay + 1) / hoopSides) * Math.PI * 2
    const rim = (turn: number, z: number, radius = RING.radius) => new Vector3(Math.sin(turn) * radius, Math.cos(turn) * radius, z)
    frames.beam(rim(angle, ringFront), rim(angle, ringBack), 0.022, FRAME_MID)
    frames.beam(rim(angle, ringFront), rim(next, ringBack), 0.016, FRAME_MID)
    frames.beam(rim(angle, ringFront), rim(angle, ringFront, RING.radius - 0.24), 0.018, FRAME_MID)
    frames.beam(rim(angle, ringFront, RING.radius - 0.24), rim(next, ringFront), 0.014, FRAME_MID)
    // Dark infill panels on some bays make the ring read as a solid arch from a distance.
    if (bay % 3 !== 1) {
      const middle = (angle + next) / 2
      frames.box(0.36, 0.2, 0.05, onSkin(RING.z, middle, RING.radius - 0.13).multiply(place(0, 0, 0, 0, 0, 0)), '#0d0f10')
    }
    if (bay % 3 === 0) {
      const foot = rim(angle, FAR_DRUM.far + 0.25, FAR_DRUM.farRadius - 0.02)
      frames.beam(foot, rim(angle, RING.z, RING.radius - 0.24), 0.03, FRAME_PALE, 4, 0.02)
      frames.beam(rim(angle, FAR_DRUM.far - 0.2, NECK.nearRadius), rim(angle, ringBack, RING.radius - 0.24), 0.02, FRAME_MID)
    }
  }
  const beaconPlace = new Vector3(0, RING.radius + 0.1, RING.z)
  frames.prism(0.03, 0.05, 0.1, 5, place(beaconPlace.x, beaconPlace.y - 0.03, beaconPlace.z), FRAME_PALE)
  lamp(beaconPlace.clone().setY(beaconPlace.y + 0.05), '#ffd9a0', 0.5, 3.4, 0)

  // The neck beyond the ring: a thin spine in a three-sided truss, ending in a cluster of tanks.
  for (let longeron = 0; longeron < 3; longeron++) {
    const angle = (longeron / 3) * Math.PI * 2
    const next = ((longeron + 1) / 3) * Math.PI * 2
    const corner = (turn: number, z: number) => new Vector3(Math.sin(turn) * 1.0, Math.cos(turn) * 1.0, z)
    frames.beam(corner(angle, NECK.near - 0.5), corner(angle, NECK.far + 1), 0.028, FRAME_MID)
    for (let bay = 0; bay < 6; bay++) {
      const z = NECK.near - 0.5 - bay * 1.0
      frames.beam(corner(angle, z), corner(next, z), 0.018, FRAME_MID)
      frames.beam(corner(angle, z), corner(next, z - 1), 0.016, FRAME_MID)
    }
  }
  frames.prism(0.9, 0.62, 0.8, 10, place(0, 0, NECK.far - 0.2, Math.PI / 2), '#111314')

  // The mast: three scissor stages around a thin pole. The head on top is a separate, turning piece.
  const mastFoot = MAST.base
  frames.box(0.7, 0.07, 0.5, place(0, mastFoot + 0.02, MAST.z), FRAME_MID)
  frames.box(0.2, 0.14, 0.3, place(0, mastFoot + 0.1, MAST.z), FRAME_PALE)
  const stages = 3
  const stageHeight = (MAST.height - 0.4) / stages
  const facing = new Vector3(0, 0, 1)
  for (let stage = 0; stage < stages; stage++) {
    const bottom = mastFoot + 0.1 + stage * stageHeight
    const top = bottom + stageHeight
    const halfWidth = 0.3
    for (const layer of [-0.07, 0.07]) {
      for (const side of [-1, 1]) {
        frames.slat(new Vector3(-side * halfWidth, bottom, MAST.z + layer * side), new Vector3(side * halfWidth, top, MAST.z + layer * side), 0.05, 0.018, facing, layer > 0 ? FRAME_PALE : FRAME_MID)
      }
    }
    for (const side of [-1, 1]) frames.beam(new Vector3(side * halfWidth, top, MAST.z - 0.1), new Vector3(side * halfWidth, top, MAST.z + 0.1), 0.022, FRAME_PALE, 5)
    frames.beam(new Vector3(0, (bottom + top) / 2, MAST.z - 0.1), new Vector3(0, (bottom + top) / 2, MAST.z + 0.1), 0.026, FRAME_PALE, 5)
  }
  frames.beam(new Vector3(0, mastFoot, MAST.z), new Vector3(0, mastFoot + MAST.height - 0.24, MAST.z), 0.022, FRAME_MID, 5)
  frames.box(0.66, 0.04, 0.12, place(0, mastFoot + MAST.height - 0.29, MAST.z), FRAME_PALE)

  // The mast's head: a dark box with a wing either side, a visor over the lens, a whip aerial.
  const head = new Forge()
  head.box(0.62, 0.4, 0.42, place(0, 0, 0), '#101213')
  head.box(0.66, 0.05, 0.46, place(0, 0.2, 0), '#202426')
  head.box(0.66, 0.05, 0.46, place(0, -0.2, 0), '#1b1f20')
  head.box(0.5, 0.3, 0.04, place(0, 0, 0.215), '#181b1c')
  head.prism(0.15, 0.17, 0.12, 8, place(0, 0, -0.27, Math.PI / 2), '#23282a')
  head.prism(0.07, 0.09, 0.14, 6, place(0, -0.27, 0), FRAME_MID)
  for (const side of [-1, 1]) {
    head.box(0.1, 0.06, 0.06, place(side * 0.35, 0, 0), FRAME_PALE)
    head.box(0.4, 0.34, 0.05, place(side * 0.6, 0, 0), '#0e1011')
    head.box(0.43, 0.025, 0.08, place(side * 0.6, 0.175, 0), FRAME_PALE)
    head.box(0.43, 0.025, 0.08, place(side * 0.6, -0.175, 0), FRAME_MID)
    head.box(0.02, 0.34, 0.07, place(side * 0.6, 0, 0), FRAME_MID)
  }
  head.beam(new Vector3(0.2, 0.22, 0.1), new Vector3(0.24, 0.62, 0.1), 0.008, FRAME_PALE, 4, 0.004)

  // Side modules: ribbed tubes, parallel pipes and a fat pod with a few dim windows.
  for (const arm of [RIGHT_ARM, LEFT_ARM]) {
    const { frame, span } = alongLine(arm.from, arm.to)
    const isRight = arm === RIGHT_ARM
    const build = (forge: Forge, work: () => void) => forge.within(frame, work)
    build(frames, () => {
      frames.prism(arm.radius, arm.radius, span, 12, place(0, span / 2, 0), steel(0.13), true)
      // A root boot where the arm meets the hull, then collars along its length.
      frames.prism(arm.radius + 0.16, arm.radius + 0.3, 0.7, 12, place(0, 0.55, 0), steel(0.1))
      const podStart = span * arm.podFrom
      const podEnd = span * arm.podTo
      for (let collar = 0; collar * 0.62 + 1.1 < podStart; collar++) {
        const distance = 1.1 + collar * 0.62
        const isRibbed = collar % 4 >= 2
        frames.prism(arm.radius + (isRibbed ? 0.045 : 0.09), arm.radius + (isRibbed ? 0.045 : 0.09), isRibbed ? 0.07 : 0.16, 12, place(0, distance, 0), isRibbed ? steel(0.2) : steel(0.3))
        if (isRibbed) for (const offset of [0.16, 0.31, 0.46]) frames.prism(arm.radius + 0.045, arm.radius + 0.045, 0.07, 12, place(0, distance + offset, 0), steel(0.2))
      }
      // Pipes and boxes on the side of the arm that faces up and towards the viewer. Built along the
      // arm's own Y axis, "up" is -X on the right arm and +X on the left.
      const upSign = isRight ? -1 : 1
      for (const [spread, radius] of [[-0.3, 0.05], [0, 0.07], [0.27, 0.04]]) {
        const angle = 0.8 + spread
        const reach = arm.radius + 0.1
        frames.beam(new Vector3(upSign * Math.cos(angle) * reach, 0.4, Math.sin(angle) * reach), new Vector3(upSign * Math.cos(angle) * reach, podStart - 0.1, Math.sin(angle) * reach), radius, FRAME_PALE, 5)
      }
      for (let crateIndex = 0; crateIndex < 3; crateIndex++) {
        const distance = 1.3 + crateIndex * (podStart - 2) / 2.4
        frames.box(0.2, 0.5, 0.34, place(upSign * (arm.radius + 0.06), distance, -0.12), steel(0.1 + crateIndex * 0.03))
      }
      // The pod.
      const podLength = podEnd - podStart
      frames.prism(arm.podRadius, arm.podRadius, podLength, 14, place(0, podStart + podLength / 2, 0), steel(0.11), true)
      frames.prism(arm.podRadius, arm.radius + 0.1, 0.45, 14, place(0, podStart - 0.225, 0), steel(0.16))
      frames.prism(arm.radius * 0.8, arm.podRadius, 0.5, 14, place(0, podEnd + 0.25, 0), steel(0.16))
      for (let band = 0; band <= 3; band++) frames.prism(arm.podRadius + 0.05, arm.podRadius + 0.05, 0.08, 14, place(0, podStart + (band / 3) * podLength, 0), steel(0.26))
    })
    build(plates, () => {
      const podStart = span * arm.podFrom
      const podLength = span * (arm.podTo - arm.podFrom)
      // Glossy shells on the pod, facing up and towards the viewer.
      for (let shell = 0; shell < 3; shell++) {
        for (let piece = 0; piece < 5; piece++) {
          const angle = (piece - 2) * 0.42 + Math.PI / 2 + (isRight ? 0.5 : -0.5)
          const middle = podStart + ((shell + 0.5) / 3) * podLength
          const at = new Matrix4().makeBasis(new Vector3(-Math.sin(angle), 0, Math.cos(angle)), new Vector3(0, 1, 0), new Vector3(Math.cos(angle), 0, Math.sin(angle)).negate())
            .setPosition(Math.cos(angle) * (arm.podRadius + 0.03), middle, Math.sin(angle) * (arm.podRadius + 0.03))
          plates.box(arm.podRadius * 0.4, podLength / 3 - 0.14, 0.03, at, steel(0.4 + random() * 0.25))
        }
      }
    })
    // Windows: small warm panes on the side of the pod that faces the viewer.
    build(glows, () => {
      const podStart = span * arm.podFrom
      const podLength = span * (arm.podTo - arm.podFrom)
      for (let pane = 0; pane < 4; pane++) {
        if (pane === 1 && !isRight) continue
        const middle = podStart + 0.35 + pane * ((podLength - 0.7) / 3)
        const angle = Math.PI / 2 + (isRight ? 0.92 : -0.92)
        const reach = arm.podRadius + 0.06
        const at = new Matrix4().makeBasis(new Vector3(-Math.sin(angle), 0, Math.cos(angle)), new Vector3(0, 1, 0), new Vector3(Math.cos(angle), 0, Math.sin(angle)).negate())
          .setPosition(Math.cos(angle) * reach, middle, Math.sin(angle) * reach)
        glows.box(0.16, 0.1, 0.02, at, pane % 2 === 0 ? '#d9a45c' : '#b8c9a0')
      }
    })
    const tip = new Vector3(0, span * arm.podTo + 0.55, 0).applyMatrix4(frame)
    lamp(tip, isRight ? '#ff5a3c' : '#7dff9a', 0.3, isRight ? 2.6 : 0, isRight ? 1.2 : 0)
  }

  // Materials. The ship's own colour is a near-neutral dark grey; all the green on it is light.
  // Satin plates carry a soft gradient of the planet's reflection, a few polished ones flash it back,
  // frames show as dim grey with a lit edge, the tanks are almost black, and "edges" are the thin
  // bright lips, lit by where they sit on the hull so they stay crisp at any distance.
  const plateMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 1, roughness: 0.4, envMap: options.reflections, envMapIntensity: 1 })
  const glossMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 1, roughness: 0.14, envMap: options.reflections, envMapIntensity: 1.5 })
  const frameMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 0.5, roughness: 0.6, envMap: options.reflections, envMapIntensity: 0.14 })
  const matteMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 0, roughness: 0.9, envMap: options.reflections, envMapIntensity: 0.08 })
  const edgeMaterial = new MeshBasicMaterial({ vertexColors: true })
  // The hull is seen almost end on, so a rim by viewing angle would light every plate alike: keep it faint there.
  addRimLight(plateMaterial, options.rim, 0.012, 4, 0.012)
  addRimLight(glossMaterial, options.rim, 0.012, 4, 0.012)
  addRimLight(frameMaterial, options.rim, 0.07, 3, 0.2)
  addRimLight(matteMaterial, options.rim, 0.3, 3.5, 0.3)
  const glowMaterial = new MeshBasicMaterial({ vertexColors: true })
  const group = new Group()
  group.position.set(SHIP_ORIGIN.x, SHIP_ORIGIN.y, SHIP_ORIGIN.z)
  group.rotation.x = SHIP_PITCH
  // The mast's head faces the viewer, away from the planet, so it has a material of its own that takes heat on every side.
  const headMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 0.5, roughness: 0.6, envMap: options.reflections, envMapIntensity: 0.14 })
  addRimLight(headMaterial, options.rim, 0.07, 3, 0.2, 0.55)
  const mastHead = new Mesh(head.build(), headMaterial)
  mastHead.position.set(0, MAST.base + MAST.height, MAST.z)
  const triangles = plates.triangleCount + gloss.triangleCount + frames.triangleCount + matte.triangleCount + edges.triangleCount + glows.triangleCount + head.triangleCount
  group.add(new Mesh(plates.build(), plateMaterial), new Mesh(gloss.build(), glossMaterial), new Mesh(frames.build(), frameMaterial), new Mesh(matte.build(), matteMaterial), new Mesh(edges.build(), edgeMaterial), new Mesh(glows.build(), glowMaterial), mastHead)
  group.updateMatrixWorld(true)

  return {
    group, lamps, triangles, frameMaterial,
    /** Tint of the thin lit edges: set it to the planet's colour. */
    edgeColor: edgeMaterial.color,
    /** Tint of the small status lights. */
    lightColor: glowMaterial.color,
    /** Where the tether clips on, in scene coordinates. */
    cleat: cleat.clone().setY(cleat.y + 0.06).applyMatrix4(group.matrixWorld),
    /** The mast's head pans slowly from side to side, like something still keeping watch. */
    update(time: number, isStill: boolean) {
      mastHead.rotation.y = isStill ? 0.18 : Math.sin(time * 0.17) * 0.5 + Math.sin(time * 0.41) * 0.06
    },
    setReflections(texture: Texture) {
      for (const material of [plateMaterial, glossMaterial, frameMaterial, matteMaterial, headMaterial]) material.envMap = texture
    },
  }
}
