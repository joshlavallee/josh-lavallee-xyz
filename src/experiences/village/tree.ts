import { CapsuleGeometry, CylinderGeometry, SphereGeometry, TorusGeometry } from 'three'
import { createRandom, mix, smoothstep } from '../../core/math'
import { createNoise2D } from '../../core/noise'
import { limb, smooth } from './forms'
import { drawHangingLantern, type Triple } from './houses'
import { GRAIN } from './paint'
import { reshape, type ShapeBuilder } from './shapes'

const HEIGHT = 31
const BASE = 3.25
const TOP = 1.9
const LOBES = 6
const BARK = '#94714a'
const ROOT = '#7d5d3d'
const ridges = createNoise2D(51)

/** How far the bark stands from the middle of the trunk. The front, towards +z, lies between two roots. */
function girth(up: number, angle: number) {
  const foot = (1 - up) ** 11
  const buttress = 0.5 + 0.5 * Math.cos(angle * LOBES)
  const ridge = ridges(Math.cos(angle) * 4 + 3, Math.sin(angle) * 4 + up * 3) * 0.07 + ridges(Math.cos(angle) * 9, Math.sin(angle) * 9 + up * 2) * 0.03
  return mix(BASE, TOP, up ** 0.75) * (1 + ridge + foot * buttress ** 1.5 * 1.15) + Math.sin(up * 9) * 0.06
}

/** The trunk wanders a little as it climbs, but only above the face. */
const lean = (y: number): [number, number] => {
  const amount = smoothstep(9, 22, y)
  return [Math.sin(y * 0.13) * 0.8 * amount, Math.sin(y * 0.09 + 1) * 0.5 * amount]
}

/** Distance from the middle of the trunk to its front face, at a height and a step to the side. */
const faceAt = (y: number, x = 0) => {
  let depth = girth(y / HEIGHT, Math.PI / 2)
  // The bark is not round, so home in on where this step to the side really meets it.
  for (let pass = 0; pass < 3; pass++) {
    const reach = girth(y / HEIGHT, Math.atan2(depth, x))
    depth = Math.sqrt(Math.max(reach * reach - x * x, 0))
  }
  return depth
}

/** Where living things hang on the finished tree, in its own space. */
export interface TreeFittings {
  crowns: { at: Triple; size: number }[]
  /** Small sprigs of leaves without a dark heart. */
  tufts: { at: Triple; size: number }[]
  vines: { at: Triple; size: number }[]
  lights: { at: Triple; size: number }[]
  /** Roots thick enough to walk into. */
  roots: { x: number; z: number; radius: number }[]
}

/**
 * The Great Tree: older than the village, with a kind sleeping face. `groundAt` gives the height
 * of the land around it relative to its foot, so the roots can follow the slope down.
 */
export function drawGreatTree(shapes: ShapeBuilder, glow: ShapeBuilder, groundAt: (x: number, z: number) => number): TreeFittings {
  const random = createRandom(7)
  const fittings: TreeFittings = { crowns: [], tufts: [], vines: [], lights: [], roots: [] }
  shapes.add(smooth(reshape(new CylinderGeometry(1, 1, HEIGHT, 48, 26, true).translate(0, HEIGHT / 2, 0), (point) => {
    const reach = girth(point.y / HEIGHT, Math.atan2(point.z, point.x))
    point.x *= reach
    point.z *= reach
    const [leanX, leanZ] = lean(point.y)
    point.x += leanX
    point.z += leanZ
  })), BARK, { grain: GRAIN.bark, mottle: 0.03, shade: (up) => (0.58 + Math.min(up * 7, 1) * 0.47) * (1 - smoothstep(0.45, 0.95, up) * 0.4) })

  // Roots: one for each buttress, reaching out and diving into the ground.
  for (let root = 0; root < LOBES; root++) {
    const angle = (root / LOBES) * Math.PI * 2
    const isFront = Math.sin(angle) > 0.4 // the two that flank the path stay short
    const reach = isFront ? 5.7 : 7.2 + random() * 1.6
    const bend = (random() - 0.5) * 0.5
    const at = (distance: number, turn = 0): [number, number] => [Math.cos(angle + turn) * distance, Math.sin(angle + turn) * distance]
    const [startX, startZ] = at(3.1)
    const [kneeX, kneeZ] = at(mix(3.1, reach, 0.42), bend * 0.4)
    const [lowX, lowZ] = at(mix(3.1, reach, 0.8), bend)
    const [endX, endZ] = at(reach, bend * 1.3)
    shapes.add(limb([[startX, 3.4, startZ], [kneeX, groundAt(kneeX, kneeZ) + 1.15, kneeZ], [lowX, groundAt(lowX, lowZ) + 0.3, lowZ], [endX, groundAt(endX, endZ) - 0.7, endZ]], 1.15, 0.3, 9, 9), ROOT, { grain: GRAIN.bark, mottle: 0.04, shade: (up) => 0.62 + up * 0.5 })
        fittings.roots.push({ x: kneeX, z: kneeZ, radius: 0.7 })
    // A thinner root wandering off beside it.
    const [sideX, sideZ] = at(reach * 0.78, bend - 0.34)
    const [sideMidX, sideMidZ] = at(4.4, -0.2)
    shapes.add(limb([[startX * 0.95, 1.6, startZ * 0.95], [sideMidX, groundAt(sideMidX, sideMidZ) + 0.45, sideMidZ], [sideX, groundAt(sideX, sideZ) - 0.4, sideZ]], 0.5, 0.14, 7, 7), ROOT, { grain: GRAIN.bark, mottle: 0.04, shade: (up) => 0.66 + up * 0.45 })
  }

  // The face: mossy brows, sleeping eyes that glow after dark, a knot of a nose and a gentle smile.
  for (const side of [-1, 1]) {
    const eyeX = side * 1.25
    shapes.add(new SphereGeometry(0.46, 14, 10), '#3a2716', { at: [eyeX, 6.5, faceAt(6.5, eyeX) - 0.24], scale: [1.25, 0.8, 0.6], mottle: 0.02 })
    glow.add(new TorusGeometry(0.34, 0.07, 6, 14, Math.PI), '#ffe9a6', { at: [eyeX, 6.52, faceAt(6.5, eyeX) + 0.05], turn: [0.1, -side * 0.38, Math.PI], mottle: 0.02 })
    shapes.add(new CapsuleGeometry(0.27, 1.45, 4, 10), '#7c5c3c', { at: [side * 1.32, 7.35, faceAt(7.35, eyeX) + 0.06], turn: [0, -side * 0.35, Math.PI / 2 - side * 0.3], grain: GRAIN.bark, mottle: 0.04 })
    for (const along of [-0.5, 0, 0.5]) fittings.tufts.push({ at: [side * (1.32 + along), 7.62 - along * 0.3, faceAt(7.5, side * (1.32 + along)) + 0.2], size: 0.34 })
    shapes.add(new SphereGeometry(0.4, 12, 8), '#a8825a', { at: [side * 1.7, 5.35, faceAt(5.35, side * 1.7) - 0.02], scale: [1, 0.8, 0.5], mottle: 0.03 })
    fittings.lights.push({ at: [eyeX, 6.5, faceAt(6.5, eyeX) + 0.3], size: 1.5 })
  }
  shapes.add(new SphereGeometry(0.62, 14, 10), '#8a6644', { at: [0, 5.55, faceAt(5.55) + 0.1], scale: [0.85, 1.3, 0.8], grain: GRAIN.bark, mottle: 0.03, shade: (up) => 0.8 + up * 0.3 })
  shapes.add(new TorusGeometry(1.05, 0.15, 8, 20, Math.PI * 0.8), '#34210f', { at: [0, 4.75, faceAt(4.3) + 0.02], turn: [-0.08, 0, Math.PI * 1.1], mottle: 0.02 })
  fittings.vines.push({ at: [0, 4.05, faceAt(4) + 0.12], size: 0.85 }, { at: [-0.5, 4.2, faceAt(4.2, 0.5) + 0.1], size: 0.6 }, { at: [0.55, 4.2, faceAt(4.2, 0.55) + 0.1], size: 0.65 })

  // Shelf fungus spiralling up the bark; it glows at night.
  for (let shelf = 0; shelf < 13; shelf++) {
    const angle = 2.6 + shelf * 0.5
    const y = 1.8 + shelf * 0.8
    const size = 1.25 - shelf * 0.04
    shapes.within(0, y, 0, Math.PI / 2 - angle, () => glow.within(0, y, 0, Math.PI / 2 - angle, () => {
      glow.add(new CylinderGeometry(0.5 * size, 0.62 * size, 0.1, 12, 1, false, -Math.PI / 2, Math.PI), '#2cc4b2', { at: [0, 0, girth(y / HEIGHT, angle) - 0.1 + lean(y)[0] * Math.cos(angle) + lean(y)[1] * Math.sin(angle)], mottle: 0.05, shade: (up) => 0.7 + up * 0.4 })
    }))
  }

  // Boughs, each carrying crowns of leaves, ivy and the odd lantern.
  const boughs = [[0.5, 15.5, 13], [1.75, 19, 12], [2.7, 16.5, 14], [3.75, 21, 12], [4.7, 17.5, 14.5], [5.65, 20.5, 12], [1.1, 24, 10], [3.3, 25.5, 9.5], [5.1, 25, 10]]
  boughs.forEach(([angle, height, length], bough) => {
    const at = (distance: number, lift: number, turn = 0): Triple => [Math.cos(angle + turn) * distance, height + lift, Math.sin(angle + turn) * distance]
    const curl = bough % 2 ? 0.22 : -0.22
    const points = [at(1.2, -1.5), at(length * 0.35, 1.4, curl * 0.3), at(length * 0.7, 2.9, curl), at(length, 3.3, curl * 1.7)]
    shapes.add(limb(points, 1.05, 0.22, 8, 9), ROOT, { grain: GRAIN.bark, mottle: 0.04 })
    const twig = [at(length * 0.5, 2.1, curl * 0.6), at(length * 0.72, 4.6, curl - 0.5), at(length * 0.86, 6.6, curl - 0.75)]
    shapes.add(limb(twig, 0.4, 0.1, 6, 5), ROOT, { grain: GRAIN.bark, mottle: 0.04 })
    for (const [along, lift, size] of [[1, 3.8, 4.4], [0.72, 4.6, 4], [0.86, 7.6, 3.6], [0.45, 4.2, 3.4]]) {
      fittings.crowns.push({ at: at(length * along + (random() - 0.5) * 2, lift + random() * 1.5, curl * along + (random() - 0.5) * 0.3), size: size * (0.85 + random() * 0.3) })
    }
    for (const along of [0.45, 0.68, 0.9]) {
      if (random() < 0.25) continue
      fittings.vines.push({ at: at(length * along, mix(0.9, 2.9, along), curl * along), size: 1.3 + random() * 1.5 })
    }
    if (bough < 6) {
      // A lantern on a long cord.
      const [x, top, z] = at(length * 0.58, 1.9, curl * 0.6)
      const drop = top - (6.2 + (bough % 3) * 1.6)
      shapes.add(new CylinderGeometry(0.018, 0.018, drop, 4), '#2a1c12', { at: [x, top - drop / 2, z] })
      shapes.within(x, top - drop, z, bough, () => glow.within(x, top - drop, z, bough, () => drawHangingLantern(shapes, glow, 1.7)))
      fittings.lights.push({ at: [x, top - drop - 0.73, z], size: 3.4 })
    }
  })
  // The crown itself: a dome of leaves above the boughs.
  for (let crown = 0; crown < 26; crown++) {
    const angle = crown * 2.39996
    const reach = Math.sqrt((crown + 0.5) / 26) * 12.5
    fittings.crowns.push({ at: [Math.cos(angle) * reach, HEIGHT + 1.5 - (reach / 12.5) ** 2 * 5 + random() * 1.5, Math.sin(angle) * reach], size: 3.9 + random() * 1.3 })
  }
  return fittings
}
