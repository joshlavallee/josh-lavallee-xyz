import { BoxGeometry, BufferAttribute, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, Object3D, SphereGeometry, TorusGeometry, Vector3, type Group } from 'three'
import { createRandom, mix } from '../../core/math'
import { createBackdrop, createBeams, createDrifters, type Mist } from './atmosphere'
import { drawRopeBridge, drawTimberBridge } from './bridges'
import { Chunks } from './chunks'
import { createClumpShape, createCoreShape, createFernShape, createFoliage, createVineShape, TILE } from './foliage'
import { leafMound, limb, smooth, trunkShape } from './forms'
import { BARK, drawHangingLantern, drawHouse, MOSS, PROPS, type Triple } from './houses'
import { alongBridge, BRIDGES, EDGE, GREAT_TREE, HOUSES, LOOKOUT, pathAt, PATHS, PLAZA, POND, POND_LEVEL, START, WATERFALL } from './layout'
import { createDetail, GRAIN } from './paint'
import { CONTRAPTIONS, DISCOVERIES, drawApples, drawLantern, drawLookout, drawVegetablePatch, type Kit } from './places'
import { SIGNS, SKILLS } from './profile'
import { reshape, ShapeBuilder } from './shapes'
import { signFootprint } from './sign-sizes'
import { drawGreatTree } from './tree'
import type { Solid } from './walker'
import { createWaterfall } from './water'

type GroundAt = (x: number, z: number) => number
export interface Lamp {
  x: number
  z: number
  /** How brightly it lights the ground around it. */
  strength: number
  /** Height of the flame, for lamps that carry a halo. */
  flame?: number
  /** Width of the halo in metres. */
  size?: number
  tint?: string
}
const WOOD = '#6b4423'
const SPORE = '#58e0cf'
const STONE = '#8f8c7e'
const MOSS_STONE = '#6f7d55'
/** The way the lookout faces: out over the village. */
const LOOKOUT_VIEW = -0.6
/** Where the title's camera hangs and the way it looks: see drift() in camera.ts. */
const TITLE_VIEW = { x: -30, z: 25, heading: Math.PI - 0.41 }
/** The bottom of the ravine, from its head to its mouth: where the mist lies. */
const RAVINE_FLOOR: readonly (readonly [number, number])[] = [[-14.6, -41], [-13.6, -35], [-12.6, -30], [-11, -25], [-9.6, -20], [-9, -15.5]]

function drawMushroom(shapes: ShapeBuilder, glow: ShapeBuilder, size: number, isGlowing: boolean) {
  shapes.add(reshape(new CylinderGeometry(0.07 * size, 0.1 * size, 0.44 * size, 6, 2, true), (point) => { const bulge = 1 + Math.max(0, 0.3 - Math.abs(point.y / size + 0.12)) * 1.4; point.x *= bulge; point.z *= bulge }), '#efe3cb', { at: [0, 0.2 * size, 0], shade: (up) => 0.75 + up * 0.3 })
  const cap = reshape(new SphereGeometry(0.32 * size, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.56), (point) => { point.y = point.y * 0.74 + Math.max(0, 0.02 * size - point.y) * 0.5 })
  ;(isGlowing ? glow : shapes).add(cap, isGlowing ? '#2cc4b2' : '#c9432b', { at: [0, 0.36 * size, 0], mottle: 0.03, shade: (up) => 0.72 + up * 0.36 })
  shapes.add(new CylinderGeometry(0.29 * size, 0.1 * size, 0.05 * size, 9, 1, true), '#f3e6cf', { at: [0, 0.335 * size, 0], mottle: 0.03 })
  for (const angle of [0.3, 1.9, 3.4, 5.1]) {
    const reach = angle > 4 ? 0.1 : 0.21
    ;(isGlowing ? glow : shapes).add(new IcosahedronGeometry(0.045 * size, 0), isGlowing ? '#b8fff2' : '#fdf6e4', { at: [Math.sin(angle) * reach * size, (angle > 4 ? 0.575 : 0.5) * size, Math.cos(angle) * reach * size], scale: [1, 0.5, 1], mottle: 0.02 })
  }
}

/** A dark fir in four ragged tiers. It stands still, so it is part of the land rather than of the swaying trees. */
function drawPine(shapes: ShapeBuilder, size: number, seed: number) {
  shapes.add(new CylinderGeometry(0.09 * size, 0.24 * size, 2.6 * size, 6, 1, true), '#6b4a30', { at: [0, 1.2 * size, 0], grain: GRAIN.bark, mottle: 0.05 })
  for (let tier = 0; tier < 4; tier++) {
    const colour = ['#2f5b33', '#356a39', '#3d7740', '#4a8648'][tier]
    shapes.add(leafMound((1.55 - tier * 0.34) * size, 1.9 * size, 9, seed + tier * 3, 3), colour, { at: [0, (2.1 + tier * 1.12) * size, 0], turn: [0, seed + tier, 0], grain: GRAIN.scales, mottle: 0.06, shade: (up) => 0.6 + up * 0.5 })
  }
}

interface Clump { x: number; y: number; z: number; size: number; squash: number; tile: number; hue: number; richness: number; light: number; hasCore: boolean }
interface Tree { x: number; z: number; scale: number; height: number; lean: number; bark: string }
interface Rock { x: number; y: number; z: number; size: number; squash: number; tone: string }

/** Builds the whole village. A house listed in `replacements` is skipped, so a finished model can stand there instead. */
export function createScenery(groundAt: GroundAt, isHigh: boolean, gateShapes: ShapeBuilder, replacements: ReadonlyMap<string, Group>, towardsSun: Vector3) {
  const random = createRandom(63)
  const chunks = new Chunks(55)
  const glows = new Chunks(82)
  const solids: Solid[] = []
  const lamps: Lamp[] = []
  const models: Group[] = []
  const clumps: Clump[] = []
  const rocks: Rock[] = []
  const vines: { x: number; y: number; z: number; size: number }[] = []
  const fronds: { x: number; z: number; size: number }[] = []
  const smokes: Vector3[] = []
  const mists: Mist[] = []
  const leaf = (x: number, y: number, z: number, size: number, options: Partial<Clump> = {}) => {
    clumps.push({ x, y, z, size, squash: 1, tile: TILE.leaves, hue: 0.25 + random() * 0.06, richness: 0.55 + random() * 0.12, light: 0.37 + random() * 0.09, hasCore: true, ...options })
  }
  const rock = (x: number, y: number, z: number, size: number, options: { squash?: number; tone?: string } = {}) => {
    rocks.push({ x, y, z, size, squash: 0.75, tone: STONE, ...options })
  }
  /** Draws still shapes at a spot on the ground, in that spot's own space. */
  const draw = (x: number, z: number, heading: number, paint: (shapes: ShapeBuilder, glow: ShapeBuilder) => void, lift = 0) => {
    const shapes = chunks.at(x, z)
    const glow = glows.at(x, z)
    const y = groundAt(x, z) + lift
    shapes.within(x, y, z, heading, () => glow.within(x, y, z, heading, () => paint(shapes, glow)))
  }
  const kit: Kit = {
    groundAt, random, solids, draw, leaf, rock,
    lamp: (x, z, strength, flame, size, tint) => { lamps.push({ x, z, strength, flame, size, tint }) },
    smoke: (x, y, z) => { smokes.push(new Vector3(x, y, z)) },
  }
  const slopeAt = (x: number, z: number) => Math.hypot(groundAt(x + 0.5, z) - groundAt(x - 0.5, z), groundAt(x, z + 0.5) - groundAt(x, z - 0.5))

  const placeModel = (id: string, x: number, z: number, facing: number) => {
    const model = replacements.get(id)
    if (!model) return false
    model.position.set(x, groundAt(x, z), z)
    model.rotation.y = facing
    models.push(model)
    return true
  }

  // --- Houses and the Great Tree -----------------------------------------------------
  // On slower devices plain stand-ins cast the shadows of houses and trunks: a fraction of the triangles,
  // and from the ground the shadows look the same.
  const casters = new ShapeBuilder()
  HOUSES.forEach((house, index) => {
    const floor = groundAt(house.x, house.z) - 0.05
    /** A point in the house's own space, in the world. */
    const outside = ([x, y, z]: Triple): Triple => [house.x + x * Math.cos(house.facing) + z * Math.sin(house.facing), floor + y, house.z - x * Math.sin(house.facing) + z * Math.cos(house.facing)]
    if (!placeModel(house.place, house.x, house.z, house.facing)) {
      casters.add(new CylinderGeometry(house.radius * 0.9, house.radius * 0.95, house.height, 10, 1, true), '#000000', { at: [house.x, floor + house.height / 2, house.z] })
      casters.add(new ConeGeometry(house.radius * 1.55, 3.4, 12, 1, true), '#000000', { at: [house.x, floor + house.height + 1.15, house.z] })
      draw(house.x, house.z, house.facing, (shapes, glow) => {
        const fittings = drawHouse(shapes, glow, house, index)
        PROPS[house.place]?.(shapes, glow)
        smokes.push(new Vector3(...outside(fittings.chimney)))
        for (const light of fittings.lights) {
          const [x, flame, z] = outside(light.at)
          lamps.push({ x, z, strength: 0.25, flame, size: light.size })
        }
        for (const tuft of fittings.tufts) {
          const [x, y, z] = outside(tuft.at)
          leaf(x, y, z, tuft.size, { hue: 0.24 + random() * 0.04, richness: 0.6, light: 0.33 + random() * 0.07, hasCore: false })
        }
        for (const vine of fittings.vines) {
          const [x, y, z] = outside(vine.at)
          vines.push({ x, y, z, size: vine.size })
        }
      }, -0.05)
      // Props stand beside the door on both sides.
      for (const side of [-1, 1]) {
        const angle = house.facing + side * 0.68
        solids.push({ x: house.x + Math.sin(angle) * 4.6, z: house.z + Math.cos(angle) * 4.6, radius: 0.75 })
      }
    }
    solids.push({ x: house.x, z: house.z, radius: house.radius * 1.12 })
    lamps.push({ x: house.x + Math.sin(house.facing) * (house.radius + 1), z: house.z + Math.cos(house.facing) * (house.radius + 1), strength: 0.9 })
  })

  const treeY = groundAt(GREAT_TREE.x, GREAT_TREE.z) - 0.2
  if (!placeModel('tree', GREAT_TREE.x, GREAT_TREE.z, 0)) {
    casters.add(new CylinderGeometry(1.7, 3.5, 30, 10, 1, true), '#000000', { at: [GREAT_TREE.x, treeY + 15, GREAT_TREE.z] })
    draw(GREAT_TREE.x, GREAT_TREE.z, 0, (shapes, glow) => {
      const fittings = drawGreatTree(shapes, glow, (x, z) => groundAt(GREAT_TREE.x + x, GREAT_TREE.z + z) - treeY)
      for (const crown of fittings.crowns) leaf(GREAT_TREE.x + crown.at[0], treeY + crown.at[1], GREAT_TREE.z + crown.at[2], crown.size, { hue: 0.245 + random() * 0.045, richness: 0.55, light: 0.44 + random() * 0.08 })
      for (const tuft of fittings.tufts) leaf(GREAT_TREE.x + tuft.at[0], treeY + tuft.at[1], GREAT_TREE.z + tuft.at[2], tuft.size, { hue: 0.26, richness: 0.6, light: 0.34, hasCore: false })
      for (const vine of fittings.vines) vines.push({ x: GREAT_TREE.x + vine.at[0], y: treeY + vine.at[1], z: GREAT_TREE.z + vine.at[2], size: vine.size })
      for (const light of fittings.lights) lamps.push({ x: GREAT_TREE.x + light.at[0], z: GREAT_TREE.z + light.at[2], strength: light.size > 2 ? 0.55 : 0, flame: treeY + light.at[1], size: light.size })
      for (const root of fittings.roots) solids.push({ x: GREAT_TREE.x + root.x, z: GREAT_TREE.z + root.z, radius: root.radius })
    }, -0.2)
  }
  solids.push({ x: GREAT_TREE.x, z: GREAT_TREE.z, radius: GREAT_TREE.radius * 1.45 })
  for (const sign of SIGNS) solids.push({ x: sign.x, z: sign.z, radius: signFootprint(sign.id), isSlim: true })

  // --- Bridges, the lookout and the waterfall ----------------------------------------
  for (const bridge of BRIDGES) {
    const middle = chunks.at((bridge.from[0] + bridge.to[0]) / 2, (bridge.from[1] + bridge.to[1]) / 2)
    if (bridge.id === 'ravine') drawRopeBridge(middle, bridge, solids)
    else drawTimberBridge(middle, bridge)
  }
  drawLookout(kit, LOOKOUT_VIEW)

  const fall = createWaterfall(groundAt)
  const WET = '#6a6f69'
  {
    const { x: middle, width, top } = WATERFALL
    // The spring: water welling up from under a pile of stones.
    for (let stone = 0; stone < 7; stone++) {
      const angle = stone * 0.9 + 2.2
      const reach = stone < 3 ? 0.35 : 1 + random() * 0.4
      const x = fall.spring.x - Math.cos(angle) * reach
      const z = fall.spring.z - Math.abs(Math.sin(angle)) * reach
      rock(x, groundAt(x, z) + (stone < 3 ? 0.55 + stone * 0.3 : 0.2), z, stone < 3 ? 0.75 - stone * 0.12 : 0.45 + random() * 0.3, { tone: stone % 2 ? WET : '#74786f' })
    }
    solids.push({ x: fall.spring.x - 0.2, z: fall.spring.z - 0.5, radius: 1 })
    // Stones along the brook and round the pool.
    for (let piece = 1; piece < fall.course.length; piece++) {
      const [fromX, fromZ] = fall.course[piece - 1]
      const [toX, toZ] = fall.course[piece]
      const length = Math.hypot(toX - fromX, toZ - fromZ)
      for (let stone = 0; stone < length / 0.7; stone++) for (const side of [-1, 1]) {
        if (random() < 0.3) continue
        const amount = (stone + random()) / (length / 0.7)
        const aside = side * (0.75 + random() * 0.3 + piece * 0.08)
        const x = mix(fromX, toX, amount) - ((toZ - fromZ) / length) * aside
        const z = mix(fromZ, toZ, amount) + ((toX - fromX) / length) * aside
        if (Math.hypot(x - fall.pool.x, z - fall.pool.z) > fall.pool.radius + 0.2) rock(x, groundAt(x, z) + 0.05, z, 0.16 + random() * 0.2, { tone: random() < 0.5 ? WET : '#8f8c7e' })
      }
    }
    for (let stone = 0; stone < 15; stone++) {
      const angle = (stone / 15) * Math.PI * 2 + 0.2
      if (Math.cos(angle) > 0.62 || (Math.cos(angle) < -0.8 && Math.sin(angle) < 0)) continue // the lip, and where the brook comes in
      const x = fall.pool.x + Math.sin(angle) * (fall.pool.radius + 0.3)
      const z = fall.pool.z + Math.cos(angle) * (fall.pool.radius + 0.3)
      rock(x, groundAt(x, z) + 0.08, z, 0.24 + random() * 0.2, { tone: stone % 3 ? WET : MOSS_STONE })
    }
    // Great wet rocks either side of the lip, more stepping down the face, and a few where the water lands.
    for (const side of [-1, 1]) {
      const edge = middle + side * (width / 2 + 0.75)
      rock(edge, top + 0.35, fall.lip - 0.25, 0.8, { tone: WET, squash: 0.85 })
      rock(edge + side * 0.8, top + 0.3, fall.lip - 1.2, 0.55, { tone: MOSS_STONE })
      solids.push({ x: edge + side * 0.2, z: fall.lip - 0.5, radius: 0.95 })
      for (let step = 1; step <= 4; step++) {
        const z = fall.lip + 0.2 + step * 0.42
        const x = edge + side * (0.15 + (step % 2) * 0.45)
        rock(x, groundAt(x, z) + 0.1, z, 0.62 - step * 0.07, { tone: step % 2 ? WET : '#595e59' })
      }
      rock(middle + side * (width / 2 + 0.4), POND_LEVEL - 0.3, fall.landing + 0.45, 0.6, { tone: WET, squash: 0.55 })
      rock(middle + side * 0.7, POND_LEVEL - 0.36, fall.landing + 0.15 + side * 0.2, 0.36, { tone: '#595e59', squash: 0.55 })
    }
    for (let puff = 0; puff < 7; puff++) mists.push({ x: middle + (random() - 0.5) * width, y: POND_LEVEL + 0.2 + random() * 0.6, z: fall.landing + 0.4 + random() * 0.8, size: 2 + random() * 1.4, rise: 1.6 })
    vines.push({ x: middle - width / 2 - 1.1, y: top + 0.3, z: fall.lip + 0.5, size: 1.5 }, { x: middle + width / 2 + 1.2, y: top + 0.2, z: fall.lip + 0.6, size: 1.3 })
  }
  // Mist lying in the ravine and the hollow.
  for (const [x, z] of RAVINE_FLOOR) for (let puff = 0; puff < (isHigh ? 3 : 2); puff++) {
    const [mistX, mistZ] = [x + (random() - 0.5) * 3, z + (random() - 0.5) * 4]
    mists.push({ x: mistX, y: groundAt(mistX, mistZ) + 0.8 + random() * 1.6, z: mistZ, size: 5 + random() * 3, rise: 0.4 })
  }
  for (let puff = 0; puff < 4; puff++) mists.push({ x: 2 + (random() - 0.5) * 9, y: groundAt(2, -13) + 0.6 + random(), z: -13 + (random() - 0.5) * 9, size: 4 + random() * 2, rise: 0.3 })

  // --- What must stay clear ----------------------------------------------------------
  const nearBridge = (x: number, z: number, space: number) => BRIDGES.some((bridge) => {
    const { along, aside, length } = alongBridge(bridge, x, z)
    return along > -space / length && along < 1 + space / length && Math.abs(aside) < bridge.halfWidth + space
  })
  /** The spot where someone stands to read a sign. */
  const readingSpot = (sign: { x: number; z: number; facing: number }, back = 1.5): [number, number] => [sign.x + Math.sin(sign.facing) * back, sign.z + Math.cos(sign.facing) * back]
  const isFree = (x: number, z: number, space: number) =>
    pathAt(x, z) < 0.05 && Math.hypot(x - POND.x, z - POND.z) > POND.radius + space && !nearBridge(x, z, space + 0.6)
    && Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) > LOOKOUT.radius + space + 0.5 && Math.hypot(x - START.x, z - START.z) > 2 + space
    && Math.hypot(x - fall.pool.x, z - fall.pool.z) > fall.pool.radius + 1 + space
    && solids.every((solid) => Math.hypot(solid.x - x, solid.z - z) > solid.radius + space)
    && SKILLS.every((skill) => Math.hypot(skill.x - x, skill.z - z) > space + 0.9)
    && SIGNS.every((sign) => { const [spotX, spotZ] = readingSpot(sign); return Math.hypot(spotX - x, spotZ - z) > space + 1.3 })
    // Nothing stout where the camera hangs behind someone walking up to a sign, or reading it.
    && (space < 0.7 || SIGNS.every((sign) => fromLine(x, z, ...readingSpot(sign), ...readingSpot(sign, 6.4)) > space + 0.5
      && fromLine(x, z, ...readingSpot(sign, 0.75), sign.x + Math.sin(sign.facing) * 0.75 + Math.sin(sign.facing + 0.5) * 4.2, sign.z + Math.cos(sign.facing) * 0.75 + Math.cos(sign.facing + 0.5) * 4.2) > space + 0.5))
  /** Distance from a point to the straight line between two others. */
  const fromLine = (x: number, z: number, fromX: number, fromZ: number, toX: number, toZ: number) => {
    const amount = Math.min(Math.max(((x - fromX) * (toX - fromX) + (z - fromZ) * (toZ - fromZ)) / ((toX - fromX) ** 2 + (toZ - fromZ) ** 2), 0), 1)
    return Math.hypot(x - mix(fromX, toX, amount), z - mix(fromZ, toZ, amount))
  }
  const lookX = Math.sin(LOOKOUT_VIEW)
  const lookZ = Math.cos(LOOKOUT_VIEW)
  // Nothing tall between a house or sign and the people looking at it, nor across the long views.
  const isClearView = (x: number, z: number) => {
    if (!HOUSES.every((house) => Math.hypot(house.x + Math.sin(house.facing) * 7 - x, house.z + Math.cos(house.facing) * 7 - z) > 6.5 && Math.hypot(house.x - x, house.z - z) > house.radius + 3.4)) return false
    if (!SIGNS.every((sign) => fromLine(x, z, sign.x, sign.z, ...readingSpot(sign, 5.6)) > 3.2)) return false
    if (fromLine(x, z, 0, 58, GREAT_TREE.x, GREAT_TREE.z) < 8) return false // from the gate up to the Great Tree
    if (fromLine(x, z, PLAZA.x, PLAZA.z, WATERFALL.x, WATERFALL.z) < 5 || fromLine(x, z, -7, 10, WATERFALL.x, WATERFALL.z + 2) < 4) return false // the fall, from the plaza and the bridge
    if (fromLine(x, z, PLAZA.x, PLAZA.z, LOOKOUT.x, LOOKOUT.z) < 4.5) return false // the lookout's pennant, from the plaza
    // The title's view, but for the old trees planted for it.
    const titleReach = Math.hypot(x - TITLE_VIEW.x, z - TITLE_VIEW.z)
    if (titleReach < 34 && ((x - TITLE_VIEW.x) * Math.sin(TITLE_VIEW.heading) + (z - TITLE_VIEW.z) * Math.cos(TITLE_VIEW.heading)) / Math.max(titleReach, 0.01) > 0.7) return false
    if (titleReach < 5) return false
    // The lookout's own view: a wide wedge out over the village.
    const awayX = x - LOOKOUT.x
    const awayZ = z - LOOKOUT.z
    const distance = Math.hypot(awayX, awayZ)
    if (distance < 10) return false
    return !(distance < 64 && (awayX * lookX + awayZ * lookZ) / distance > 0.66)
  }

  // --- Along the paths: steps, rails, walls and lamps --------------------------------
  const STEP = 1.3
  const isBesideSomething = (x: number, z: number, space: number) =>
    SIGNS.some((sign) => Math.hypot(sign.x - x, sign.z - z) < space + 0.6 || Math.hypot(readingSpot(sign)[0] - x, readingSpot(sign)[1] - z) < space + 0.4)
    || SKILLS.some((skill) => Math.hypot(skill.x - x, skill.z - z) < space + 0.4)
    || HOUSES.some((house) => Math.hypot(house.x - x, house.z - z) < house.radius + 2.2 + space)
    || Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < LOOKOUT.radius + 0.6 + space || Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.radius + space * 0.5
    || Math.hypot(x - GREAT_TREE.x, z - GREAT_TREE.z) < GREAT_TREE.radius * 1.45 + 2.5 + space || nearBridge(x, z, 1.2 + space)
  /** A rough fence of stakes and two rails through a line of points. */
  const drawFence = (line: readonly (readonly [number, number])[], girth: number) => {
    const points = line.map(([x, z]): Triple => [x, groundAt(x, z), z])
    points.forEach(([x, y, z], stake) => {
      const shapes = chunks.at(x, z)
      shapes.add(new CylinderGeometry(0.06, 0.085, 1.1, 6), WOOD, { at: [x, y + 0.42, z], turn: [Math.sin(stake * 3.1) * 0.08, stake, Math.cos(stake * 2.3) * 0.08], grain: GRAIN.wood, mottle: 0.1 })
      shapes.add(new ConeGeometry(0.075, 0.16, 6), '#8a5a2e', { at: [x, y + 1.04, z] })
      solids.push({ x, z, radius: girth })
    })
    for (const [height, thickness] of [[0.38, 0.045], [0.74, 0.04]]) {
      chunks.at(points[0][0], points[0][2]).add(limb(points.map(([x, y, z], stake): Triple => [x, y + height + Math.sin(stake * 1.9 + height * 9) * 0.05, z]), thickness, thickness, 5, points.length * 2), '#8a6a45', { grain: GRAIN.wood, mottle: 0.08 })
    }
  }
  PATHS.forEach((path, pathIndex) => {
    const isStone = pathIndex >= 9 && pathIndex <= 11 // the climbs to the lodge and the lookout are cut in rock
    const runs: [number, number][][] = [[], []]
    const endRun = (side: number) => {
      if (runs[side].length >= 3) drawFence(runs[side], 0.3)
      runs[side] = []
    }
    let travelled = 0
    let sinceLamp = 5 + (pathIndex % 3) * 2
    let lampSide = pathIndex % 2 ? 1 : -1
    for (let section = 1; section < path.length; section++) {
      const [fromX, fromZ] = path[section - 1]
      const [toX, toZ] = path[section]
      const length = Math.hypot(toX - fromX, toZ - fromZ)
      const alongX = (toX - fromX) / length
      const alongZ = (toZ - fromZ) / length
      for (let along = (STEP - (travelled % STEP)) % STEP; along < length; along += STEP) {
        const x = fromX + alongX * along
        const z = fromZ + alongZ * along
        const height = groundAt(x, z)
        const gradient = (groundAt(x + alongX * STEP, z + alongZ * STEP) - groundAt(x - alongX * STEP, z - alongZ * STEP)) / (STEP * 2)
        const isOpen = Math.hypot(x, z) < EDGE - 2 && !isBesideSomething(x, z, 0)
        // Steps wherever the way climbs: logs pegged across it, or slabs where it is cut in rock.
        if (Math.abs(gradient) > 0.13 && isOpen) {
          const shapes = chunks.at(x, z)
          shapes.within(x, height, z, Math.atan2(alongX, alongZ), () => {
            if (isStone) shapes.add(new BoxGeometry(2.5 + Math.sin(travelled + along) * 0.3, 0.16, 0.46), along % 2.6 < 1.3 ? '#9c9886' : '#8a8676', { at: [0, 0.02, 0], turn: [0, Math.sin(along * 3) * 0.06, 0], mottle: 0.1 })
            else {
              shapes.add(new CylinderGeometry(0.1, 0.11, 2.5, 6), '#8a6238', { at: [0, 0.03, 0], turn: [0, Math.sin(along * 3) * 0.05, Math.PI / 2], grain: GRAIN.wood, mottle: 0.1 })
              for (const side of [-1.05, 1.05]) shapes.add(new CylinderGeometry(0.035, 0.03, 0.3, 5), WOOD, { at: [side, 0.06, 0.12 * Math.sign(gradient)] })
            }
          })
        }
        for (const side of [0, 1]) {
          const acrossX = -alongZ * (side ? 1 : -1)
          const acrossZ = alongX * (side ? 1 : -1)
          const railX = x + acrossX * 2
          const railZ = z + acrossZ * 2
          const hasDrop = height - groundAt(x + acrossX * 3.7, z + acrossZ * 3.7) > 1.4 && Math.abs(groundAt(railX, railZ) - height) < 0.6
          if (hasDrop && pathAt(railX, railZ) < 0.3 && isOpen && !isBesideSomething(railX, railZ, 0.4)) runs[side].push([railX, railZ])
          else endRun(side)
          // A bank above the path is held back by a row of stones.
          const wallX = x + acrossX * 1.85
          const wallZ = z + acrossZ * 1.85
          if (groundAt(x + acrossX * 2.5, z + acrossZ * 2.5) - height > 0.9 && pathAt(wallX, wallZ) < 0.3 && isOpen) {
            for (const course of [0, 1]) {
              const shift = (course - 0.5) * 0.6 + (random() - 0.5) * 0.2
              rock(wallX + alongX * shift + acrossX * course * 0.18, groundAt(wallX, wallZ) + 0.12 + course * 0.42, wallZ + alongZ * shift + acrossZ * course * 0.18, 0.4 + random() * 0.16, { squash: 0.7, tone: random() < 0.3 ? MOSS_STONE : STONE })
            }
          }
        }
        // A lantern every dozen paces, on one side and then the other.
        sinceLamp += STEP
        if (sinceLamp > 11.5) {
          for (const side of [lampSide, -lampSide]) {
            const lampX = x - alongZ * side * 1.95
            const lampZ = z + alongX * side * 1.95
            if (Math.hypot(lampX, lampZ) > EDGE - 3 || Math.abs(groundAt(lampX, lampZ) - height) > 0.5 || slopeAt(lampX, lampZ) > 0.7 || pathAt(lampX, lampZ) > 0.35) continue
            if (isBesideSomething(lampX, lampZ, 0.9) || Math.hypot(lampX - POND.x, lampZ - POND.z) < POND.radius + 1 || lamps.some((lamp) => lamp.strength > 0.6 && Math.hypot(lamp.x - lampX, lamp.z - lampZ) < 7)) continue
            const heading = Math.atan2(alongX * side, alongZ * side) // the arm reaches in over the path
            draw(lampX, lampZ, heading, (shapes, glow) => drawLantern(shapes, glow))
            solids.push({ x: lampX, z: lampZ, radius: 0.12 })
            lamps.push({ x: lampX + Math.cos(heading) * 0.48, z: lampZ - Math.sin(heading) * 0.48, strength: 0.75, flame: groundAt(lampX, lampZ) + 1.88, size: 2.9 })
            sinceLamp = 0
            lampSide = -side
            break
          }
        }
      }
      travelled += length
    }
    endRun(0)
    endRun(1)
  })

  // --- The gate: two old trees with lanterns strung between them ----------------------
  const GATE = { x: 4.4, z: 55.6 }
  const gateY = groundAt(0, GATE.z)
  const cord: Triple[] = [-1, -0.5, 0, 0.5, 1].map((along) => [along * GATE.x, gateY + 6.4 - (1 - along * along) * 1.3, GATE.z - 0.3])
  gateShapes.add(limb(cord, 0.03, 0.03, 4, 12), '#d8b27c')
  for (const along of [-0.5, 0, 0.5]) {
    const [x, y, z] = [along * GATE.x, gateY + 6.4 - (1 - along * along) * 1.3, GATE.z - 0.3]
    const glow = glows.at(x, z)
    gateShapes.within(x, y, z, along, () => glow.within(x, y, z, along, () => drawHangingLantern(gateShapes, glow, 1.5)))
    lamps.push({ x, z: z - 1, strength: 0.5, flame: y - 0.65, size: 3 })
  }
  // The way in: a huge hollow log lying in the bank.
  gateShapes.add(reshape(new CylinderGeometry(2.25, 2.5, 7, 18, 4, true), (point) => { point.x *= 1 + Math.sin(point.y * 1.3 + Math.atan2(point.z, point.x) * 3) * 0.05 }), BARK, { at: [0, gateY + 1.25, GATE.z + 4.3], turn: [Math.PI / 2 - 0.06, 0, 0], grain: GRAIN.bark, mottle: 0.04 })
  gateShapes.add(new TorusGeometry(2.14, 0.34, 8, 22), '#b98f5e', { at: [0, gateY + 1.05, GATE.z + 0.85], scale: [1, 1, 0.5], grain: GRAIN.wood, mottle: 0.05 })
  gateShapes.add(new CylinderGeometry(2.1, 2.1, 0.05, 22), '#0b0f08', { at: [0, gateY + 1.05, GATE.z + 1.5], turn: [Math.PI / 2, 0, 0], mottle: 0, grain: GRAIN.plain })
  gateShapes.add(new IcosahedronGeometry(1.6, 1), MOSS, { at: [0.5, gateY + 3.5, GATE.z + 2.2], scale: [1.4, 0.3, 1.2], mottle: 0.05 })
  for (const along of [-0.55, 0.1, 0.6]) vines.push({ x: along * 2.6, y: gateY + 3.4 - Math.abs(along) * 0.7, z: GATE.z + 0.7, size: 0.8 + Math.abs(along) * 0.5 })
  for (const side of [-1, 1]) drawFence([[side * 2.9, 54.8], [side * 3.7, 52.6], [side * 4.3, 50.2], [side * 5.6, 48.2], [side * 7.4, 46.8]], 0.42)

  // --- Home: an orchard and a vegetable patch. The workshop: things half built ----------
  const home = HOUSES.find((house) => house.place === 'home')!
  const workshop = HOUSES.find((house) => house.place === 'workshop')!
  const trees: Tree[] = []
  const crowns: (() => void)[] = []
  /** Somewhere level and unused near a spot, or null. Tries a ring of places round it, nearest first. */
  const findRoom = (x: number, z: number, space: number, nearest: number, furthest: number, level?: number) => {
    for (let reach = nearest; reach <= furthest; reach += 0.7) for (let attempt = 0; attempt < 10; attempt++) {
      const angle = attempt * 2.4 + reach * 1.3 + x
      const spotX = x + Math.cos(angle) * reach
      const spotZ = z + Math.sin(angle) * reach
      if (Math.hypot(spotX, spotZ) < EDGE - 2.5 && isFree(spotX, spotZ, space + 0.3) && slopeAt(spotX, spotZ) < 0.3 && Math.max(slopeAt(spotX + space, spotZ), slopeAt(spotX - space, spotZ), slopeAt(spotX, spotZ + space), slopeAt(spotX, spotZ - space)) < 0.5
        && (level === undefined || Math.abs(groundAt(spotX, spotZ) - level) < 0.7) && !isBesideSomething(spotX, spotZ, space) && trees.every((tree) => Math.hypot(tree.x - spotX, tree.z - spotZ) > space + 1)) return { x: spotX, z: spotZ }
    }
    return null
  }
  const patch = findRoom(home.x - 6, home.z + 4.5, 3, 0, 6, home.level)
  if (patch) drawVegetablePatch(kit, patch.x, patch.z, home.facing + 0.4)
  for (let fruit = 0; fruit < 6; fruit++) {
    const row = fruit % 2
    const spot = findRoom(home.x + 5.5 + Math.floor(fruit / 2) * 3.6, home.z + 1 + row * 4.2 - Math.floor(fruit / 2) * 1.5, 1.2, 0, 2.5)
    if (!spot) continue
    const tree = { x: spot.x, z: spot.z, scale: 0.62, height: 0.42 + random() * 0.08, lean: 0.12, bark: '#8a6847' }
    trees.push(tree)
    const top = groundAt(spot.x, spot.z) + tree.height * 5.9
    crowns.push(() => {
      leaf(spot.x, top + 0.3, spot.z, 1.45, { hue: 0.27, light: 0.42, squash: 0.85 })
      leaf(spot.x + 0.7, top - 0.1, spot.z + 0.4, 1.05, { hue: 0.26, light: 0.45, squash: 0.85 })
      leaf(spot.x - 0.6, top, spot.z - 0.5, 1.1, { hue: 0.28, light: 0.4, squash: 0.85 })
    })
    drawApples(kit, spot.x, spot.z, tree.height * 5.9 + 0.2, 1.25)
    solids.push({ x: spot.x, z: spot.z, radius: 0.34 })
  }
  CONTRAPTIONS.forEach((build, index) => {
    const angle = workshop.facing + [1.5, -1.45, 2.5][index]
    const spot = findRoom(workshop.x + Math.sin(angle) * 6.6, workshop.z + Math.cos(angle) * 6.6, 1.2, 0, 3.5, workshop.level)
    if (!spot) return
    const radius = build(kit, spot.x, spot.z, workshop.facing + (index - 1) * 0.5)
    solids.push({ x: spot.x, z: spot.z, radius })
  })
  // Something to come across near each acorn, a little way off the path.
  SKILLS.forEach((skill, index) => {
    if (Math.hypot(skill.x - POND.x, skill.z - POND.z) < POND.radius + 2 || Math.hypot(skill.x - LOOKOUT.x, skill.z - LOOKOUT.z) < LOOKOUT.radius + 2) return
    const spot = findRoom(skill.x, skill.z, 1.6, 2.6, 5.5, groundAt(skill.x, skill.z))
    if (!spot) return
    const radius = DISCOVERIES[index % DISCOVERIES.length](kit, spot.x, spot.z)
    if (radius > 0) solids.push({ x: spot.x, z: spot.z, radius })
  })

  // Reeds and lily pads.
  for (let index = 0; index < 64; index++) {
    const angle = random() * Math.PI * 2
    const isPad = index % 3 === 0
    const reach = isPad ? POND.radius * (0.3 + random() * 0.5) : POND.radius * (0.86 + random() * 0.1)
    const x = POND.x + Math.cos(angle) * reach
    const z = POND.z + Math.sin(angle) * reach
    if (nearBridge(x, z, 1) || Math.hypot(x - WATERFALL.x, z - fall.landing) < 3.2) continue
    const shapes = chunks.at(POND.x, POND.z)
    if (isPad) {
      const size = 0.3 + random() * 0.24
      shapes.add(new CylinderGeometry(size, size, 0.025, 14, 1, false, 0, 5.7), '#5e9a3c', { at: [x, POND_LEVEL - 0.262, z], turn: [0, random() * 6, 0], mottle: 0.04 })
      if (index % 2) {
        for (let petal = 0; petal < 6; petal++) shapes.add(new ConeGeometry(0.045, 0.16, 5), petal % 2 ? '#f7c9dc' : '#fff3f6', { at: [x + Math.cos(petal) * 0.06, POND_LEVEL - 0.19, z + Math.sin(petal) * 0.06], turn: [Math.sin(petal) * 0.6, 0, -Math.cos(petal) * 0.6] })
        shapes.add(new SphereGeometry(0.035, 6, 5), '#f2c230', { at: [x, POND_LEVEL - 0.2, z] })
      }
    } else {
      for (let blade = 0; blade < 5; blade++) shapes.add(new ConeGeometry(0.035, 1 + random() * 0.8, 4), blade % 2 ? '#7d9a3e' : '#5f8a35', { at: [x + random() * 0.5 - 0.25, groundAt(x, z) + 0.5, z + random() * 0.5 - 0.25], turn: [random() * 0.36 - 0.18, 0, random() * 0.36 - 0.18] })
      shapes.add(new CapsuleGeometry(0.055, 0.2, 2, 6), '#6b4423', { at: [x, groundAt(x, z) + 1.38, z] })
    }
  }

  // --- Each part of the village has its own plants -------------------------------------
  const isMeadow = (x: number, z: number) => Math.hypot(x, z - 41) < 15
  const isHollow = (x: number, z: number) => Math.hypot(x - 2, z + 13) < 8.5
  const isBirchWood = (x: number, z: number) => Math.hypot(x + 31, z - 36) < 19 || Math.hypot(x + 14, z - 48) < 9
  const isPineCountry = (x: number, z: number) => x > 13 && z < -5 - (x - 13) * 0.12
  const isRavine = (x: number, z: number) => RAVINE_FLOOR.some(([floorX, floorZ]) => Math.hypot(x - floorX, z - floorZ) < 4.5)

  // Mushrooms and mossy boulders. The first gather in the hollow and round the Great Tree.
  const chosen = [[5, -10], [-1.4, -16.4], [5.6, -16], [-2.4, -10.4], [-7, -39], [7.4, -40.4], [-9, -46], [9, -47.4], [-11, -22], [-12.4, -33]]
  for (let index = 0, attempts = 0; index < (isHigh ? 86 : 40) && attempts < 2400; attempts++) {
    const [x, z] = attempts < chosen.length ? chosen[attempts] : [(random() - 0.5) * 2 * EDGE, (random() - 0.5) * 2 * EDGE]
    if (Math.hypot(x, z) > EDGE - 0.6 || !isFree(x, z, 0.9) || slopeAt(x, z) > 0.6 || (isMeadow(x, z) && random() < 0.8)) continue
    index += 1
    const y = groundAt(x, z)
    const isRocky = isPineCountry(x, z) || isHollow(x, z) || isRavine(x, z)
    if (attempts >= chosen.length && (isRocky ? index % 3 !== 0 : index % 3 === 0)) {
      const size = (isRocky ? 0.6 : 0.4) + random() * 0.7
      rock(x, y + size * 0.25, z, size, { tone: isPineCountry(x, z) && random() < 0.6 ? STONE : MOSS_STONE, squash: 0.8 })
      if (random() < 0.5) rock(x + size * 0.9, y + size * 0.1, z + (random() - 0.5) * size, size * 0.5, { tone: STONE })
      solids.push({ x, z, radius: size * 0.95 })
    } else {
      const isGlowing = attempts < chosen.length || isHollow(x, z) || isRavine(x, z) || random() > 0.5
      const caps = attempts < chosen.length ? 5 : 3
      for (let cap = 0; cap < caps; cap++) {
        const capX = x + (random() - 0.5) * (caps > 3 ? 1.7 : 1.1)
        const capZ = z + (random() - 0.5) * (caps > 3 ? 1.7 : 1.1)
        const size = 0.55 + random() * 1.1
        draw(capX, capZ, random() * 6, (shapes, glow) => drawMushroom(shapes, glow, size, isGlowing))
      }
      if (isGlowing) lamps.push({ x, z, strength: 0.34, flame: y + 0.45, size: 2.6, tint: SPORE })
    }
  }

  // --- The forest ----------------------------------------------------------------------
  /** Grows a crown of leaf clumps on top of a tree. */
  const crown = ({ x, z, scale, height }: Tree, hue: number, light: number, spread = 1) => {
    const top = groundAt(x, z) - 0.15 + height * 5.9
    const shade = () => ({ hue: hue + (random() - 0.5) * 0.025, light: light + (random() - 0.5) * 0.07 })
    leaf(x, top, z, scale * 1.5, shade())
    leaf(x + (random() - 0.5) * scale * 0.6, top + scale * 0.95, z + (random() - 0.5) * scale * 0.6, scale * 1.05, shade())
    const turn = random() * 6.28
    for (let side = 0; side < 4; side++) {
      const angle = turn + side * 1.571 + (random() - 0.5) * 0.6
      const reach = scale * (1.05 + random() * 0.45) * spread
      leaf(x + Math.cos(angle) * reach, top - scale * (0.35 + random() * 0.75), z + Math.sin(angle) * reach, scale * (1 + random() * 0.3), shade())
    }
  }
  const plant = (tree: Tree, hue: number, light: number, spread = 1) => {
    trees.push(tree)
    crowns.push(() => crown(tree, hue, light, spread))
  }
  for (const side of [-1, 1]) {
    plant({ x: side * GATE.x, z: GATE.z, scale: 2.5, height: 1.75, lean: 0.03, bark: '#94704e' }, 0.26, 0.45, 1.15)
    solids.push({ x: side * GATE.x, z: GATE.z, radius: 1.2 })
    vines.push({ x: side * 2.4, y: gateY + 9.4, z: GATE.z - 0.4, size: 1.3 }, { x: side * 4, y: gateY + 8.4, z: GATE.z - 1.6, size: 1 })
  }
  // Three old dark trees to the left of the title's view, for the words to lie on.
  for (const [aside, away, scale] of [[-0.66, 8.5, 1.5], [-0.47, 13.5, 1.7], [-0.3, 19.5, 1.45]]) {
    const x = TITLE_VIEW.x + Math.sin(TITLE_VIEW.heading - aside) * away
    const z = TITLE_VIEW.z + Math.cos(TITLE_VIEW.heading - aside) * away
    plant({ x, z, scale, height: 1.25 + scale * 0.2, lean: 0.05, bark: '#7a5f47' }, 0.29, 0.27, 1.3)
    solids.push({ x, z, radius: 0.5 * scale })
  }
  // A thick, uneven ring that closes the village in.
  const ringStart = trees.length
  const ringCount = isHigh ? 176 : 70
  for (let attempts = 0; trees.length < ringStart + ringCount && attempts < 5000; attempts++) {
    const angle = random() * Math.PI * 2
    const reach = EDGE + 1.6 + random() ** 1.4 * 11
    const x = Math.cos(angle) * reach
    const z = Math.sin(angle) * reach
    const scale = 1.25 + random() * 1.25
    if (z > 50 && Math.abs(x) < 5.5) continue // the way in
    if (Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < 12) continue
    if (trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < (tree.scale + scale) * 1.05)) continue
    const isGolden = random() < 0.1
    plant({ x, z, scale, height: 1.4 + random() * 1.4, lean: 0.09, bark: '#94704e' }, isGolden ? 0.17 + random() * 0.03 : 0.235 + random() * 0.085, isGolden ? 0.5 : 0.36 + random() * 0.12)
  }
  // Giants further back, fading into the haze. Their crowns cast no shadow: from that height it would sweep
  // across the whole village and come and go as Josh walked.
  const giantCount = isHigh ? 28 : 14
  for (let giant = 0; giant < giantCount; giant++) {
    const angle = ((giant + random() * 0.6) / giantCount) * Math.PI * 2
    const reach = 69 + random() * 8
    const tree = { x: Math.cos(angle) * reach, z: Math.sin(angle) * reach, scale: 4.6 + random() * 2.6, height: 5 + random() * 2.2, lean: 0.03, bark: '#6f5a48' }
    trees.push(tree)
    const top = groundAt(tree.x, tree.z) + tree.height * 6
    for (let clump = 0; clump < 7; clump++) {
      const around = clump * 2.4 + random()
      const out = clump === 0 ? 0 : 5 + random() * 5
      leaf(tree.x + Math.cos(around) * out, top - random() * 9 - out * 0.5, tree.z + Math.sin(around) * out, 5.5 + random() * 3, { hue: 0.27 + random() * 0.05, richness: 0.42, light: 0.3 + random() * 0.08, hasCore: false })
    }
  }
  // Trees among the houses: birches by the studio, firs on the climb to the lodge and the lookout,
  // broad green trees elsewhere, and open grass in the meadow by the gate.
  const firs: { x: number; z: number }[] = []
  const wanted = { broad: isHigh ? 58 : 28, birch: isHigh ? 20 : 12, fir: isHigh ? 52 : 24 }
  for (let attempts = 0; attempts < 9000 && wanted.broad + wanted.birch + wanted.fir > 0; attempts++) {
    const x = (random() - 0.5) * 2 * EDGE
    const z = (random() - 0.5) * 2 * EDGE
    if (Math.hypot(x, z) > EDGE - 2.2 || isMeadow(x, z) || Math.hypot(x - 2, z + 13) < 5.5 || Math.hypot(x - PLAZA.x, z - PLAZA.z) < 10) continue
    const kind = isPineCountry(x, z) ? 'fir' : isBirchWood(x, z) ? 'birch' : 'broad'
    const room = kind === 'fir' ? 3.4 : kind === 'birch' ? 3.6 : 6
    if (wanted[kind] <= 0 || slopeAt(x, z) > 0.55 || !isFree(x, z, kind === 'fir' ? 1.7 : 2.1) || nearBridge(x, z, 5.5) || !isClearView(x, z)) continue
    if (trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < room) || firs.some((fir) => Math.hypot(fir.x - x, fir.z - z) < room)) continue
    wanted[kind] -= 1
    if (kind === 'fir') {
      const size = 0.8 + random() * 0.75
      firs.push({ x, z })
      draw(x, z, random() * 6, (shapes) => drawPine(shapes, size, attempts), -0.2)
      casters.add(new ConeGeometry(1.5 * size, 5.6 * size, 6, 1, true), '#000000', { at: [x, groundAt(x, z) + 3.6 * size, z] })
      solids.push({ x, z, radius: 0.34 * size })
    } else if (kind === 'birch') {
      const scale = 0.5 + random() * 0.2
      const tree = { x, z, scale, height: 1.05 + random() * 0.5, lean: 0.16, bark: '#e4e1d3' }
      trees.push(tree)
      const top = groundAt(x, z) + tree.height * 5.9
      crowns.push(() => {
        for (let clump = 0; clump < 5; clump++) leaf(x + (random() - 0.5) * 2.2, top - clump * 0.55 + random() * 0.5, z + (random() - 0.5) * 2.2, 1 + random() * 0.5, { hue: 0.19 + random() * 0.04, richness: 0.6, light: 0.5 + random() * 0.08, hasCore: clump < 3 })
      })
      // The dark bands that make it a birch.
      draw(x, z, 0, (shapes) => {
        for (let band = 0; band < 6; band++) shapes.add(new CylinderGeometry(0.24 * scale, 0.26 * scale, 0.07, 6, 1, true, band * 2.1, 1.6 + (band % 3) * 0.5), '#3a3630', { at: [0, 0.7 + band * tree.height * 0.72 + Math.sin(band * 5) * 0.2, 0], scale: [1.05 - band * 0.07, 1, 1.05 - band * 0.07], mottle: 0.04 })
      }, -0.15)
      solids.push({ x, z, radius: 0.5 * scale })
    } else {
      const scale = 0.75 + random() * 0.55
      plant({ x, z, scale, height: 0.85 + random() * 0.5, lean: 0.1, bark: '#94704e' }, 0.23 + random() * 0.07, 0.44 + random() * 0.1)
      solids.push({ x, z, radius: 0.5 * scale })
    }
  }
  crowns.forEach((grow) => grow())

  // Undergrowth: bushes banked up against the edge of the forest, hiding where the land rises.
  const bushCount = isHigh ? 270 : 100
  for (let bush = 0; bush < bushCount; bush++) {
    const angle = ((bush + random()) / bushCount) * Math.PI * 2
    const reach = EDGE + 0.2 + random() ** 1.3 * 8
    const x = Math.cos(angle) * reach
    const z = Math.sin(angle) * reach
    if (z > 50 && Math.abs(x) < 3.2) continue // the way in
    const size = 1.2 + random() * 1.4
    leaf(x, groundAt(x, z) + size * 0.42, z, size, { squash: 0.72, hue: 0.26 + random() * 0.08, richness: 0.48 + random() * 0.14, light: 0.3 + random() * 0.12, hasCore: false })
    // Ivy trails down the bank between them.
    if (bush % 4 === 0 && reach > EDGE + 2.5) vines.push({ x: x * 0.97, y: groundAt(x * 0.97, z * 0.97) + 1.7, z: z * 0.97, size: 1 + random() * 0.7 })
  }
  // Bushes and flowers in the village itself: wildflowers thick in the meadow and scattered on every shelf.
  for (let bush = 0, attempts = 0; bush < (isHigh ? 190 : 80) && attempts < 5000; attempts++) {
    const isFlowering = bush % 3 !== 0
    const inMeadow = bush % 4 === 1
    const x = inMeadow ? (random() - 0.5) * 26 : (random() - 0.5) * 2 * EDGE
    const z = inMeadow ? 41 + (random() - 0.5) * 26 : (random() - 0.5) * 2 * EDGE
    if (Math.hypot(x, z) > EDGE - 1 || slopeAt(x, z) > 0.7 || !isFree(x, z, isFlowering ? 0.5 : 1) || (!isFlowering && (!isClearView(x, z) || isMeadow(x, z)))) continue
    // Away from the meadow, flowers like the company of paths and houses.
    if (isFlowering && !inMeadow && pathAt(x + 1.8, z) + pathAt(x - 1.8, z) + pathAt(x, z + 1.8) + pathAt(x, z - 1.8) < 0.2 && attempts % 3) continue
    bush += 1
    const size = isFlowering ? 0.42 + random() * 0.3 : 0.6 + random() * 0.5
    if (isFlowering) leaf(x, groundAt(x, z) + size * 0.5, z, size, { squash: 0.75, tile: TILE.flowers, richness: 0, light: 1, hasCore: false })
    else {
      leaf(x, groundAt(x, z) + size * 0.45, z, size, { squash: 0.78, light: 0.36 + random() * 0.1, hasCore: false })
      solids.push({ x, z, radius: size * 0.55 })
    }
  }
  // Ivy trailing from a few of the trees round the edge.
  trees.slice(ringStart, ringStart + ringCount).forEach((tree, index) => {
    if (index % 3 || Math.hypot(tree.x, tree.z) > EDGE + 5) return
    const angle = Math.atan2(-tree.z, -tree.x) + (random() - 0.5)
    vines.push({ x: tree.x + Math.cos(angle) * tree.scale * 1.3, y: groundAt(tree.x, tree.z) + tree.height * 5.9 - tree.scale * 1.1, z: tree.z + Math.sin(angle) * tree.scale * 1.3, size: 0.9 + random() * 1.1 })
  })

  // --- The banks between the shelves ---------------------------------------------------
  // Every steep face gets stones bedded in it, ivy and ferns hanging over its lip and more ferns at its foot,
  // so that a bank reads as a bank from above and below.
  const GRID = isHigh ? 1.5 : 2.5
  for (let gridX = -EDGE - 3; gridX <= EDGE + 3; gridX += GRID) for (let gridZ = -EDGE - 3; gridZ <= EDGE + 3; gridZ += GRID) {
    const x = gridX + (random() - 0.5) * GRID
    const z = gridZ + (random() - 0.5) * GRID
    if (Math.hypot(x, z) > EDGE + 4) continue
    const riseX = groundAt(x + 0.5, z) - groundAt(x - 0.5, z)
    const riseZ = groundAt(x, z + 0.5) - groundAt(x, z - 0.5)
    const slope = Math.hypot(riseX, riseZ)
    if (slope < 1.1 || pathAt(x, z) > 0.05 || nearBridge(x, z, 1.5) || Math.hypot(x - WATERFALL.x, z - fall.lip) < 4.5) continue
    const upX = riseX / slope
    const upZ = riseZ / slope
    const choice = random()
    if (choice < 0.42) {
      const size = 0.35 + random() * 0.5
      rock(x, groundAt(x, z) - size * 0.15, z, size, { tone: [STONE, '#7d7868', MOSS_STONE, '#857a66'][Math.floor(random() * 4)], squash: 0.7 + random() * 0.3 })
    }
    // Walk up to the lip, and down to the foot.
    let lip = 0
    while (lip < 7 && slopeAt(x + upX * lip * 0.4, z + upZ * lip * 0.4) > 0.6) lip += 1
    const lipX = x + upX * lip * 0.4
    const lipZ = z + upZ * lip * 0.4
    if (lip < 7 && pathAt(lipX, lipZ) < 0.05) {
      if (choice > 0.3 && choice < 0.62) vines.push({ x: lipX - upX * 0.45, y: groundAt(lipX, lipZ) + 0.1, z: lipZ - upZ * 0.45, size: 0.6 + random() * 0.5 })
      else if (choice > 0.8) fronds.push({ x: lipX - upX * 0.1, z: lipZ - upZ * 0.1, size: 0.6 + random() * 0.5 })
    }
    let foot = 0
    while (foot < 7 && slopeAt(x - upX * foot * 0.4, z - upZ * foot * 0.4) > 0.6) foot += 1
    const footX = x - upX * (foot * 0.4 + 0.3)
    const footZ = z - upZ * (foot * 0.4 + 0.3)
    if (foot < 7 && pathAt(footX, footZ) < 0.05 && Math.hypot(footX - POND.x, footZ - POND.z) > POND.radius) {
      if (choice < 0.22) fronds.push({ x: footX, z: footZ, size: 0.8 + random() * 0.6 })
      else if (choice > 0.62 && choice < 0.8) rock(footX, groundAt(footX, footZ) + 0.05, footZ, 0.2 + random() * 0.22, { tone: STONE })
    }
  }

  // --- One mesh for each kind of living thing ----------------------------------------
  const detail = createDetail()
  const foliage = createFoliage()
  const dummy = new Object3D()
  const tint = new Color()

  const trunkBuilder = new ShapeBuilder()
  trunkBuilder.add(trunkShape(0.46, 6, 0.95, isHigh ? 10 : 7, isHigh ? 7 : 4, 0.2, 0.14), '#ffffff', { mottle: 0.03, shade: (up) => (0.62 + Math.min(up * 5, 1) * 0.38) * (1 - Math.max(0, up - 0.6) * 0.6) })
  for (const [angle, height, reach] of [[0.4, 3.9, 1.5], [2.6, 4.4, 1.3], [4.5, 3.5, 1.2]]) {
    trunkBuilder.add(limb([[0, height, 0], [Math.cos(angle) * reach * 0.5, height + 0.9, Math.sin(angle) * reach * 0.5], [Math.cos(angle) * reach, height + 1.9, Math.sin(angle) * reach]], 0.13, 0.04, 5, 3), '#ffffff', { mottle: 0.03, shade: () => 0.8 })
  }
  const trunks = new InstancedMesh(trunkBuilder.build(), detail.apply(new MeshLambertMaterial({ vertexColors: true }), GRAIN.bark), trees.length)
  trees.forEach(({ x, z, scale, height, lean, bark }, index) => {
    dummy.position.set(x, groundAt(x, z) - 0.15 - scale * 0.1, z)
    dummy.rotation.set((random() - 0.5) * lean, random() * 6.28, (random() - 0.5) * lean)
    dummy.scale.set(scale, height, scale)
    dummy.updateMatrix()
    trunks.setMatrixAt(index, dummy.matrix)
    if (scale < 4 && Math.hypot(x, z) < EDGE + 4) casters.add(new CylinderGeometry(0.2 * scale, 0.5 * scale, 6 * height, 6, 1, true), '#000000', { at: [x, dummy.position.y + 3 * height, z] })
    trunks.setColorAt(index, tint.set(bark).offsetHSL((random() - 0.5) * 0.02, 0, (random() - 0.5) * 0.09))
  })

  const clumpShape = createClumpShape(isHigh ? 24 : 9, 5)
  clumpShape.setAttribute('aTile', new InstancedBufferAttribute(Float32Array.from(clumps, (clump) => clump.tile), 1))
  const leaves = new InstancedMesh(clumpShape, foliage.material(true, 0.07), clumps.length)
  const cores = new InstancedMesh(createCoreShape(), new MeshLambertMaterial({ vertexColors: true }), clumps.filter((clump) => clump.hasCore).length)
  let coreIndex = 0
  clumps.forEach((clump, index) => {
    dummy.position.set(clump.x, clump.y, clump.z)
    dummy.rotation.set((random() - 0.5) * 0.5, random() * 6.28, (random() - 0.5) * 0.5)
    dummy.scale.set(clump.size, clump.size * clump.squash, clump.size)
    dummy.updateMatrix()
    leaves.setMatrixAt(index, dummy.matrix)
    leaves.setColorAt(index, tint.setHSL(clump.hue, clump.richness, clump.light))
    if (!clump.hasCore) return
    cores.setMatrixAt(coreIndex, dummy.matrix)
    cores.setColorAt(coreIndex++, tint.setHSL(clump.hue + 0.02, clump.richness * 0.9, clump.light * 0.34))
  })

  // Ferns: the ones chosen for the banks, then more wherever it is damp and shady.
  const fernCount = isHigh ? 520 : 150
  for (let attempts = 0; fronds.length < fernCount && attempts < 20000; attempts++) {
    const where = attempts % 4
    const angle = random() * Math.PI * 2
    const reach = where === 0 ? EDGE - 4.5 + random() * 8 : Math.sqrt(random()) * EDGE
    let x = Math.cos(angle) * reach
    let z = Math.sin(angle) * reach
    if (where === 1) { x = 2 + (random() - 0.5) * 17; z = -13 + (random() - 0.5) * 17 }
    if (where === 2) { const [floorX, floorZ] = RAVINE_FLOOR[attempts % RAVINE_FLOOR.length]; x = floorX + (random() - 0.5) * 7; z = floorZ + (random() - 0.5) * 7 }
    if (!isFree(x, z, 0.45) || slopeAt(x, z) > 0.9 || (z > 52 && Math.abs(x) < 3.2) || (isMeadow(x, z) && random() < 0.85)) continue
    fronds.push({ x, z, size: 0.65 + random() * 0.85 })
  }
  const ferns = new InstancedMesh(createFernShape(9), foliage.material(false, 0.05), Math.min(fronds.length, fernCount))
  fronds.slice(0, fernCount).forEach((frond, index) => {
    dummy.position.set(frond.x, groundAt(frond.x, frond.z) - 0.03, frond.z)
    dummy.rotation.set(0, random() * 6.28, 0)
    dummy.scale.setScalar(frond.size)
    dummy.updateMatrix()
    ferns.setMatrixAt(index, dummy.matrix)
    ferns.setColorAt(index, tint.setHSL(0.25 + random() * 0.07, 0.55, 0.4 + random() * 0.14))
  })

  const ivy = new InstancedMesh(createVineShape(), foliage.material(false, 0.045), vines.length)
  vines.forEach((vine, index) => {
    dummy.position.set(vine.x, vine.y, vine.z)
    dummy.rotation.set(0, random() * 6.28, 0)
    dummy.scale.set(vine.size, vine.size * (0.85 + random() * 0.4), vine.size)
    dummy.updateMatrix()
    ivy.setMatrixAt(index, dummy.matrix)
    ivy.setColorAt(index, tint.setHSL(0.26 + random() * 0.06, 0.5, 0.42 + random() * 0.1))
  })

  // Stones: one rough boulder, turned and squashed a different way each time.
  const boulder = smooth(reshape(new IcosahedronGeometry(1, isHigh ? 1 : 0), (point) => {
    const bulge = 1 + Math.sin(point.x * 3.1 + point.y * 1.7) * 0.13 + Math.sin(point.z * 4.3 - point.y * 2.2) * 0.1
    point.multiplyScalar(bulge)
    point.y = Math.max(point.y, -0.55)
  }))
  const boulderHeights = boulder.getAttribute('position')
  // Paler on top, where the light and the lichen are.
  boulder.setAttribute('color', new BufferAttribute(Float32Array.from({ length: boulderHeights.count * 3 }, (_, index) => 0.72 + 0.34 * Math.max(0, boulderHeights.getY(Math.floor(index / 3)))), 3))
  const stones = new InstancedMesh(boulder, detail.apply(new MeshLambertMaterial({ vertexColors: true }), GRAIN.brush, 1.5), rocks.length)
  rocks.forEach((stone, index) => {
    dummy.position.set(stone.x, stone.y, stone.z)
    dummy.rotation.set((random() - 0.5) * 0.7, random() * 6.28, (random() - 0.5) * 0.7)
    dummy.scale.set(stone.size * (0.9 + random() * 0.35), stone.size * stone.squash, stone.size * (0.9 + random() * 0.35))
    dummy.updateMatrix()
    stones.setMatrixAt(index, dummy.matrix)
    stones.setColorAt(index, tint.set(stone.tone).offsetHSL((random() - 0.5) * 0.02, 0, (random() - 0.5) * 0.08))
  })

  trunks.castShadow = isHigh
  cores.castShadow = true
  stones.castShadow = isHigh
  const shade = new Mesh(casters.build(), new MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
  shade.castShadow = true
  // Crowns throw dappled shade rather than the outline of a ball: their shadow is full of gaps, lined up
  // along the light so that the same gaps run through every crown above a spot.
  const dapple = new MeshDepthMaterial()
  dapple.onBeforeCompile = (shader) => {
    shader.uniforms.uTowardsLight = { value: towardsSun }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTowardsLight;\nvarying vec3 vDapple;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 dapplePlace = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        vec3 dappleNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vDapple = vec3(dapplePlace.xz - uTowardsLight.xz * (dapplePlace.y / uTowardsLight.y), abs(dot(dappleNormal, uTowardsLight)));`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDapple;')
      .replace('#include <clipping_planes_fragment>', `
        float gaps = sin(vDapple.x * 3.1 + sin(vDapple.y * 2.3) * 1.3) * sin(vDapple.y * 2.7 + sin(vDapple.x * 1.9) * 1.3)
          + 0.4 * sin(vDapple.x * 7.3 + vDapple.y * 5.1) * sin(vDapple.y * 8.2 - vDapple.x * 3.4);
        // The rim of each crown is more gap than leaf, which breaks up its outline.
        if (gaps > mix(-0.35, 0.3, smoothstep(0.1, 0.65, vDapple.z))) discard;`)
  }
  cores.customDepthMaterial = dapple
  for (const mesh of [trunks, leaves, cores, ferns, ivy, stones]) {
    mesh.receiveShadow = true
    mesh.frustumCulled = false
  }

  const beams = createBeams(groundAt, towardsSun)
  const drifters = createDrifters(groundAt, smokes, isHigh ? 110 : 50, mists)
  const backdrop = createBackdrop()
  const material = detail.apply(new MeshLambertMaterial({ vertexColors: true }))
  const glowMaterial = new MeshLambertMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.2 })
  // Glow in each shape's own colour rather than plain white.
  glowMaterial.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;')
  }
  const beamColor = beams.material.uniforms.uColor.value as Color
  const sunbeam = new Color('#fff1b8')
  const moonbeam = new Color('#9fc0ff')
  const depths = { day: new Color('#2c5a30'), night: new Color('#01060c') }

  return {
    solids, lamps,
    objects: [...chunks.build(material, isHigh), ...glows.build(glowMaterial, false), trunks, leaves, cores, ferns, ivy, stones, fall.mesh, beams, drifters, backdrop.mesh, ...(isHigh ? [] : [shade]), ...models],
    /** The paint for everything gathered in the shapes this was given. */
    material,
    /** Gives the land its painted surface, with bare rock wherever it is steep. */
    paintLand: detail.applyLand,
    /**
     * `night` runs from 0 at noon to 1 at midnight; `pace` slows the wind for people who prefer less motion;
     * `calm` is 1 while words lie over the left of the picture.
     */
    update(elapsed: number, night: number, pace: number, viewHeight: number, haze: Color, calm = 0) {
      beams.material.uniforms.uCalm.value += (calm - beams.material.uniforms.uCalm.value) * 0.06
      foliage.uniforms.uTime.value = elapsed
      foliage.uniforms.uSway.value = pace
      beams.material.uniforms.uTime.value = elapsed * pace
      beams.material.uniforms.uStrength.value = mix(0.062, 0.045, night)
      beamColor.lerpColors(sunbeam, moonbeam, night)
      drifters.material.uniforms.uTime.value = elapsed * pace
      drifters.material.uniforms.uNight.value = night
      drifters.material.uniforms.uSize.value = viewHeight
      drifters.material.uniforms.uLeaves.value = pace < 1 ? 0 : 1
      fall.uniforms.uTime.value = elapsed * pace
      fall.uniforms.uNight.value = night
      fall.uniforms.uSky.value.copy(haze)
      backdrop.uniforms.uHaze.value.copy(haze)
      backdrop.uniforms.uDeep.value.lerpColors(depths.day, depths.night, night)
      glowMaterial.emissiveIntensity = 0.1 + night * (0.95 + Math.sin(elapsed * 2.3) * 0.05 * pace)
    },
    /** Frees what the scene cannot find by itself: textures that live in shader settings. */
    dispose() {
      detail.texture.dispose()
      backdrop.uniforms.uTreeline.value.dispose()
    },
  }
}
