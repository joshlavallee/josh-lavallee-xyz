import { BoxGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry } from 'three'
import { smoothstep } from '../../core/math'
import { archShape, leafMound, limb, trunkShape } from './forms'
import type { House } from './layout'
import { GRAIN } from './paint'
import type { ShapeBuilder } from './shapes'

export type Triple = readonly [number, number, number]
export const BARK = '#a27a55'
export const MOSS = '#6f9a3a'
const WOOD = '#6b4423'
const ROOF = ['#4c7a2b', '#5f9034', '#7bab42']

/** Places on a finished house, in its own space, where living things are added afterwards. */
export interface Fittings {
  /** Where the smoke leaves the chimney. */
  chimney: Triple
  /** Flames and lit windows: place and strength of the glow around each. */
  lights: { at: Triple; size: number }[]
  /** Tufts of leaves along the roof. */
  tufts: { at: Triple; size: number }[]
  /** Ivy hanging from the eaves. */
  vines: { at: Triple; size: number }[]
}

/** A lantern hanging from the origin. The lit part goes in `glow`. */
export function drawHangingLantern(shapes: ShapeBuilder, glow: ShapeBuilder, size = 1) {
  shapes.add(new CylinderGeometry(0.012 * size, 0.012 * size, 0.16 * size, 4), '#2a1c12', { at: [0, -0.08 * size, 0] })
  shapes.add(new ConeGeometry(0.2 * size, 0.16 * size, 8), '#3b2a1c', { at: [0, -0.22 * size, 0] })
  glow.add(new CylinderGeometry(0.13 * size, 0.1 * size, 0.27 * size, 8), '#ffc766', { at: [0, -0.43 * size, 0], mottle: 0.02 })
  for (let bar = 0; bar < 4; bar++) shapes.add(new BoxGeometry(0.02 * size, 0.28 * size, 0.02 * size), '#3b2a1c', { at: [Math.cos(bar * 1.571 + 0.4) * 0.125 * size, -0.43 * size, Math.sin(bar * 1.571 + 0.4) * 0.125 * size] })
  shapes.add(new CylinderGeometry(0.11 * size, 0.14 * size, 0.06 * size, 8), '#3b2a1c', { at: [0, -0.59 * size, 0] })
}

/** A stump house with a roof of leaves. Windows and lanterns go in `glow`, which lights up after dark. */
export function drawHouse(shapes: ShapeBuilder, glow: ShapeBuilder, house: House, index: number): Fittings {
  const { radius, height, accent } = house
  const fittings: Fittings = { chimney: [radius * 0.66, height + 2.72, -radius * 0.35], lights: [], tufts: [], vines: [] }
  // Walls: darker at the foot and under the eaves, as if the roof shaded them.
  shapes.add(trunkShape(radius, height + 0.3, 0.4, 30, 9), BARK, { grain: GRAIN.bark, mottle: 0.03, shade: (up) => (0.6 + Math.min(up * 3.5, 1) * 0.48) * (1 - smoothstep(0.72, 1, up) * 0.42) })
  for (const [angle, reach, size] of [[0.9, 1.1, 0.55], [2.4, 1.12, 0.7], [3.9, 1.1, 0.5], [5.2, 1.13, 0.62]]) {
    shapes.add(new IcosahedronGeometry(size, 1), '#5d8733', { at: [Math.cos(angle) * radius * reach, 0.02, Math.sin(angle) * radius * reach], scale: [1.3, 0.3, 1], mottle: 0.05, shade: (up) => 0.7 + up * 0.4 })
  }

  // Roof: three overlapping skirts of leaves, each with a shaded underside.
  const tint = new Color()
  const skirts = [[1.64, 1.95, 0.3, 30, 1], [1.27, 1.75, 1.2, 26, 4], [0.84, 1.7, 2.05, 20, 9]]
  skirts.forEach(([reach, tall, lift, sides, seed], skirt) => {
    const colour = `#${tint.set(ROOF[skirt]).offsetHSL(((index % 3) - 1) * 0.022, 0, ((index % 2) - 0.5) * 0.03).getHexString()}`
    shapes.add(leafMound(radius * reach, tall, sides, seed + index), colour, { at: [0, height + lift, 0], grain: GRAIN.scales, mottle: 0.04, shade: (up) => 0.62 + up * 0.5 })
    if (skirt === 0) shapes.add(new ConeGeometry(radius * reach * 0.9, 0.5, sides, 1, true), '#44552a', { at: [0, height + lift - tall * 0.5 - 0.5, 0], turn: [Math.PI, 0, 0], mottle: 0.02 })
  })
  for (let tuft = 0; tuft < 8; tuft++) {
    const angle = (tuft / 8) * Math.PI * 2 + index
    fittings.tufts.push({ at: [Math.cos(angle) * radius * 1.5, height - 0.55 + Math.sin(tuft * 2.3) * 0.15, Math.sin(angle) * radius * 1.5], size: 0.46 + (tuft % 3) * 0.09 })
    if (tuft % 2) fittings.tufts.push({ at: [Math.cos(angle + 0.5) * radius * 1.1, height + 0.55, Math.sin(angle + 0.5) * radius * 1.1], size: 0.4 })
    // Ivy everywhere but over the door, which faces +z.
    if (Math.abs(Math.atan2(Math.cos(angle), Math.sin(angle))) > 0.75) fittings.vines.push({ at: [Math.cos(angle + 0.3) * radius * 1.36, height - 0.45, Math.sin(angle + 0.3) * radius * 1.36], size: 0.75 + (tuft % 4) * 0.16 })
  }
  fittings.tufts.push({ at: [0, height + 2.95, 0], size: 0.42 })

  // A crooked stone chimney.
  shapes.add(new CylinderGeometry(0.21, 0.27, 1.7, 9, 3), '#9a958a', { at: [radius * 0.56, height + 1.8, -radius * 0.35], turn: [0, 0, -0.12], mottle: 0.12 })
  shapes.add(new CylinderGeometry(0.31, 0.28, 0.2, 9), '#77736a', { at: [radius * 0.66, height + 2.62, -radius * 0.35], turn: [0, 0, -0.12], mottle: 0.08 })

  // Door: a round-topped frame set into the bark, a painted door, and a stone step.
  const front = radius
  shapes.add(archShape(0.84, 1.32, 0.62, 0.61), '#5a3a1f', { at: [0, 0, front - 0.26], grain: GRAIN.wood, mottle: 0.04 })
  shapes.add(archShape(0.61, 1.32, 0.1), accent, { at: [0, 0, front + 0.14], grain: GRAIN.wood, mottle: 0.02, shade: (up) => 0.82 + up * 0.22 })
  const trim = `#${tint.set(accent).multiplyScalar(0.62).getHexString()}`
  for (const plank of [-0.2, 0.2]) shapes.add(new BoxGeometry(0.022, 1.52, 0.012), trim, { at: [plank, 0.8, front + 0.243], mottle: 0 })
  for (const band of [0.42, 1.24]) shapes.add(new BoxGeometry(0.86, 0.075, 0.02), '#2e2a28', { at: [-0.14, band, front + 0.25], mottle: 0.03 })
  shapes.add(new TorusGeometry(0.17, 0.035, 6, 16), '#2e2a28', { at: [0, 1.52, front + 0.25] })
  glow.add(new CylinderGeometry(0.16, 0.16, 0.03, 16), '#ffdc8c', { at: [0, 1.52, front + 0.245], turn: [Math.PI / 2, 0, 0], mottle: 0.02 })
  shapes.add(new SphereGeometry(0.06, 10, 8), '#e7c25b', { at: [0.43, 0.9, front + 0.28], mottle: 0.02 })
  shapes.add(new CylinderGeometry(1.12, 1.26, 0.2, 18), '#a39d8b', { at: [0, 0.03, front + 0.5], mottle: 0.1 })
  shapes.add(new CylinderGeometry(0.78, 0.86, 0.14, 16), '#b3ad9a', { at: [0, 0.16, front + 0.36], mottle: 0.1 })

  // Striped awning in the house's own colour, and a board above it for the name.
  for (let stripe = 0; stripe < 7; stripe++) {
    shapes.add(new BoxGeometry(0.31, 0.05, 0.95), stripe % 2 ? '#f3ead2' : accent, { at: [(stripe - 3) * 0.31, 2.2, front + 0.5], turn: [0.32, 0, 0], mottle: 0.02 })
    shapes.add(new CylinderGeometry(0.155, 0.155, 0.05, 10, 1, false, 0, Math.PI), stripe % 2 ? '#f3ead2' : accent, { at: [(stripe - 3) * 0.31, 2.035, front + 0.96], turn: [Math.PI / 2 + 0.32, Math.PI / 2, 0], mottle: 0.02 })
  }
  shapes.add(new BoxGeometry(2, 1.03, 0.07), '#5b3413', { at: [0, 2.62, radius * 1.02 + 0.575], turn: [0.12, 0, 0], grain: GRAIN.wood })
  for (const side of [-0.75, 0.75]) shapes.add(new BoxGeometry(0.08, 0.08, 0.9), '#5b3413', { at: [side, 2.75, radius * 1.02 + 0.15] })

  // A lantern on a bracket beside the door.
  shapes.add(limb([[1.12, 2.02, front - 0.2], [1.16, 2.3, front + 0.2], [1.18, 2.22, front + 0.52]], 0.045, 0.03, 5, 4), '#3b2a1c')
  shapes.within(1.18, 2.22, front + 0.52, 0, () => glow.within(1.18, 2.22, front + 0.52, 0, () => drawHangingLantern(shapes, glow)))
  fittings.lights.push({ at: [1.18, 1.79, front + 0.52], size: 2.4 })

  // Round windows with shutters and a box of flowers.
  for (const angle of [-0.95, 0.95, 2.3, -2.3]) {
    const sill = height * 0.52
    shapes.within(0, 0, 0, angle, () => glow.within(0, 0, 0, angle, () => {
      shapes.add(new TorusGeometry(0.47, 0.1, 6, 16), '#5a3a1f', { at: [0, sill, front + 0.05], grain: GRAIN.wood })
      shapes.add(new CylinderGeometry(0.5, 0.5, 0.3, 20, 1, true), '#3a2412', { at: [0, sill, front - 0.1], turn: [Math.PI / 2, 0, 0] })
      glow.add(new CylinderGeometry(0.45, 0.45, 0.06, 20), '#ffd27a', { at: [0, sill, front + 0.0], turn: [Math.PI / 2, 0, 0], mottle: 0.02 })
      shapes.add(new BoxGeometry(0.9, 0.05, 0.05), '#5a3a1f', { at: [0, sill, front + 0.07] })
      shapes.add(new BoxGeometry(0.05, 0.9, 0.05), '#5a3a1f', { at: [0, sill, front + 0.07] })
      for (const side of [-1, 1]) shapes.add(new BoxGeometry(0.34, 0.92, 0.05), accent, { at: [side * 0.74, sill, front + 0.02], turn: [0, side * 0.5, 0], grain: GRAIN.wood, mottle: 0.03 })
      shapes.add(new BoxGeometry(1.0, 0.2, 0.28), WOOD, { at: [0, sill - 0.66, front + 0.17], grain: GRAIN.wood })
      for (let bloom = 0; bloom < 5; bloom++) {
        shapes.add(new IcosahedronGeometry(0.085, 0), bloom % 2 ? '#fbeef3' : accent, { at: [(bloom - 2) * 0.19, sill - 0.5 + (bloom % 3) * 0.035, front + 0.19 + (bloom % 2) * 0.06] })
        shapes.add(new IcosahedronGeometry(0.09, 0), '#4f8a34', { at: [(bloom - 2) * 0.19 + 0.06, sill - 0.56, front + 0.14 + (bloom % 2) * 0.1] })
      }
    }))
    fittings.lights.push({ at: [Math.sin(angle) * (front + 0.15), sill, Math.cos(angle) * (front + 0.15)], size: 2 })
  }

  // Bracket fungus climbing one side.
  for (let shelf = 0; shelf < 4; shelf++) {
    shapes.within(0, 0, 0, 1.62 + shelf * 0.13, () => shapes.add(new CylinderGeometry(0.3 - shelf * 0.03, 0.36 - shelf * 0.03, 0.08, 10, 1, false, -Math.PI / 2, Math.PI), shelf % 2 ? '#e9c98a' : '#d98a4a', { at: [0, 0.9 + shelf * 0.42, radius * (1.03 - shelf * 0.012)], mottle: 0.06, shade: (up) => 0.75 + up * 0.3 }))
  }
  return fittings
}

/** Something in front of each house to show whose it is. Drawn in the house's own space, door towards +z. */
export const PROPS: Partial<Record<House['place'], (shapes: ShapeBuilder, glow: ShapeBuilder) => void>> = {
  studio(shapes) {
    // A camera on a tripod, and prints drying on a line.
    shapes.within(2.5, 0, 3.7, 0.3, () => {
      for (const angle of [0, 2.1, 4.2]) shapes.add(new CylinderGeometry(0.03, 0.04, 1.5, 6), '#3a3a40', { at: [Math.sin(angle) * 0.28, 0.68, Math.cos(angle) * 0.28], turn: [-Math.cos(angle) * 0.36, 0, Math.sin(angle) * 0.36] })
      shapes.add(new BoxGeometry(0.72, 0.46, 0.34), '#26262c', { at: [0, 1.6, 0], mottle: 0.02 })
      shapes.add(new BoxGeometry(0.26, 0.14, 0.26), '#26262c', { at: [0, 1.89, 0], mottle: 0.02 })
      shapes.add(new CylinderGeometry(0.19, 0.21, 0.34, 16), '#141417', { at: [0, 1.58, 0.32], turn: [Math.PI / 2, 0, 0] })
      shapes.add(new CylinderGeometry(0.15, 0.15, 0.02, 16), '#7fb3d9', { at: [0, 1.58, 0.495], turn: [Math.PI / 2, 0, 0], mottle: 0.2 })
      shapes.add(new CylinderGeometry(0.05, 0.05, 0.05, 8), '#d2453a', { at: [0.24, 1.86, 0] })
    })
    shapes.within(-3.3, 0, 3, 0.5, () => {
      for (const side of [-1.35, 1.35]) shapes.add(new CylinderGeometry(0.05, 0.07, 2.1, 7), '#6b4423', { at: [side, 1, 0] })
      shapes.add(new CylinderGeometry(0.012, 0.012, 2.7, 4), '#e8dcc0', { at: [0, 1.93, 0], turn: [0, 0, Math.PI / 2] })
      const prints = [['#e58c5a', '#40607a'], ['#8ec6e0', '#4c7a3a'], ['#2b3263', '#e2d27a']]
      prints.forEach(([sky, landColor], index) => {
        const x = (index - 1) * 0.8
        shapes.add(new BoxGeometry(0.64, 0.5, 0.02), '#faf6ea', { at: [x, 1.62, 0], turn: [0, 0, (index - 1) * 0.04], mottle: 0 })
        shapes.add(new BoxGeometry(0.54, 0.24, 0.025), sky, { at: [x, 1.7, 0], mottle: 0 })
        shapes.add(new BoxGeometry(0.54, 0.16, 0.025), landColor, { at: [x, 1.5, 0], mottle: 0 })
      })
    })
  },
  school(shapes) {
    // A bell and a tower of textbooks.
    shapes.within(-2.6, 0, 3.8, 0, () => {
      for (const side of [-0.55, 0.55]) shapes.add(new CylinderGeometry(0.07, 0.09, 2.3, 7), '#6b4423', { at: [side, 1.1, 0] })
      shapes.add(new BoxGeometry(1.4, 0.12, 0.14), '#6b4423', { at: [0, 2.25, 0] })
      shapes.add(new CylinderGeometry(0.12, 0.34, 0.46, 12), '#d9a93c', { at: [0, 1.9, 0], mottle: 0.04 })
      shapes.add(new SphereGeometry(0.08, 8, 6), '#8a6420', { at: [0, 1.64, 0] })
    })
    shapes.within(2.5, 0, 3.6, 0.4, () => {
      const covers = ['#b8293d', '#2f5e9e', '#e0b23f', '#3f8f63', '#6d4a9e']
      covers.forEach((cover, index) => {
        shapes.add(new BoxGeometry(0.95 - index * 0.06, 0.17, 0.68), cover, { at: [0, 0.1 + index * 0.18, 0], turn: [0, index * 0.7, 0], mottle: 0.02 })
        shapes.add(new BoxGeometry(0.9 - index * 0.06, 0.11, 0.7), '#f4ecd6', { at: [0.02, 0.1 + index * 0.18, 0], turn: [0, index * 0.7, 0], mottle: 0.02 })
      })
    })
  },
  shop(shapes) {
    // A market stall full of parcels.
    shapes.within(3.1, 0, 3.3, 0.2, () => {
      shapes.add(new BoxGeometry(2, 0.12, 0.9), '#8a5a2e', { at: [0, 0.86, 0] })
      for (const x of [-0.9, 0.9]) for (const z of [-0.38, 0.38]) shapes.add(new CylinderGeometry(0.045, 0.055, 2.2, 6), '#6b4423', { at: [x, 1.05, z] })
      for (let stripe = 0; stripe < 8; stripe++) shapes.add(new BoxGeometry(0.28, 0.05, 1.3), stripe % 2 ? '#f3ead2' : '#3f6fd1', { at: [(stripe - 3.5) * 0.28, 2.18, 0.08], turn: [0.24, 0, 0], mottle: 0.02 })
      for (const [x, size, z] of [[-0.62, 0.36, 0], [-0.1, 0.46, -0.08], [0.55, 0.32, 0.1]]) {
        shapes.add(new BoxGeometry(size, size, size), '#c99a5f', { at: [x, 0.92 + size / 2, z], turn: [0, x, 0] })
        shapes.add(new BoxGeometry(size * 0.16, size * 1.02, size * 1.02), '#e9d9a8', { at: [x, 0.92 + size / 2, z], turn: [0, x, 0] })
      }
      shapes.add(new BoxGeometry(0.62, 0.62, 0.62), '#b98a50', { at: [-1.6, 0.31, 0.3], turn: [0, 0.5, 0] })
      shapes.add(new BoxGeometry(0.46, 0.46, 0.46), '#c99a5f', { at: [-1.55, 0.85, 0.3], turn: [0, 0.1, 0] })
    })
  },
  lodge(shapes) {
    // Deliveries ready to go: a bicycle, a hot bag and a cold drink.
    shapes.within(3.2, 0, 3.6, -0.5, () => {
      for (const x of [-0.62, 0.62]) {
        shapes.add(new TorusGeometry(0.4, 0.04, 6, 22), '#26262c', { at: [x, 0.42, 0] })
        for (const angle of [0, 1.05, 2.1]) shapes.add(new BoxGeometry(0.78, 0.015, 0.015), '#c9ccd2', { at: [x, 0.42, 0], turn: [0, 0, angle] })
      }
      const bar = (fromX: number, fromY: number, toX: number, toY: number, color = '#f08019') => shapes.add(new CylinderGeometry(0.032, 0.032, Math.hypot(toX - fromX, toY - fromY), 7), color, { at: [(fromX + toX) / 2, (fromY + toY) / 2, 0], turn: [0, 0, Math.atan2(toY - fromY, toX - fromX) - Math.PI / 2] })
      bar(-0.62, 0.42, -0.2, 0.95); bar(-0.62, 0.42, 0, 0.4); bar(0, 0.4, -0.2, 0.95); bar(0, 0.4, 0.45, 0.95); bar(-0.2, 0.95, 0.45, 0.95); bar(0.62, 0.42, 0.42, 1.15)
      shapes.add(new BoxGeometry(0.3, 0.07, 0.16), '#26262c', { at: [-0.24, 1.03, 0] })
      shapes.add(new CylinderGeometry(0.025, 0.025, 0.55, 6), '#26262c', { at: [0.42, 1.15, 0], turn: [Math.PI / 2, 0, 0] })
      shapes.add(new BoxGeometry(0.5, 0.46, 0.46), '#f08019', { at: [-0.72, 1.12, 0], mottle: 0.02 })
      shapes.add(new BoxGeometry(0.52, 0.06, 0.48), '#fff4e2', { at: [-0.72, 1.24, 0], mottle: 0.02 })
    })
    shapes.within(-2.9, 0, 3.7, 0.3, () => {
      shapes.add(new CylinderGeometry(0.44, 0.5, 0.55, 14), BARK, { at: [0, 0.27, 0] })
      shapes.add(new CylinderGeometry(0.2, 0.15, 0.52, 14), '#f08019', { at: [0.12, 0.82, 0], mottle: 0.02 })
      shapes.add(new CylinderGeometry(0.22, 0.22, 0.07, 14), '#5d3a63', { at: [0.12, 1.1, 0], mottle: 0.02 })
    })
  },
  workshop(shapes, glow) {
    // One keepsake from each experiment.
    shapes.within(-2.6, 0, 3.4, 0, () => {
      shapes.add(trunkShape(0.42, 0.7, 0.4, 12, 3), BARK)
      shapes.add(new CylinderGeometry(0.39, 0.39, 0.02, 12), '#d8b27c', { at: [0, 0.7, 0] })
      glow.add(new IcosahedronGeometry(0.36, 2), '#8ade35', { at: [0, 1.35, 0], mottle: 0.12 })
      shapes.add(new TorusGeometry(0.58, 0.045, 5, 28), '#e08a3c', { at: [0, 1.35, 0], turn: [1.25, 0.25, 0] })
      shapes.add(new CylinderGeometry(0.02, 0.02, 0.6, 5), '#3a3a40', { at: [0, 0.95, 0] })
    })
    shapes.within(2.7, 0, 3.5, 0, () => {
      shapes.add(new SphereGeometry(0.62, 20, 14), '#cfe04a', { at: [0, 0.6, 0], mottle: 0.05 })
      shapes.add(new TorusGeometry(0.625, 0.028, 5, 28), '#fbfbee', { at: [0, 0.6, 0], turn: [0.5, 0.6, 0] })
    })
    shapes.within(3.9, 0, 2.2, 0.5, () => {
      for (let column = 0; column < 4; column++) for (let row = 0; row < 4; row++) glow.add(new BoxGeometry(0.15, 0.15, 0.15), (column + row) % 2 ? '#f4f0ff' : '#a78bf0', { at: [(column - 1.5) * 0.2, 0.5 + row * 0.2, Math.sin(column + row) * 0.1] })
    })
  },
  home(shapes) {
    // Winnie's own place, her bowl, and a bench for watching her.
    shapes.within(2.9, 0, 3.6, -0.4, () => {
      shapes.add(new BoxGeometry(1.25, 0.95, 1.3), '#a8703c', { at: [0, 0.5, 0] })
      for (const side of [-1, 1]) shapes.add(new BoxGeometry(1.02, 0.09, 1.6), '#e59aa8', { at: [side * 0.4, 1.22, 0], turn: [0, 0, -side * 0.7], mottle: 0.03 })
      shapes.add(new CylinderGeometry(0.01, 0.62, 0.42, 4, 1), '#a8703c', { at: [0, 1.16, 0], turn: [0, Math.PI / 4, 0], scale: [1.2, 1, 1.25] })
      shapes.add(new CylinderGeometry(0.33, 0.33, 0.04, 16, 1, false, 0, Math.PI), '#23140a', { at: [0, 0.62, 0.65], turn: [Math.PI / 2, -Math.PI / 2, 0] })
      shapes.add(new BoxGeometry(0.66, 0.58, 0.04), '#23140a', { at: [0, 0.34, 0.65] })
      shapes.add(new CylinderGeometry(0.17, 0.23, 0.15, 14), '#e59aa8', { at: [1.05, 0.08, 0.6] })
      shapes.add(new CylinderGeometry(0.145, 0.145, 0.03, 14), '#6e4526', { at: [1.05, 0.15, 0.6] })
    })
    shapes.within(-2.8, 0, 3.7, 0.4, () => {
      shapes.add(new CapsuleGeometry(0.2, 1.5, 3, 8), BARK, { at: [0, 0.45, 0], turn: [0, 0, Math.PI / 2] })
      shapes.add(new CapsuleGeometry(0.15, 1.5, 3, 8), BARK, { at: [0, 0.88, -0.24], turn: [0, 0, Math.PI / 2] })
      for (const side of [-0.6, 0.6]) shapes.add(new CylinderGeometry(0.17, 0.2, 0.42, 8), '#5f4128', { at: [side, 0.2, 0] })
    })
  },
}
