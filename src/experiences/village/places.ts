import { BoxGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry } from 'three'
import { limb, trunkShape } from './forms'
import { BARK, drawHangingLantern, type Triple } from './houses'
import { LOOKOUT } from './layout'
import { GRAIN } from './paint'
import type { ShapeBuilder } from './shapes'
import type { Solid } from './walker'

/** What a place needs from the scenery around it to be built. */
export interface Kit {
  groundAt: (x: number, z: number) => number
  random: () => number
  solids: Solid[]
  /** Draws still shapes at a spot on the ground, in that spot's own space. Lit parts go in `glow`. */
  draw: (x: number, z: number, heading: number, paint: (shapes: ShapeBuilder, glow: ShapeBuilder) => void, lift?: number) => void
  /** A ball of leaves. `tile` picks leaves or flowers. */
  leaf: (x: number, y: number, z: number, size: number, options?: { squash?: number; tile?: number; hue?: number; richness?: number; light?: number; hasCore?: boolean }) => void
  rock: (x: number, y: number, z: number, size: number, options?: { squash?: number; tone?: string }) => void
  /** A light after dark: a pool on the ground and, with `flame`, a halo in the air. */
  lamp: (x: number, z: number, strength: number, flame?: number, size?: number, tint?: string) => void
  smoke: (x: number, y: number, z: number) => void
}

const WOOD = '#6b4423'
const PLANK = '#a57743'
const STONE = '#8f8c7e'

/** A post with a hanging lantern on a crooked arm, standing at the origin with the arm along +x. */
export function drawLantern(shapes: ShapeBuilder, glow: ShapeBuilder) {
  shapes.add(limb([[0, -0.15, 0], [0.04, 1.2, 0.02], [0, 2.28, 0]], 0.085, 0.055, 6, 4), '#5f4128', { grain: GRAIN.wood })
  shapes.add(limb([[0, 2.1, 0], [0.24, 2.4, 0], [0.48, 2.31, 0]], 0.04, 0.028, 5, 4), '#5f4128')
  shapes.within(0.48, 2.31, 0, 0, () => glow.within(0.48, 2.31, 0, 0, () => drawHangingLantern(shapes, glow)))
  shapes.add(new DodecahedronGeometry(0.17, 0), STONE, { at: [0.1, 0.03, 0.09], scale: [1.2, 0.7, 1], mottle: 0.1 })
  shapes.add(new DodecahedronGeometry(0.12, 0), '#a09c8c', { at: [-0.13, 0.02, -0.05], scale: [1.2, 0.7, 1], mottle: 0.1 })
}

/**
 * The lookout: a round deck of boards on the highest shelf, railed on the side that faces the
 * village, with a spyglass, a bench and a pennant that can be seen from below.
 */
export function drawLookout(kit: Kit, view: number) {
  const { x, z, radius } = LOOKOUT
  const floor = kit.groundAt(x, z)
  const around = (angle: number, reach: number): [number, number] => [x + Math.sin(angle) * reach, z + Math.cos(angle) * reach]
  kit.draw(x, z, view, (shapes) => {
    // Boards laid across the view, cut to a circle.
    for (let board = -6; board <= 6; board++) {
      const offset = board * 0.5
      const half = Math.sqrt(Math.max((radius - 0.15) ** 2 - offset * offset, 0.2))
      shapes.add(new BoxGeometry(half * 2, 0.07, 0.46), board % 2 ? PLANK : '#96693a', { at: [0, 0.035, offset], turn: [0, (board % 3) * 0.01, 0], mottle: 0.1, grain: GRAIN.wood })
    }
    shapes.add(new TorusGeometry(radius - 0.1, 0.09, 5, 30), WOOD, { at: [0, 0.03, 0], turn: [Math.PI / 2, 0, 0], grain: GRAIN.wood })
  }, 0)
  // The rail, on the side with the drop. The way in from the path stays open.
  const posts: [number, number][] = []
  for (let post = -5; post <= 5; post++) posts.push(around(view + post * 0.2 - 0.1, radius - 0.1))
  posts.forEach(([postX, postZ], post) => {
    kit.draw(postX, postZ, 0, (shapes) => {
      shapes.add(new CylinderGeometry(0.07, 0.09, 1.25, 6), WOOD, { at: [0, floor - kit.groundAt(postX, postZ) + 0.55, 0], grain: GRAIN.wood, mottle: 0.1 })
      shapes.add(new SphereGeometry(0.1, 6, 5), '#8a5a2e', { at: [0, floor - kit.groundAt(postX, postZ) + 1.2, 0] })
    })
    kit.solids.push({ x: postX, z: postZ, radius: 0.22 })
    if (post > 0) kit.solids.push({ x: (postX + posts[post - 1][0]) / 2, z: (postZ + posts[post - 1][1]) / 2, radius: 0.22 })
  })
  kit.draw(x, z, 0, (shapes) => {
    for (const [height, girth] of [[0.5, 0.04], [0.98, 0.05]]) shapes.add(limb(posts.map(([postX, postZ]): Triple => [postX - x, height, postZ - z]), girth, girth, 5, 22), '#8a6a45', { grain: GRAIN.wood, mottle: 0.08 })
  }, 0)

  // A spyglass on a post, to one side of the middle.
  const [glassX, glassZ] = around(view + 0.62, radius - 0.75)
  kit.draw(glassX, glassZ, view, (shapes, glow) => {
    shapes.add(new CylinderGeometry(0.05, 0.08, 1.3, 7), '#4a4d52', { at: [0, 0.65, 0] })
    shapes.add(new CylinderGeometry(0.09, 0.12, 0.9, 10), '#c9a24a', { at: [0, 1.42, 0.12], turn: [Math.PI / 2 + 0.22, 0, 0], mottle: 0.03 })
    shapes.add(new CylinderGeometry(0.13, 0.13, 0.08, 10), '#8a6420', { at: [0, 1.52, 0.55], turn: [Math.PI / 2 + 0.22, 0, 0] })
    glow.add(new CylinderGeometry(0.1, 0.1, 0.02, 10), '#a9dcf5', { at: [0, 1.53, 0.6], turn: [Math.PI / 2 + 0.22, 0, 0], mottle: 0.02 })
  }, floor - kit.groundAt(glassX, glassZ))
  kit.solids.push({ x: glassX, z: glassZ, radius: 0.25 })

  // A bench at the back for the long look.
  const [benchX, benchZ] = around(view + Math.PI - 0.5, radius - 0.6)
  kit.draw(benchX, benchZ, view, (shapes) => {
    shapes.add(new BoxGeometry(1.5, 0.08, 0.42), PLANK, { at: [0, 0.48, 0], grain: GRAIN.wood })
    shapes.add(new BoxGeometry(1.5, 0.34, 0.07), PLANK, { at: [0, 0.86, -0.2], turn: [-0.15, 0, 0], grain: GRAIN.wood })
    for (const side of [-0.6, 0.6]) shapes.add(trunkShape(0.14, 0.46, 0.3, 7, 2), BARK, { at: [side, 0, 0], grain: GRAIN.bark })
  }, floor - kit.groundAt(benchX, benchZ))
  kit.solids.push({ x: benchX, z: benchZ, radius: 0.62 })

  // A pennant high on a pole: the landmark to climb towards.
  const [poleX, poleZ] = around(view - 1.32, radius + 0.1)
  kit.draw(poleX, poleZ, view, (shapes, glow) => {
    shapes.add(new CylinderGeometry(0.045, 0.085, 7.4, 7), '#5f4128', { at: [0, 3.6, 0], grain: GRAIN.wood })
    shapes.add(new SphereGeometry(0.11, 7, 5), '#d9a93c', { at: [0, 7.35, 0] })
    for (let fold = 0; fold < 5; fold++) shapes.add(new BoxGeometry(0.36, 0.9 - fold * 0.17, 0.03), fold % 2 ? '#f3ead2' : '#d2453a', { at: [0.2 + fold * 0.35, 6.75 - Math.sin(fold * 0.9) * 0.07, Math.sin(fold * 1.3) * 0.07], turn: [0, Math.sin(fold * 1.3) * 0.25, 0], mottle: 0.03 })
    shapes.within(0.0, 2.5, 0.0, 0, () => glow.within(0, 2.5, 0, 0, () => {
      shapes.add(limb([[0, 0, 0], [0.24, 0.26, 0], [0.48, 0.2, 0]], 0.04, 0.028, 5, 4), '#5f4128')
      shapes.within(0.48, 0.2, 0, 0, () => glow.within(0.48, 0.2, 0, 0, () => drawHangingLantern(shapes, glow, 1.3)))
    }))
  }, floor - kit.groundAt(poleX, poleZ))
  kit.solids.push({ x: poleX, z: poleZ, radius: 0.2 })
  kit.lamp(poleX, poleZ, 0.9, floor + 2.2, 3.4)
}

/** A small fruit tree's apples: the trunk and crown are grown with the other trees. */
export function drawApples(kit: Kit, x: number, z: number, crown: number, size: number) {
  kit.draw(x, z, 0, (shapes) => {
    for (let apple = 0; apple < 9; apple++) {
      const angle = apple * 2.4
      const reach = size * (0.75 + (apple % 3) * 0.12)
      shapes.add(new SphereGeometry(0.11, 6, 5), apple % 4 ? '#d2382c' : '#e8b53a', { at: [Math.cos(angle) * reach, crown + Math.sin(apple * 1.7) * size * 0.5, Math.sin(angle) * reach], mottle: 0.05 })
    }
    for (const [fallenX, fallenZ] of [[0.9, 0.5], [-0.7, 1.1]]) shapes.add(new SphereGeometry(0.11, 6, 5), '#d2382c', { at: [fallenX, 0.1, fallenZ] })
  })
}

/** A fenced vegetable patch, with a scarecrow keeping watch. `heading` is the way the rows run. */
export function drawVegetablePatch(kit: Kit, x: number, z: number, heading: number) {
  kit.draw(x, z, heading, (shapes) => {
    for (let row = -2; row <= 2; row++) {
      shapes.add(new CylinderGeometry(0.34, 0.42, 4.4, 7, 1), '#5a4027', { at: [row * 0.95, 0.02, 0], turn: [Math.PI / 2, 0, 0], scale: [1, 1, 0.4], mottle: 0.12 })
      for (let plant = -4; plant <= 4; plant++) {
        const at: Triple = [row * 0.95, 0.2, plant * 0.48]
        if (row === 2 && plant % 2 === 0) {
          // Pumpkins take a row to themselves.
          shapes.add(new SphereGeometry(0.26, 9, 6), '#e2831f', { at: [at[0], 0.28, at[2]], scale: [1, 0.74, 1], mottle: 0.06, shade: (up) => 0.75 + up * 0.35 })
          shapes.add(new CylinderGeometry(0.03, 0.045, 0.14, 5), '#5c7a2a', { at: [at[0], 0.5, at[2]] })
        } else if (row === -2) {
          // Carrots: feathery tops and an orange shoulder.
          shapes.add(new ConeGeometry(0.14, 0.42, 5), '#63a03a', { at: [at[0], 0.4, at[2]], mottle: 0.12 })
          shapes.add(new ConeGeometry(0.06, 0.12, 6), '#e8782a', { at: [at[0], 0.2, at[2]], turn: [Math.PI, 0, 0] })
        } else if (row !== 2) {
          const leaves = row === 0 ? '#3f7d3a' : '#7fb04a'
          shapes.add(new IcosahedronGeometry(0.19, 0), leaves, { at, scale: [1, 0.75, 1], turn: [0, plant, 0], mottle: 0.14 })
        }
      }
    }
    // A scarecrow in a borrowed hat.
    shapes.within(-0.2, 0, -2.9, 0.3, () => {
      shapes.add(new CylinderGeometry(0.045, 0.06, 2.1, 6), WOOD, { at: [0, 1.05, 0] })
      shapes.add(new CylinderGeometry(0.04, 0.04, 1.5, 6), WOOD, { at: [0, 1.5, 0], turn: [0, 0, Math.PI / 2] })
      shapes.add(new BoxGeometry(0.62, 0.72, 0.22), '#c94f3f', { at: [0, 1.28, 0], mottle: 0.1 })
      for (const side of [-1, 1]) shapes.add(new BoxGeometry(0.44, 0.18, 0.18), '#c94f3f', { at: [side * 0.52, 1.5, 0], mottle: 0.1 })
      shapes.add(new SphereGeometry(0.2, 8, 6), '#e6d3a1', { at: [0, 1.9, 0], mottle: 0.05 })
      shapes.add(new CylinderGeometry(0.36, 0.36, 0.03, 10), '#b98a3e', { at: [0, 2.04, 0], turn: [0.1, 0, 0.08] })
      shapes.add(new ConeGeometry(0.2, 0.3, 9), '#b98a3e', { at: [0, 2.2, 0], turn: [0.1, 0, 0.08] })
    })
    // A wheelbarrow of whatever was ready.
    shapes.within(3.1, 0, 1.2, -0.7, () => {
      shapes.add(new BoxGeometry(0.95, 0.36, 0.62), '#7c9a56', { at: [0, 0.5, 0], turn: [0, 0, 0.12], mottle: 0.05 })
      shapes.add(new TorusGeometry(0.2, 0.05, 5, 12), '#26262c', { at: [0.62, 0.22, 0] })
      for (const side of [-0.26, 0.26]) shapes.add(new CylinderGeometry(0.025, 0.025, 1.3, 5), WOOD, { at: [-0.55, 0.44, side], turn: [0, 0, Math.PI / 2 - 0.25] })
      for (const [pieceX, pieceZ, colour] of [[-0.15, -0.1, '#e2831f'], [0.2, 0.12, '#d2382c'], [0.05, -0.14, '#7fb04a']] as const) shapes.add(new SphereGeometry(0.16, 7, 5), colour, { at: [pieceX, 0.76, pieceZ] })
    })
  })
  kit.solids.push({ x: x + Math.cos(heading) * 3.1 + Math.sin(heading) * 1.2, z: z - Math.sin(heading) * 3.1 + Math.cos(heading) * 1.2, radius: 0.6 })
  kit.solids.push({ x: x - Math.cos(heading) * 0.2 - Math.sin(heading) * 2.9, z: z + Math.sin(heading) * 0.2 - Math.cos(heading) * 2.9, radius: 0.3 })
}

/** Things half built outside the workshop. Each stands at its own spot. */
export const CONTRAPTIONS: readonly ((kit: Kit, x: number, z: number, heading: number) => number)[] = [
  // A whirligig: painted sails on a tall pole.
  (kit, x, z, heading) => {
    kit.draw(x, z, heading, (shapes) => {
      shapes.add(new CylinderGeometry(0.05, 0.09, 4.2, 7), WOOD, { at: [0, 2.1, 0], grain: GRAIN.wood })
      shapes.add(new CylinderGeometry(0.11, 0.11, 0.3, 8), '#c9a24a', { at: [0, 4.1, 0.14], turn: [Math.PI / 2, 0, 0] })
      const sails = ['#7b5bd6', '#f08019', '#4f9d8c', '#d2453a', '#e0b23f', '#3f6fd1']
      sails.forEach((sail, index) => {
        const angle = (index / sails.length) * Math.PI * 2 + 0.3
        shapes.add(new BoxGeometry(0.34, 1.05, 0.03), sail, { at: [Math.sin(angle) * 0.68, 4.1 + Math.cos(angle) * 0.68, 0.22], turn: [0.35, 0, -angle], mottle: 0.03 })
      })
      shapes.add(new BoxGeometry(0.05, 0.5, 0.9), '#d9a93c', { at: [0, 4.1, -0.6] })
    })
    return 0.2
  },
  // A stack of cogs on a crooked frame.
  (kit, x, z, heading) => {
    kit.draw(x, z, heading, (shapes) => {
      for (const side of [-0.85, 0.85]) shapes.add(new BoxGeometry(0.12, 2.3, 0.12), WOOD, { at: [side, 1.1, 0], turn: [0, 0, side * 0.06], grain: GRAIN.wood })
      shapes.add(new BoxGeometry(1.9, 0.12, 0.12), WOOD, { at: [0, 2.2, 0], grain: GRAIN.wood })
      for (const [cogX, cogY, size, colour] of [[-0.3, 1.25, 0.62, '#c9a24a'], [0.42, 0.72, 0.4, '#9aa0a8'], [0.42, 1.72, 0.34, '#b5653a']] as const) {
        shapes.add(new CylinderGeometry(size, size, 0.12, 14), colour, { at: [cogX, cogY, 0.1], turn: [Math.PI / 2, 0, 0], mottle: 0.05 })
        for (let tooth = 0; tooth < 10; tooth++) shapes.add(new BoxGeometry(size * 0.26, size * 0.26, 0.12), colour, { at: [cogX + Math.cos(tooth * 0.628) * size * 1.05, cogY + Math.sin(tooth * 0.628) * size * 1.05, 0.1], turn: [0, 0, tooth * 0.628] })
        shapes.add(new CylinderGeometry(size * 0.18, size * 0.18, 0.2, 8), '#3a3a40', { at: [cogX, cogY, 0.1], turn: [Math.PI / 2, 0, 0] })
      }
    })
    return 0.95
  },
  // A boiler on legs, with a porthole that glows and a pipe that smokes.
  (kit, x, z, heading) => {
    kit.draw(x, z, heading, (shapes, glow) => {
      for (const angle of [0.5, 2.6, 4.7]) shapes.add(new CylinderGeometry(0.05, 0.07, 0.8, 6), '#4a4d52', { at: [Math.cos(angle) * 0.5, 0.36, Math.sin(angle) * 0.5], turn: [Math.sin(angle) * 0.25, 0, -Math.cos(angle) * 0.25] })
      shapes.add(new SphereGeometry(0.78, 12, 9), '#b5653a', { at: [0, 1.35, 0], scale: [1, 1.15, 1], mottle: 0.05, shade: (up) => 0.7 + up * 0.4 })
      for (const band of [0.95, 1.75]) shapes.add(new TorusGeometry(0.72, 0.045, 5, 18), '#c9a24a', { at: [0, band, 0], turn: [Math.PI / 2, 0, 0] })
      shapes.add(new TorusGeometry(0.27, 0.06, 6, 14), '#c9a24a', { at: [0, 1.4, 0.74] })
      glow.add(new CylinderGeometry(0.24, 0.24, 0.04, 14), '#c8a6ff', { at: [0, 1.4, 0.74], turn: [Math.PI / 2, 0, 0], mottle: 0.02 })
      shapes.add(limb([[0.2, 2.1, 0], [0.5, 2.7, 0.1], [0.35, 3.3, 0.2], [0.6, 3.8, 0.1]], 0.13, 0.11, 7, 8), '#4a4d52', { mottle: 0.05 })
      shapes.add(new CylinderGeometry(0.19, 0.14, 0.14, 8), '#3a3a40', { at: [0.6, 3.84, 0.1] })
    })
    kit.smoke(x + Math.cos(heading) * 0.6 + Math.sin(heading) * 0.1, kit.groundAt(x, z) + 3.95, z - Math.sin(heading) * 0.6 + Math.cos(heading) * 0.1)
    kit.lamp(x + Math.sin(heading) * 1.3, z + Math.cos(heading) * 1.3, 0.45, kit.groundAt(x, z) + 1.4, 2.6, '#b79aff')
    return 0.85
  },
]

/** Small things to come across near the acorns, off the paths. Each returns how much room it takes. */
export const DISCOVERIES: readonly ((kit: Kit, x: number, z: number) => number)[] = [
  // A cairn of balanced stones.
  (kit, x, z) => {
    const floor = kit.groundAt(x, z)
    let height = 0
    for (const size of [0.42, 0.33, 0.26, 0.19, 0.13]) {
      kit.rock(x + Math.sin(size * 40) * 0.04, floor + height + size * 0.45, z + Math.cos(size * 31) * 0.04, size, { squash: 0.62, tone: size > 0.3 ? '#8f8c7e' : '#a8a493' })
      height += size * 0.82
    }
    return 0.5
  },
  // A fairy ring.
  (kit, x, z) => {
    kit.draw(x, z, 0, (shapes, glow) => {
      for (let cap = 0; cap < 9; cap++) {
        const angle = (cap / 9) * Math.PI * 2
        const [capX, capZ] = [Math.cos(angle) * 1.15, Math.sin(angle) * 1.15]
        const lift = kit.groundAt(x + capX, z + capZ) - kit.groundAt(x, z)
        const size = 0.5 + (cap % 3) * 0.16
        shapes.add(new CylinderGeometry(0.035 * size, 0.05 * size, 0.42 * size, 5), '#efe3cb', { at: [capX, lift + 0.2 * size, capZ] })
        glow.add(new SphereGeometry(0.22 * size, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55), '#2cc4b2', { at: [capX, lift + 0.36 * size, capZ], scale: [1, 0.74, 1], mottle: 0.03 })
      }
    })
    kit.lamp(x, z, 0.4, kit.groundAt(x, z) + 0.3, 3, '#58e0cf')
    return 0
  },
  // A campfire with two log seats.
  (kit, x, z) => {
    kit.draw(x, z, 0.6, (shapes, glow) => {
      for (let stone = 0; stone < 8; stone++) shapes.add(new DodecahedronGeometry(0.15, 0), stone % 2 ? STONE : '#a8a493', { at: [Math.cos(stone * 0.785) * 0.5, 0.06, Math.sin(stone * 0.785) * 0.5], scale: [1.2, 0.8, 1], turn: [stone, stone * 2, 0], mottle: 0.1 })
      for (const turn of [0, 1.05, 2.1]) shapes.add(new CylinderGeometry(0.06, 0.07, 0.72, 6), '#4a3423', { at: [0, 0.2, 0], turn: [1.15, turn * 2, 0] })
      glow.add(new ConeGeometry(0.17, 0.42, 6), '#ffb347', { at: [0, 0.3, 0], mottle: 0.05 })
      glow.add(new ConeGeometry(0.1, 0.3, 5), '#ffe08a', { at: [0.05, 0.32, 0.04], mottle: 0.05 })
      for (const [seatX, seatZ, turn] of [[1.45, 0.2, 0.2], [-0.5, 1.4, 1.4]]) {
        shapes.add(trunkShape(0.26, 1.5, 0.05, 9, 2), BARK, { at: [seatX - Math.cos(turn) * 0.75, 0.24, seatZ + Math.sin(turn) * 0.75], turn: [0, turn, Math.PI / 2], grain: GRAIN.bark })
      }
    })
    kit.smoke(x, kit.groundAt(x, z) + 0.6, z)
    kit.lamp(x, z, 0.8, kit.groundAt(x, z) + 0.4, 2.8, '#ffb457')
    return 0.55
  },
  // A birdhouse on a pole.
  (kit, x, z) => {
    kit.draw(x, z, 0.8, (shapes) => {
      shapes.add(new CylinderGeometry(0.04, 0.065, 2.5, 6), WOOD, { at: [0, 1.2, 0], grain: GRAIN.wood })
      shapes.add(new BoxGeometry(0.44, 0.44, 0.4), '#e9d9a8', { at: [0, 2.6, 0], mottle: 0.04, grain: GRAIN.wood })
      shapes.add(new ConeGeometry(0.42, 0.3, 4), '#c94f3f', { at: [0, 2.96, 0], turn: [0, Math.PI / 4, 0], mottle: 0.04 })
      shapes.add(new CylinderGeometry(0.08, 0.08, 0.03, 9), '#2a1c12', { at: [0, 2.64, 0.2], turn: [Math.PI / 2, 0, 0] })
      shapes.add(new CylinderGeometry(0.015, 0.015, 0.18, 4), WOOD, { at: [0, 2.5, 0.28], turn: [Math.PI / 2, 0, 0] })
      // And the bird.
      shapes.add(new SphereGeometry(0.075, 7, 5), '#3f6fd1', { at: [0.1, 3.16, 0], scale: [1.3, 1, 1] })
      shapes.add(new ConeGeometry(0.025, 0.07, 4), '#e8b53a', { at: [0.21, 3.17, 0], turn: [0, 0, -Math.PI / 2] })
    })
    return 0.2
  },
  // Two beehives on a stand.
  (kit, x, z) => {
    kit.draw(x, z, 2.2, (shapes) => {
      shapes.add(new BoxGeometry(1.7, 0.08, 0.7), PLANK, { at: [0, 0.4, 0], grain: GRAIN.wood })
      for (const leg of [-0.7, 0.7]) shapes.add(new BoxGeometry(0.1, 0.4, 0.6), WOOD, { at: [leg, 0.2, 0] })
      for (const hive of [-0.42, 0.42]) {
        for (let ring = 0; ring < 4; ring++) shapes.add(new CylinderGeometry(0.3 - ring * 0.05, 0.33 - ring * 0.04, 0.17, 10), ring % 2 ? '#e0b23f' : '#d39a2c', { at: [hive, 0.53 + ring * 0.165, 0], mottle: 0.05 })
        shapes.add(new CylinderGeometry(0.06, 0.06, 0.03, 8), '#2a1c12', { at: [hive, 0.56, 0.32], turn: [Math.PI / 2, 0, 0] })
      }
    })
    return 0.9
  },
  // A picnic left out: a blanket, a basket and a flask.
  (kit, x, z) => {
    kit.draw(x, z, 0.4, (shapes) => {
      for (let stripe = 0; stripe < 6; stripe++) shapes.add(new BoxGeometry(0.3, 0.025, 1.6), stripe % 2 ? '#f3ead2' : '#d2453a', { at: [(stripe - 2.5) * 0.3, 0.04, 0], mottle: 0.03 })
      shapes.add(new CylinderGeometry(0.3, 0.24, 0.3, 10), '#b98a50', { at: [0.4, 0.2, 0.3], mottle: 0.1, grain: GRAIN.wood })
      shapes.add(new TorusGeometry(0.26, 0.025, 4, 10, Math.PI), '#8a5a2e', { at: [0.4, 0.34, 0.3] })
      shapes.add(new CylinderGeometry(0.07, 0.07, 0.3, 8), '#3f6fd1', { at: [-0.4, 0.19, -0.3] })
      shapes.add(new SphereGeometry(0.1, 7, 5), '#d2382c', { at: [-0.1, 0.14, 0.45] })
      shapes.add(new CylinderGeometry(0.16, 0.16, 0.03, 10), '#faf6ea', { at: [-0.5, 0.07, 0.35] })
    })
    return 0
  },
  // A little well with a roof and a bucket.
  (kit, x, z) => {
    kit.draw(x, z, 1.1, (shapes) => {
      for (let stone = 0; stone < 10; stone++) for (const course of [0, 1]) {
        const angle = (stone + course * 0.5) * 0.628
        shapes.add(new BoxGeometry(0.4, 0.3, 0.26), (stone + course) % 3 ? STONE : '#a8a493', { at: [Math.cos(angle) * 0.62, 0.16 + course * 0.3, Math.sin(angle) * 0.62], turn: [0, -angle + Math.PI / 2, 0], mottle: 0.1 })
      }
      shapes.add(new CylinderGeometry(0.52, 0.52, 0.04, 12), '#1d4f5c', { at: [0, 0.34, 0], mottle: 0.02 })
      for (const side of [-0.66, 0.66]) shapes.add(new CylinderGeometry(0.05, 0.06, 1.9, 6), WOOD, { at: [side, 0.95, 0], grain: GRAIN.wood })
      shapes.add(new CylinderGeometry(0.035, 0.035, 1.4, 5), WOOD, { at: [0, 1.55, 0], turn: [0, 0, Math.PI / 2] })
      shapes.add(new ConeGeometry(1.05, 0.62, 4), '#7b4b34', { at: [0, 2.15, 0], turn: [0, Math.PI / 4, 0], mottle: 0.08, grain: GRAIN.scales })
      shapes.add(new CylinderGeometry(0.008, 0.008, 0.62, 4), '#d8b27c', { at: [0.15, 1.24, 0] })
      shapes.add(new CylinderGeometry(0.13, 0.1, 0.2, 8), '#8a5a2e', { at: [0.15, 0.86, 0], grain: GRAIN.wood })
    })
    return 0.9
  },
]
