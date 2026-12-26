import { clamp, mix, smoothstep } from '../../core/math'
import { createNoise2D } from '../../core/noise'

/** The map: where everything stands and how the land rises. No rendering, so it can be tested. */
export type PlaceId = 'gate' | 'plaza' | 'home' | 'studio' | 'school' | 'shop' | 'lodge' | 'tree' | 'workshop' | 'lookout'

export interface Place { id: PlaceId; name: string; caption: string; x: number; z: number; /** How close counts as being there. */ reach: number }

export const PLACES: readonly Place[] = [
  { id: 'gate', name: 'Winnie’s Woods', caption: 'The life and work of Josh Lavallee', x: 0, z: 46, reach: 9 },
  { id: 'plaza', name: 'The Crossroads', caption: 'Places to find Josh', x: 0, z: 12, reach: 9 },
  { id: 'studio', name: 'Yoshigrams Studio', caption: 'Photography, 2012 – 2020', x: -29, z: 34, reach: 10 },
  { id: 'school', name: 'The Schoolhouse', caption: 'RRC Polytech, 2018 – 2021', x: -41, z: 6, reach: 9 },
  { id: 'shop', name: 'Bold Commerce', caption: 'Software Developer, 2020 – 2022', x: -27, z: -21, reach: 9 },
  { id: 'lodge', name: 'Skip Lodge', caption: 'Three roles, 2022 – 2026', x: 26, z: -19, reach: 9 },
  { id: 'tree', name: 'The Great Tree', caption: 'Mission Tech Lead, today', x: 0, z: -43, reach: 11 },
  { id: 'lookout', name: 'The Lookout', caption: 'The whole village, from above', x: 34, z: -38, reach: 6 },
  { id: 'workshop', name: 'The Workshop', caption: 'Experiments to play with', x: 41, z: 6, reach: 9 },
  { id: 'home', name: 'Josh & Winnie’s House', caption: 'Someone left the porch light on', x: 27, z: 33, reach: 9 },
]

export interface House { place: PlaceId; x: number; z: number; /** Height of the ground it stands on. */ level: number; radius: number; height: number; facing: number; accent: string }

export const HOUSES: readonly House[] = [
  { place: 'studio', x: -30, z: 34, level: 3.6, radius: 2.7, height: 3.9, facing: 1.75, accent: '#c65a8a' },
  { place: 'school', x: -42.6, z: 6, level: 5, radius: 3, height: 4.6, facing: Math.PI / 2, accent: '#b8293d' },
  { place: 'shop', x: -27.6, z: -22, level: 8, radius: 2.8, height: 4, facing: 0.65, accent: '#3f6fd1' },
  { place: 'lodge', x: 27.4, z: -20, level: 8.6, radius: 3.3, height: 5.2, facing: -0.85, accent: '#f08019' },
  { place: 'workshop', x: 42.6, z: 6, level: 4.2, radius: 2.8, height: 3.8, facing: -Math.PI / 2, accent: '#7b5bd6' },
  { place: 'home', x: 28, z: 34, level: 2.6, radius: 3, height: 4.4, facing: -2.3, accent: '#4f9d8c' },
]

export const GREAT_TREE = { x: 0, z: -44, radius: 3, level: 14 }
export const LOOKOUT = { x: 34, z: -38, radius: 3.4, level: 16.4 }
export const PLAZA = { x: 0, z: 12, radius: 5, level: 1.2 }
export const POND = { x: -17, z: 10, radius: 8 }
export const POND_LEVEL = 0.9
/** Water drops from the high ground into the north side of the pond. The top is the lip, the bottom is the water. */
export const isOverPond = (x: number, z: number) => Math.hypot(x - POND.x, z - POND.z) < POND.radius + 0.6
export const WATERFALL = { x: -17, z: 0.6, width: 3, top: 6.6, facing: 0 }
export const START = { x: 0, z: 50, heading: Math.PI }
/** Nobody walks further from the middle than this: the forest is too thick. */
export const EDGE = 58
/** Metres across the whole square of ground, forest and all. */
export const LAND_SIZE = 164

export interface Bridge { id: 'pond' | 'ravine'; from: Spot; to: Spot; halfWidth: number; /** How far the middle rises, or sags when negative. */ arch: number }
/** A point on the map with its height. */
export type Spot = readonly [x: number, z: number, height: number]

export const BRIDGES: readonly Bridge[] = [
  { id: 'pond', from: [-7.6, 10, 1], to: [-26.4, 10, 1], halfWidth: 1.1, arch: 1.1 },
  { id: 'ravine', from: [-19.4, -27.4, 9.7], to: [-6.6, -34, 11.7], halfWidth: 0.95, arch: -0.9 },
]

/** Trodden ways, with the height of the ground along them. They climb gently where the land beside them is a cliff. */
export const PATHS: readonly (readonly Spot[])[] = [
  [[0, 57, 0], [0.8, 46, 0], [-1, 34, 0.3], [1, 22, 0.8], [0, 12, 1.2]],
  [[0, 12, 1.2], [-7.6, 10, 1]],
  [[-26.4, 10, 1], [-32, 9.4, 2.6], [-39, 6.4, 5]],
  [[-1, 34, 0.3], [-10, 37, 1.1], [-18, 36, 2.4], [-26, 33.4, 3.6]],
  [[-25.6, 32, 3.6], [-31, 24, 3.8], [-37, 14, 4.4], [-38.6, 7, 5]],
  [[-38.6, 5, 5], [-39.4, -5, 5.8], [-36, -14, 7.2], [-29, -16.6, 8], [-24.6, -18, 8]],
  [[-24.6, -18, 8], [-21, -23, 9], [-19.4, -27.4, 9.7]],
  [[-6.6, -34, 11.7], [-3, -35.4, 12.5], [0, -37.6, 13.6]],
  [[0, 12, 1.2], [-3, 4, 1.7], [-6, -5, 2.8], [-10, -12, 4.2], [-17, -15.4, 6.3], [-24.6, -18, 8]],
  [[0, 12, 1.2], [4, 4, 1.7], [10, -3, 3.4], [17, -8, 5.5], [21, -13, 7.4], [24.4, -17, 8.6]],
  [[21, -13, 7.4], [15.6, -21, 9.4], [11, -28, 11.2], [5, -33.6, 12.6], [0, -37.6, 13.6]],
  [[24.4, -17, 8.6], [31.6, -13, 8.9], [39, -17, 10.3], [43, -26, 12.8], [40, -34, 15], [34, -38, 16.4]],
  [[0, 12, 1.2], [12, 12.6, 1.5], [24, 10, 2.8], [39, 6.4, 4.2]],
  [[1, 22, 0.8], [10, 27, 1.3], [24.6, 31, 2.6]],
  [[24.6, 30, 2.6], [31, 21, 3.1], [36, 11, 4], [38.6, 7, 4.2]],
]

/** Lie of the land between the places: hills, hollows and the high ground at the back. */
const HILLS: readonly Spot[] = [
  ...HOUSES.map((house): Spot => [house.x, house.z, house.level]),
  [GREAT_TREE.x, GREAT_TREE.z, GREAT_TREE.level], [LOOKOUT.x, LOOKOUT.z, LOOKOUT.level + 0.4], [PLAZA.x, PLAZA.z, PLAZA.level],
  [0, 48, 0], [0, 32, 0.3], [-14, 48, 2.4], [15, 47, 3], [14, 38, 0.8], [-13, 26, 0.8], [14, 20, 1],
  [-17, -5, 7.2], [-24, -4, 7.4], [-10, -4, 5], [-30, 1, 4.4], [2, -12, 3.2], [2, -22, 5], [22, 0, 5.4], [31, -3, 7.2],
  [14, -36, 13], [-26, -38, 12.6], [-44, -18, 9.6], [46, -8, 8.6], [47, 24, 6.4], [-46, 24, 7],
]

/** The deep cut between the shop's hill and the Great Tree's. Its mouth opens to the south, so nobody is ever stuck in it. */
const RAVINE: readonly Spot[] = [[-15, -44, 7], [-13, -31, 5], [-9, -20, 4.2], [-9, -13, 4]]

/** Distance to a line of points, and the height of the line at its nearest spot. */
function nearestOn(line: readonly Spot[], x: number, z: number) {
  let distance = Infinity
  let height = 0
  for (let index = 1; index < line.length; index++) {
    const [startX, startZ, startHeight] = line[index - 1]
    const alongX = line[index][0] - startX
    const alongZ = line[index][1] - startZ
    const amount = clamp(((x - startX) * alongX + (z - startZ) * alongZ) / (alongX * alongX + alongZ * alongZ), 0, 1)
    const gap = Math.hypot(x - startX - alongX * amount, z - startZ - alongZ * amount)
    if (gap < distance) { distance = gap; height = mix(startHeight, line[index][2], amount) }
  }
  return { distance, height }
}

const wobble = createNoise2D(77)
const land = createNoise2D(19)

/** 1 on a trodden path, 0 in the grass. */
export function pathAt(x: number, z: number) {
  let nearest = Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.radius + 0.6
  nearest = Math.min(nearest, Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) - LOOKOUT.radius + 1.4)
  for (const path of PATHS) nearest = Math.min(nearest, nearestOn(path, x, z).distance)
  for (const house of HOUSES) nearest = Math.min(nearest, Math.hypot(x - house.x, z - house.z) - house.radius - 0.3)
  return 1 - smoothstep(0.75, 1.5, nearest + wobble(x * 0.55, z * 0.55) * 0.4)
}

const TERRACE = 2.2

/** Hills cut into steps: broad, nearly level shelves with steep banks between them. */
function hillHeight(x: number, z: number) {
  let total = 0
  let weights = 0
  for (const [hillX, hillZ, height] of HILLS) {
    const weight = 1 / ((x - hillX) ** 2 + (z - hillZ) ** 2 + 14) ** 1.7
    total += height * weight
    weights += weight
  }
  const height = total / weights + land(x * 0.06, z * 0.06) * 1.1
  const step = Math.floor(height / TERRACE)
  const within = height / TERRACE - step
  return (step + within * 0.22 + smoothstep(0.56, 0.86, within) * 0.78) * TERRACE + land(x * 0.15 + 7, z * 0.15) * 0.16
}

/** Height of the bare ground. */
export function landHeight(x: number, z: number) {
  let height = hillHeight(x, z)
  const fromFall = Math.hypot((x - WATERFALL.x) / 1.6, z - WATERFALL.z + 3.4)
  height = mix(WATERFALL.top + 0.2, height, smoothstep(2.6, 5, fromFall))

  const ravine = nearestOn(RAVINE, x, z)
  height = mix(Math.min(height, ravine.height), height, smoothstep(2, 4.6, ravine.distance + wobble(x * 0.3, z * 0.3) * 0.5))

  const fromPond = Math.hypot(x - POND.x, z - POND.z)
  height = mix(POND_LEVEL, height, smoothstep(POND.radius, POND.radius + 2.2, fromPond))

  // Buildings and clearings stand on level ground, and paths cut or bank their way between the shelves.
  let blended = 0
  let weights = 0
  let nearest = Infinity
  const settle = (distance: number, level: number) => {
    if (distance > 6) return
    const weight = 1 / (Math.max(distance, 0) ** 2 + 0.6) ** 2
    blended += level * weight
    weights += weight
    nearest = Math.min(nearest, distance)
  }
  for (const house of HOUSES) settle(Math.hypot(x - house.x, z - house.z) - house.radius - 1.4, house.level)
  settle(Math.hypot(x - GREAT_TREE.x, z - GREAT_TREE.z) - GREAT_TREE.radius - 3.4, GREAT_TREE.level)
  settle(Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.radius - 1.4, PLAZA.level)
  settle(Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) - LOOKOUT.radius, LOOKOUT.level)
  for (const path of PATHS) {
    const { distance, height: level } = nearestOn(path, x, z)
    settle(distance - 1.7, level)
  }
  if (weights > 0) height = mix(blended / weights, height, smoothstep(0, 2.6, nearest))

  // Banks never poke up through a bridge.
  for (const bridge of BRIDGES) {
    const { along, aside } = alongBridge(bridge, x, z)
    if (along > 0 && along < 1 && Math.abs(aside) < bridge.halfWidth + 0.8) height = Math.min(height, deckHeight(bridge, along) - 0.06 - 0.3 * smoothstep(0, 0.08, Math.min(along, 1 - along)))
  }
  height -= 1.25 * (1 - smoothstep(POND.radius * 0.5, POND.radius, fromPond))
  const cliff = smoothstep(0, 9, Math.hypot(x, z) - EDGE - wobble(x * 0.09, z * 0.09) * 1.6)
  return height + cliff * (9 + land(x * 0.2, z * 0.2) * 1.5)
}

/** Where a point falls on a bridge: 0 to 1 along it, and metres to the side. */
export function alongBridge({ from, to }: Bridge, x: number, z: number) {
  const lengthX = to[0] - from[0]
  const lengthZ = to[1] - from[1]
  const length = Math.hypot(lengthX, lengthZ)
  return { along: ((x - from[0]) * lengthX + (z - from[1]) * lengthZ) / length ** 2, aside: ((x - from[0]) * -lengthZ + (z - from[1]) * lengthX) / length, length }
}

export const deckHeight = (bridge: Bridge, along: number) => mix(bridge.from[2], bridge.to[2], along) + 0.06 + Math.sin(along * Math.PI) * bridge.arch

/** The bridge deck over a point, or null where there is none. */
export function bridgeAt(x: number, z: number) {
  for (const bridge of BRIDGES) {
    const { along, aside } = alongBridge(bridge, x, z)
    if (along >= 0 && along <= 1 && Math.abs(aside) <= bridge.halfWidth) return { bridge, along, aside, height: deckHeight(bridge, along) }
  }
  return null
}
