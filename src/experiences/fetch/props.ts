import { BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, Euler, IcosahedronGeometry, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, createRandom, mix, smoothstep } from '../../core/math'
import { createNoise2D } from '../../core/noise'
import { createRockGeometry } from '../shared/rocks'
import type { BiomeId } from './biomes'

type Triple = readonly [number, number, number]
interface Paint {
  at?: Triple
  turn?: Triple
  scale?: Triple | number
  matrix?: Matrix4
  /** Hard facets, for stone and crystal. */
  flat?: boolean
  /** Brightness at a point, after it is placed. */
  shade?: (point: Vector3, normal: Vector3) => number
  /** A second colour where the surface faces up, and how steeply it must face up to take it. */
  top?: readonly [string, number]
  /** How strongly it gives off its own light, 0 to 1, as a value or by place. */
  glow?: number | ((point: Vector3) => number)
  /** The colour it glows, where that differs from its own. */
  ember?: string
}

export interface Prop {
  geometry: BufferGeometry
  sways?: boolean
  /** How far its own light reaches over the ground, in metres. */
  light?: number
}
/** Something scattered round the field. */
export interface Kind extends Prop {
  count: number
  /** Nearest and furthest distance from the middle of the field. */
  ring: readonly [number, number]
  spacing: number
  scale: readonly [number, number]
  /** Size of what the dog and toys bump into, at scale 1. A height of 0 makes it a ball; a radius of 0 lets everything through. */
  radius: number
  height: number
  tilt: number
  /** Small enough to stand in the throwing lane. */
  inLane?: boolean
  /** How much the brightness varies from one to the next. */
  tint: number
  sink?: number
  /** Fixed places, in place of scattering. */
  spots?: readonly { x: number; z: number; heading: number }[]
}
/** One large thing with a place of its own. */
export interface Landmark extends Prop {
  x: number
  z: number
  heading: number
  colliders: readonly { x: number; z: number; radius: number; height: number }[]
  /** A part that turns in the wind, about its own z axis. */
  spinner?: { geometry: BufferGeometry; at: Triple; speed: number }
}
export interface Kit { kinds: Kind[]; landmarks: Landmark[] }

const noise = createNoise2D(8)
const UP = new Vector3(0, 1, 0)
const point = new Vector3()
const normal = new Vector3()
const paint = new Color()
const topPaint = new Color()
const emberPaint = new Color()

/** Places and colours one shape, ready to be joined with others. */
function piece(source: BufferGeometry, color: string, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, matrix, flat = false, shade, top, glow = 0, ember }: Paint = {}) {
  for (const name of Object.keys(source.attributes)) if (name !== 'position' && name !== 'normal') source.deleteAttribute(name)
  const geometry = source.index ? source.toNonIndexed() : source
  if (geometry !== source) source.dispose()
  const size: Triple = typeof scale === 'number' ? [scale, scale, scale] : scale
  geometry.applyMatrix4(matrix ?? new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...size)))
  if (flat || !geometry.getAttribute('normal')) geometry.computeVertexNormals()
  const positions = geometry.getAttribute('position')
  const normals = geometry.getAttribute('normal')
  const colors = new Float32Array(positions.count * 3)
  const glows = new Float32Array(positions.count)
  paint.set(color)
  if (top) topPaint.set(top[0])
  if (ember) emberPaint.set(ember)
  for (let index = 0; index < positions.count; index++) {
    point.fromBufferAttribute(positions, index)
    normal.fromBufferAttribute(normals, index)
    const light = shade ? shade(point, normal) : 1
    const lift = top ? smoothstep(top[1] - 0.15, top[1] + 0.15, normal.y) : 0
    colors[index * 3] = mix(paint.r, topPaint.r, lift) * light
    colors[index * 3 + 1] = mix(paint.g, topPaint.g, lift) * light
    colors[index * 3 + 2] = mix(paint.b, topPaint.b, lift) * light
    const lit = typeof glow === 'number' ? glow : glow(point)
    glows[index] = lit
    if (ember) {
      colors[index * 3] = mix(colors[index * 3], emberPaint.r, lit)
      colors[index * 3 + 1] = mix(colors[index * 3 + 1], emberPaint.g, lit)
      colors[index * 3 + 2] = mix(colors[index * 3 + 2], emberPaint.b, lit)
    }
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.setAttribute('glow', new BufferAttribute(glows, 1))
  return geometry
}

function join(pieces: BufferGeometry[]) {
  const joined = mergeGeometries(pieces)
  pieces.forEach((part) => part.dispose())
  return joined
}

/** A lumpy ball, for leaves and blossom. */
function blob(radius: number, detail: number, seed: number, bump = 0.16) {
  const source = new IcosahedronGeometry(radius, detail)
  source.deleteAttribute('uv')
  source.deleteAttribute('normal')
  const geometry = mergeVertices(source)
  source.dispose()
  const positions = geometry.getAttribute('position')
  for (let index = 0; index < positions.count; index++) {
    point.fromBufferAttribute(positions, index)
    point.multiplyScalar(1 + noise((point.x / radius) * 1.9 + seed * 5.1, (point.y / radius) * 1.9 + (point.z / radius) * 1.4 + seed) * bump)
    positions.setXYZ(index, point.x, point.y, point.z)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** A tapered branch between two points. */
function limb(from: Triple, to: Triple, radiusFrom: number, radiusTo: number, color: string, extra: Paint = {}, sides = 7) {
  const start = new Vector3(...from)
  const along = new Vector3(...to).sub(start)
  const length = along.length()
  const matrix = new Matrix4().compose(start, new Quaternion().setFromUnitVectors(UP, along.normalize()), new Vector3(1, 1, 1))
  return piece(new CylinderGeometry(radiusTo, radiusFrom, length, sides, 1).translate(0, length / 2, 0), color, { ...extra, matrix })
}

function reshape(geometry: BufferGeometry, move: (place: Vector3) => void) {
  const positions = geometry.getAttribute('position')
  for (let index = 0; index < positions.count; index++) {
    move(point.fromBufferAttribute(positions, index))
    positions.setXYZ(index, point.x, point.y, point.z)
  }
  return geometry
}

/** Darker underneath and inside: shade baked in, so leaves need no extra light. */
const under = (low: number, high: number, darkest = 0.5) => (place: Vector3) => mix(darkest, 1.08, clamp((place.y - low) / (high - low), 0, 1))

function broadleaf(detail: number, leaves: readonly string[], bark: string, spread = 1): Prop {
  const crown = [[0, 3.4, 0, 1.3], [0.9, 2.85, 0.3, 0.9], [-0.8, 2.95, 0.35, 0.95], [0.1, 2.8, -0.9, 0.9], [0.15, 4.2, 0.1, 0.85], [-0.35, 3.2, -0.5, 0.8]]
  return {
    sways: true,
    geometry: join([
      limb([0, -0.2, 0], [0.03, 0.5, 0], 0.44, 0.25, bark),
      limb([0.03, 0.5, 0], [0.14, 1.8, 0], 0.25, 0.19, bark),
      limb([0.14, 1.8, 0], [0.02, 3.1, 0.05], 0.19, 0.1, bark),
      limb([0.12, 1.7, 0], [0.85 * spread, 2.6, 0.3], 0.1, 0.05, bark, {}, 5),
      limb([0.12, 1.8, 0], [-0.75 * spread, 2.7, 0.35], 0.1, 0.05, bark, {}, 5),
      ...crown.map(([x, y, z, radius], index) => piece(blob(radius, detail, index + spread), leaves[index % leaves.length], {
        at: [x * spread, y - (spread - 1) * 0.7 * (y - 2.8), z * spread], scale: [spread, 0.88, spread], shade: under(2.1, 4.4),
      })),
    ]),
  }
}

function birch(detail: number): Prop {
  const bands = (place: Vector3) => (noise(place.y * 3.1, Math.atan2(place.z, place.x) * 0.6) > 0.42 ? 0.3 : 1)
  return {
    sways: true,
    geometry: join([
      limb([0, -0.2, 0], [0.06, 2.6, 0], 0.15, 0.1, '#ecebe2', { shade: bands }),
      limb([0.06, 2.6, 0], [-0.04, 5.2, 0.04], 0.1, 0.04, '#ecebe2', { shade: bands }),
      ...[[0.1, 3.3, 0.2, 0.75], [-0.3, 4.1, -0.15, 0.8], [0.25, 4.9, 0, 0.7], [-0.05, 5.7, 0.1, 0.55], [0.5, 4.0, -0.4, 0.55]].map(([x, y, z, radius], index) =>
        piece(blob(radius, detail, index + 20, 0.2), index % 2 ? '#a9d65a' : '#8cc84a', { at: [x, y, z], scale: [1, 1.15, 1], shade: under(2.8, 6) })),
    ]),
  }
}

function bush(detail: number, leaves: readonly string[], dots?: string): Prop {
  const random = createRandom(14)
  const parts = [[0, 0.42, 0, 0.62], [0.5, 0.3, 0.15, 0.45], [-0.45, 0.32, -0.2, 0.5]].map(([x, y, z, radius], index) =>
    piece(blob(radius, detail, index + 40, 0.2), leaves[index % leaves.length], { at: [x, y, z], scale: [1, 0.82, 1], shade: under(0, 0.9, 0.55) }))
  if (dots) for (let index = 0; index < 16; index++) {
    const turn = random() * 6.28
    const lift = 0.25 + random() * 0.6
    const reach = 0.72 * Math.sqrt(Math.max(0.05, 1 - (lift / 1.05) ** 2))
    parts.push(piece(new IcosahedronGeometry(0.075, 0), dots, { at: [Math.cos(turn) * reach, lift, Math.sin(turn) * reach], shade: () => 0.9 + random() * 0.3 }))
  }
  return { sways: true, geometry: join(parts) }
}

function rock(seed: number, color: string, top?: readonly [string, number], glow?: (place: Vector3) => number, ember?: string): Prop {
  return { geometry: piece(createRockGeometry(seed, 2), color, { top, glow, ember, shade: (place) => 0.8 + noise(place.x * 2 + seed, place.z * 2 + place.y) * 0.22 }) }
}

function standingStones(): Landmark {
  const random = createRandom(7)
  const parts: BufferGeometry[] = []
  const colliders: Landmark['colliders'][number][] = []
  const stones = 7
  for (let stone = 0; stone < stones; stone++) {
    const turn = (stone / stones) * Math.PI * 2 + 0.2
    const height = stone < 2 ? 4.2 : 2.8 + random() * 1.8
    const x = Math.sin(turn) * 3.5
    const z = Math.cos(turn) * 3.5
    const slab = reshape(new BoxGeometry(1.25, height, 0.65, 2, 3, 1), (place) => {
      const rise = place.y / height + 0.5
      place.x *= 1 - rise * 0.28 + noise(place.y * 2 + stone, stone) * 0.1
      place.z *= 1 - rise * 0.2
      place.y += height / 2 - 0.3 + noise(place.x * 3, stone * 3.1) * 0.18 * rise
    })
    parts.push(piece(slab, stone % 2 ? '#b3b6ba' : '#a3a7ad', { at: [x, 0, z], turn: [(random() - 0.5) * 0.14, turn, (random() - 0.5) * 0.14], flat: true, top: ['#5d8a3a', 0.6] }))
    // Runes on the side that faces the middle.
    for (let rune = 0; rune < 3; rune++) {
      parts.push(piece(new BoxGeometry(0.1 + random() * 0.22, 0.07, 0.04), '#9ff6ff', { at: [x - Math.sin(turn) * 0.3, 0.8 + rune * 0.36, z - Math.cos(turn) * 0.3], turn: [0, turn, random() - 0.5], glow: 1 }))
    }
    colliders.push({ x, z, radius: 0.5, height })
  }
  parts.push(piece(reshape(new BoxGeometry(2.9, 0.5, 0.7, 3, 1, 1), (place) => { place.y += noise(place.x, 3) * 0.08 }), '#aeb2b7', { at: [Math.sin(0.2 + Math.PI / 7) * 3.4, 4.08, Math.cos(0.2 + Math.PI / 7) * 3.4], turn: [0, 0.2 + Math.PI / 7, 0.03], flat: true, top: ['#5d8a3a', 0.6] }))
  parts.push(piece(new CylinderGeometry(0.9, 1.05, 0.5, 7), '#7c8188', { at: [0, 0.15, 0], flat: true, top: ['#5d8a3a', 0.6] }))
  parts.push(piece(new IcosahedronGeometry(0.2, 1), '#b8fbff', { at: [0, 0.75, 0], glow: 1, flat: true }))
  colliders.push({ x: 0, z: 0, radius: 1, height: 0.5 })
  return { geometry: join(parts), light: 6, x: 5.2, z: -27.5, heading: 0, colliders }
}

function hayBale(): Prop {
  const bale = new CylinderGeometry(0.78, 0.78, 1.3, 20, 3).rotateZ(Math.PI / 2).translate(0, 0.74, 0)
  return {
    geometry: piece(bale, '#dcb75c', {
      shade: (place) => (Math.abs(place.x) > 0.64
        ? 0.86 + 0.22 * Math.sin(Math.hypot(place.y - 0.74, place.z) * 22)
        : 0.86 + noise(Math.atan2(place.z, place.y - 0.74) * 5, place.x * 0.8) * 0.2),
    }),
  }
}

function windmill(): Landmark {
  const steel = '#9aa0a3'
  const top = 7.4
  const parts: BufferGeometry[] = []
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]]
  const legAt = (corner: number[], height: number): Triple => {
    const reach = mix(1.05, 0.16, height / top)
    return [corner[0] * reach, height, corner[1] * reach]
  }
  corners.forEach((corner, index) => {
    parts.push(limb(legAt(corner, -0.3), legAt(corner, top), 0.06, 0.04, steel, {}, 5))
    const next = corners[(index + 1) % 4]
    for (const height of [1.2, 2.9, 4.5, 5.9]) {
      parts.push(limb(legAt(corner, height), legAt(next, height), 0.028, 0.028, steel, {}, 4))
      parts.push(limb(legAt(corner, height), legAt(next, Math.min(top, height + 1.6)), 0.02, 0.02, steel, {}, 4))
    }
  })
  parts.push(piece(new BoxGeometry(0.75, 0.07, 0.75), '#7a6248', { at: [0, top - 0.5, 0] }))
  parts.push(piece(new BoxGeometry(0.3, 0.32, 0.7), '#6c7377', { at: [0, top + 0.12, 0.05] }))
  parts.push(limb([0, top + 0.12, -0.2], [0, top + 0.18, -2], 0.03, 0.02, steel, {}, 4))
  parts.push(piece(reshape(new BoxGeometry(0.03, 0.75, 1, 1, 1, 2), (place) => { place.y *= 1 + place.z * 0.5 }), '#c2483a', { at: [0, top + 0.2, -2.1] }))

  const wheel: BufferGeometry[] = [piece(new CylinderGeometry(0.16, 0.16, 0.14, 10).rotateX(Math.PI / 2), '#6c7377'), piece(new TorusGeometry(1.42, 0.022, 4, 28), steel), piece(new TorusGeometry(0.62, 0.02, 4, 20), steel)]
  const blades = 16
  for (let blade = 0; blade < blades; blade++) {
    const turn = (blade / blades) * Math.PI * 2
    const sail = new BoxGeometry(0.3, 1.02, 0.015).rotateY(0.42).translate(0, 0.95, 0).rotateZ(turn)
    wheel.push(piece(sail, blade % 4 === 0 ? '#c2483a' : '#d5d9da'))
  }
  return {
    geometry: join(parts), x: 4.4, z: -27, heading: 0.12,
    colliders: [{ x: 0, z: 0, radius: 0.9, height: 3 }],
    spinner: { geometry: join(wheel), at: [0, top + 0.12, 0.48], speed: 1.5 },
  }
}

/** A country grain elevator on the horizon, as on the prairies round Winnipeg. */
function elevator(): Landmark {
  const boards = (place: Vector3) => 0.9 + 0.1 * Math.sin(place.y * 9) + noise(place.x * 0.6, place.y * 0.5 + place.z * 0.6) * 0.07
  const roof = '#4b4a4f'
  const gable = (width: number, depth: number, rise: number) => new CylinderGeometry(0.01, width / 2, rise, 4, 1).rotateY(Math.PI / 4).scale(1, 1, depth / width)
  return {
    geometry: join([
      piece(new BoxGeometry(5, 11, 5.4), '#a63f33', { at: [0, 5.5, 0], shade: boards }),
      piece(gable(7.4, 5.8, 1.6), roof, { at: [0, 11.8, 0], flat: true }),
      piece(new BoxGeometry(2.3, 3.2, 3.4), '#a63f33', { at: [0, 13.2, 0], shade: boards }),
      piece(gable(3.6, 3.8, 1.1), roof, { at: [0, 15.35, 0], flat: true }),
      piece(new BoxGeometry(3.6, 4.2, 6.5), '#9a3a30', { at: [4.2, 2.1, 0.4], shade: boards }),
      piece(gable(5.4, 6.9, 1.3), roof, { at: [4.2, 4.85, 0.4], flat: true }),
      piece(new BoxGeometry(5.06, 0.5, 5.46), '#f1ead8', { at: [0, 8.6, 0] }),
      piece(new BoxGeometry(1, 1.4, 0.1), '#f1ead8', { at: [0, 13.4, 1.72] }),
    ]).scale(0.72, 0.72, 0.72).translate(0, -0.8, 0),
    x: -13, z: -44, heading: 0.35, colliders: [{ x: 0, z: 0, radius: 2.6, height: 5 }],
  }
}

function sunflower(): Prop {
  const parts = [limb([0, -0.1, 0], [0.03, 1.25, 0.02], 0.028, 0.02, '#5c8a2e', {}, 5)]
  for (const [height, turn] of [[0.45, 0.4], [0.75, 2.6], [0.98, 4.4]]) {
    parts.push(piece(new SphereGeometry(0.15, 6, 4).scale(1, 0.12, 0.55), '#6a9a34', { at: [Math.cos(turn) * 0.14, height, Math.sin(turn) * 0.14], turn: [0, -turn, 0.5] }))
  }
  for (let petal = 0; petal < 12; petal++) {
    const turn = (petal / 12) * Math.PI * 2
    parts.push(piece(new SphereGeometry(0.1, 5, 3).scale(0.42, 1, 0.14).translate(0, 0.19, 0).rotateZ(turn).rotateX(-0.3), petal % 2 ? '#ffc928' : '#ffdb4d', { at: [0.03, 1.28, 0.05] }))
  }
  parts.push(piece(new SphereGeometry(0.12, 10, 6).scale(1, 1, 0.35).rotateX(-0.3), '#5a3a1c', { at: [0.03, 1.28, 0.07] }))
  return { sways: true, geometry: join(parts) }
}

function fence(): Prop {
  const wood = '#8c7355'
  const grain = (place: Vector3) => 0.85 + noise(place.x * 7 + place.y * 5, place.z * 0.8) * 0.25
  return {
    geometry: join([
      piece(new BoxGeometry(0.14, 1.25, 0.14), wood, { at: [0, 0.5, -1.2], turn: [0.04, 0.3, 0.03], shade: grain }),
      piece(new BoxGeometry(0.06, 0.12, 2.5), wood, { at: [0.02, 0.92, 0], turn: [0.02, 0, 0], shade: grain }),
      piece(new BoxGeometry(0.06, 0.12, 2.5), wood, { at: [0.02, 0.5, 0], turn: [-0.025, 0, 0], shade: grain }),
    ]),
  }
}

function pine(sides: number): Prop {
  const parts = [limb([0, -0.2, 0], [0, 7.6, 0], 0.24, 0.03, '#3b2b25')]
  const tiers = 6
  for (let tier = 0; tier < tiers; tier++) {
    const along = tier / (tiers - 1)
    const radius = mix(1.75, 0.45, along)
    const height = mix(2.2, 1.3, along)
    const base = mix(1.5, 6.6, along)
    const skirt = reshape(new ConeGeometry(radius, height, sides, 2), (place) => {
      const drop = 1 - (place.y / height + 0.5)
      const ragged = 1 + noise(Math.atan2(place.z, place.x) * 2.2 + tier * 4, tier) * 0.3 * drop
      place.x *= ragged
      place.z *= ragged
      place.y += height / 2 - drop * drop * 0.3
    })
    parts.push(piece(skirt, ['#1d6a5a', '#185a50', '#22786a'][tier % 3], {
      at: [0, base, 0], turn: [0, tier * 0.7, 0], flat: true,
      shade: (place) => mix(0.5, 1.12, clamp(Math.hypot(place.x, place.z) / radius, 0, 1)) * (0.85 + along * 0.25),
    }))
  }
  return { sways: true, geometry: join(parts) }
}

function mushrooms(count: number, size: number, seed: number): Prop {
  const random = createRandom(seed)
  const parts: BufferGeometry[] = []
  for (let index = 0; index < count; index++) {
    const turn = random() * 6.28
    const reach = index === 0 ? 0 : (0.22 + random() * 0.3) * size
    const height = (index === 0 ? 0.62 : 0.2 + random() * 0.34) * size
    const cap = height * (0.42 + random() * 0.14)
    const x = Math.cos(turn) * reach
    const z = Math.sin(turn) * reach
    const lean = (random() - 0.5) * 0.16 * size
    parts.push(limb([x, -0.1, z], [x + lean, height, z], cap * 0.2, cap * 0.14, '#dfeee8', { glow: 0.18 }, 6))
    const color = random() > 0.45 ? '#3cf0ff' : '#f070ff'
    parts.push(piece(new SphereGeometry(cap, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.72, 1), color, {
      at: [x + lean, height - cap * 0.12, z], glow: 1, shade: (place) => 0.75 + 0.45 * clamp((place.y - height + cap * 0.12) / (cap * 0.72), 0, 1),
    }))
    parts.push(piece(new CylinderGeometry(cap * 0.96, cap * 0.3, cap * 0.16, 10, 1, true), '#bfe9e4', { at: [x + lean, height - cap * 0.2, z], glow: 0.5 }))
  }
  return { geometry: join(parts) }
}

function crystals(seed: number, colors: readonly string[], size = 1): Prop {
  const random = createRandom(seed)
  const parts: BufferGeometry[] = [piece(createRockGeometry(seed, 1), '#39454f', { at: [0, 0.05, 0], scale: [0.7 * size, 0.3 * size, 0.7 * size], flat: true })]
  for (let index = 0; index < 6; index++) {
    const width = (0.1 + random() * 0.12) * size
    const height = (index === 0 ? 1.5 : 0.5 + random() * 0.8) * size
    const shard = mergeGeometries([new CylinderGeometry(width * 0.85, width, height, 6, 1).translate(0, height / 2, 0), new ConeGeometry(width * 0.85, width * 1.7, 6, 1).translate(0, height + width * 0.85, 0)])
    const lean = index === 0 ? 0.06 : 0.25 + random() * 0.45
    const turn = random() * 6.28
    parts.push(piece(shard, colors[index % colors.length], {
      at: [Math.sin(turn) * lean * 0.5 * size, 0, Math.cos(turn) * lean * 0.5 * size], turn: [Math.cos(turn) * lean, turn, Math.sin(turn) * lean], flat: true,
      glow: 0.75, shade: (_place, facing) => 0.62 + 0.4 * Math.abs(facing.x) + 0.3 * Math.max(0, facing.y),
    }))
  }
  return { geometry: join(parts) }
}

function moonGate(): Landmark {
  const stone = '#73808f'
  const worn = (place: Vector3) => 0.82 + noise(place.x * 1.4 + place.z, place.y * 1.4) * 0.24
  const ring = reshape(new TorusGeometry(3.1, 0.46, 7, 30), (place) => {
    const ragged = 1 + noise(Math.atan2(place.y, place.x) * 4, place.z * 2) * 0.035
    place.x *= ragged
    place.y *= ragged
  })
  const parts = [
    piece(ring, stone, { at: [0, 3.05, 0], flat: true, shade: worn, top: ['#3f8f78', 0.7] }),
    piece(new TorusGeometry(2.62, 0.045, 5, 48), '#8ff7ff', { at: [0, 3.05, 0], glow: 1 }),
  ]
  for (const side of [-1, 1]) {
    parts.push(piece(new BoxGeometry(1.5, 0.7, 1.3), stone, { at: [side * 2.5, 0.2, 0], turn: [0, side * 0.2, 0], flat: true, shade: worn, top: ['#3f8f78', 0.7] }))
    parts.push(piece(new BoxGeometry(1, 0.55, 1), '#667381', { at: [side * 3.2, 0.75, 0.1], turn: [0, side * -0.3, 0.05], flat: true, shade: worn, top: ['#3f8f78', 0.7] }))
  }
  for (let rune = 0; rune < 12; rune++) {
    const turn = (rune / 12) * Math.PI * 2 + 0.26
    parts.push(piece(new BoxGeometry(0.22, 0.07, 0.04), '#9ff6ff', { at: [Math.cos(turn) * 3.1, 3.05 + Math.sin(turn) * 3.1, 0.45], turn: [0, 0, turn + (rune % 2) * 1.2], glow: 1 }))
  }
  return { geometry: join(parts), light: 6, x: 4.8, z: -27, heading: -0.12, colliders: [{ x: -3, z: 0, radius: 0.75, height: 3 }, { x: 3, z: 0, radius: 0.75, height: 3 }] }
}

function sakura(detail: number): Prop {
  const bark = '#4a2f2a'
  const boughs: Triple[] = [[1.15, 2.5, 0.2], [-0.95, 2.4, 0.45], [0.05, 2.7, -1], [-0.2, 3.1, 0.1]]
  const palette = ['#ff9cc8', '#ff85bb', '#ffb5d6', '#ffd3e6', '#ff93c2']
  const crown = [[1.35, 2.9, 0.25, 1], [-1.15, 2.8, 0.55, 1], [0.05, 3.05, -1.2, 1], [-0.2, 3.55, 0.1, 1.15], [0.7, 3.3, -0.6, 0.85], [-0.75, 3.25, -0.5, 0.8], [0.35, 3.1, 0.85, 0.85], [-1.7, 2.55, -0.1, 0.6], [1.9, 2.6, -0.2, 0.6]]
  return {
    sways: true,
    geometry: join([
      limb([0, -0.2, 0], [-0.05, 0.5, 0], 0.4, 0.24, bark),
      limb([-0.05, 0.5, 0], [0.16, 1.3, 0.05], 0.24, 0.19, bark),
      ...boughs.map((bough) => limb([0.16, 1.3, 0.05], bough, 0.16, 0.06, bark, {}, 6)),
      ...crown.map(([x, y, z, radius], index) => piece(blob(radius, detail, index + 60, 0.18), palette[index % palette.length], { at: [x, y, z], scale: [1.12, 0.62, 1.12], shade: under(2.1, 3.9, 0.7) })),
    ]),
  }
}

function stoneLantern(): Prop {
  const stone = '#a3a29b'
  const parts = [
    piece(new CylinderGeometry(0.3, 0.4, 0.22, 6), stone, { at: [0, 0.06, 0], flat: true, top: ['#7c9a5a', 0.7] }),
    piece(new CylinderGeometry(0.11, 0.15, 0.82, 6), stone, { at: [0, 0.58, 0], flat: true }),
    piece(new CylinderGeometry(0.33, 0.16, 0.14, 6), stone, { at: [0, 1.06, 0], flat: true }),
    piece(new BoxGeometry(0.3, 0.3, 0.3), '#ffb04a', { at: [0, 1.28, 0], glow: 1 }),
    piece(new ConeGeometry(0.56, 0.32, 6), '#7f7e7a', { at: [0, 1.6, 0], flat: true }),
    piece(new SphereGeometry(0.08, 8, 6), stone, { at: [0, 1.82, 0] }),
  ]
  for (const [x, z] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) parts.push(piece(new BoxGeometry(0.06, 0.32, 0.06), stone, { at: [x * 0.17, 1.28, z * 0.17] }))
  return { geometry: join(parts) }
}

function torii(): Landmark {
  const red = '#d63a2c'
  const curve = (place: Vector3) => { place.y += (place.x / 3.6) ** 2 * 0.42 }
  const parts = [
    piece(reshape(new BoxGeometry(7, 0.4, 0.52, 12, 1, 1), curve), red, { at: [0, 5.45, 0] }),
    piece(reshape(new BoxGeometry(7.4, 0.17, 0.68, 12, 1, 1), curve), '#2a292e', { at: [0, 5.74, 0] }),
    piece(new BoxGeometry(5.9, 0.32, 0.26), red, { at: [0, 4.3, 0] }),
    piece(new BoxGeometry(0.34, 0.86, 0.2), red, { at: [0, 4.88, 0] }),
  ]
  for (const side of [-1, 1]) {
    parts.push(limb([side * 2.45, 0.2, 0], [side * 2.25, 5.3, 0], 0.27, 0.22, red, {}, 12))
    parts.push(piece(new CylinderGeometry(0.34, 0.38, 0.7, 12), '#232124', { at: [side * 2.45, 0.2, 0] }))
  }
  return { geometry: join(parts), x: 4.6, z: -27.5, heading: -0.14, colliders: [{ x: -2.4, z: 0, radius: 0.38, height: 5 }, { x: 2.4, z: 0, radius: 0.38, height: 5 }] }
}

function deadTree(seed: number): Prop {
  const random = createRandom(seed)
  const char = '#2b2322'
  const parts = [limb([0, -0.2, 0], [0.1, 1.2, 0], 0.34, 0.22, char), limb([0.1, 1.2, 0], [-0.05, 2.5, 0.08], 0.22, 0.15, char)]
  const grow = (from: Triple, heading: number, pitch: number, length: number, radius: number, depth: number) => {
    const to: Triple = [from[0] + Math.cos(heading) * Math.cos(pitch) * length, from[1] + Math.sin(pitch) * length, from[2] + Math.sin(heading) * Math.cos(pitch) * length]
    parts.push(limb(from, to, radius, radius * 0.5, char, { ember: '#ff5a1c', glow: depth === 0 ? (place) => smoothstep(0.6, 1, noise(place.x * 3, place.y * 3 + place.z)) * 0.7 : 0 }, 5))
    if (depth === 0) return
    for (let twig = 0; twig < 2; twig++) grow(to, heading + (random() - 0.5) * 2.2, pitch + (random() - 0.3) * 0.7, length * 0.62, radius * 0.5, depth - 1)
  }
  for (let branch = 0; branch < 4; branch++) grow([-0.05, 2.1 + random() * 0.4, 0.08], branch * 1.6 + random(), 0.5 + random() * 0.5, 1.5 + random() * 0.6, 0.12, 2)
  return { geometry: join(parts) }
}

function basalt(seed: number): Prop {
  const random = createRandom(seed)
  const parts: BufferGeometry[] = []
  for (let row = -1; row <= 1; row++) {
    for (let column = -2; column <= 2; column++) {
      if (Math.abs(row) + Math.abs(column) > 2 && random() > 0.4) continue
      const height = Math.max(0.4, 3.1 - Math.hypot(column, row * 1.4) * 0.9 + (random() - 0.5) * 1.2)
      parts.push(piece(new CylinderGeometry(0.4, 0.42, height + 0.6, 6, 1), random() > 0.5 ? '#3d3839' : '#33302f', {
        at: [column * 0.7 + (row % 2) * 0.35, height / 2 - 0.3, row * 0.62], flat: true,
        shade: (place, facing) => (facing.y > 0.5 ? 1.35 : 0.8 + noise(place.y * 2, place.x * 5) * 0.2),
      }))
    }
  }
  return { geometry: join(parts) }
}

function lavaPool(): Landmark {
  const random = createRandom(19)
  const parts: BufferGeometry[] = []
  const colliders: Landmark['colliders'][number][] = []
  const claws = 7
  for (let claw = 0; claw < claws; claw++) {
    const turn = (claw / claws) * Math.PI * 2 + 0.3
    const height = 3.6 + random() * 2
    const spike = reshape(new ConeGeometry(0.62, height, 6, 5), (place) => {
      const rise = place.y / height + 0.5
      place.y += height / 2 - 0.3
      place.z -= rise * rise * 1.5
    })
    const x = Math.sin(turn) * 3.3
    const z = Math.cos(turn) * 3.3
    parts.push(piece(spike, claw % 2 ? '#211d23' : '#2a252b', { at: [x, 0, z], turn: [0, turn, 0], flat: true, shade: (_place, facing) => 0.75 + 0.5 * Math.max(0, facing.y) }))
    colliders.push({ x, z, radius: 0.55, height: 2.5 })
  }
  const crust = (place: Vector3) => smoothstep(-0.15, 0.3, noise(place.x * 1.3, place.z * 1.3)) * 0.85 + 0.15
  parts.push(piece(new CylinderGeometry(2.5, 2.9, 0.5, 18, 1), '#2a2424', { at: [0, 0.05, 0], flat: true }))
  parts.push(piece(new CylinderGeometry(2.3, 2.3, 0.1, 22, 1).translate(0, 0.3, 0), '#ff6a1c', { glow: crust, shade: (place) => 0.5 + crust(place) * 0.7 }))
  return { geometry: join(parts), light: 8, x: 4.8, z: -27.5, heading: 0, colliders: [...colliders, { x: 0, z: 0, radius: 2.7, height: 0.5 }] }
}

function vent(): Prop {
  return {
    geometry: join([
      piece(reshape(new CylinderGeometry(0.34, 1, 0.85, 8, 2), (place) => { place.x *= 1 + noise(place.y * 3, place.z * 2) * 0.2 }), '#2c2625', { at: [0, 0.3, 0], flat: true }),
      piece(new CylinderGeometry(0.3, 0.3, 0.04, 8), '#ff7a24', { at: [0, 0.71, 0], glow: 1 }),
    ]),
  }
}

function daisies(): Prop {
  const random = createRandom(23)
  const parts: BufferGeometry[] = []
  for (let flower = 0; flower < 6; flower++) {
    const x = (random() - 0.5) * 0.7
    const z = (random() - 0.5) * 0.7
    const height = 0.42 + random() * 0.22
    parts.push(limb([x, -0.05, z], [x + 0.02, height, z], 0.012, 0.01, '#5c9a34', {}, 4))
    parts.push(piece(new CylinderGeometry(0.085, 0.085, 0.012, 9), '#ffffff', { at: [x + 0.02, height, z], turn: [0.25, 0, 0.2] }))
    parts.push(piece(new SphereGeometry(0.032, 6, 4), '#ffc928', { at: [x + 0.02, height + 0.012, z] }))
  }
  return { sways: true, geometry: join(parts) }
}

function toadstools(): Prop {
  const parts: BufferGeometry[] = []
  for (const [x, z, height] of [[0, 0, 0.34], [0.2, 0.1, 0.2], [-0.14, 0.18, 0.24]]) {
    parts.push(limb([x, -0.05, z], [x, height, z], 0.045, 0.035, '#f3eee0', {}, 6))
    parts.push(piece(new SphereGeometry(height * 0.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1), '#e2402c', { at: [x, height - 0.03, z], shade: (place) => (noise(place.x * 30, place.z * 30) > 0.45 ? 1.9 : 1) }))
  }
  return { geometry: join(parts) }
}

function shards(seed: number, glows: boolean): Prop {
  const random = createRandom(seed)
  const parts: BufferGeometry[] = []
  for (let index = 0; index < 4; index++) {
    const height = 0.3 + random() * 0.5
    parts.push(piece(new ConeGeometry(0.1 + random() * 0.08, height, 4), '#252026', {
      at: [(random() - 0.5) * 0.5, height / 2 - 0.05, (random() - 0.5) * 0.5], turn: [(random() - 0.5) * 0.7, random() * 3, (random() - 0.5) * 0.7], flat: true,
      shade: (_place, facing) => 0.7 + 0.8 * Math.max(0, facing.y), ember: '#ff5a1c', glow: glows ? (place) => 1 - smoothstep(0, 0.12, place.y) : 0,
    }))
  }
  if (glows) parts.push(piece(new IcosahedronGeometry(0.16, 1), '#ff7a24', { at: [0, 0.02, 0], scale: [1.4, 0.5, 1.4], glow: 1, flat: true }))
  return { geometry: join(parts) }
}

/** Everything that stands in a biome. Built when the biome is first shown. */
export function createKit(id: BiomeId, isHigh: boolean): Kit {
  const detail = isHigh ? 2 : 1
  const far = (count: number) => (isHigh ? count : Math.ceil(count * 0.6))
  const tree = { radius: 0.3, height: 4, tilt: 0.12, tint: 0.3, spacing: 4.2, scale: [0.85, 1.6] as const }
  const small = { radius: 0, height: 0, tilt: 0.1, tint: 0.2, spacing: 1.6, inLane: true, ring: [3, 30] as const, scale: [0.8, 1.4] as const }
  if (id === 'meadow') {
    return {
      kinds: [
        { ...broadleaf(detail, ['#4f9a35', '#5fae3c', '#3f8a30'], '#6a4a33'), ...tree, count: far(30), ring: [12, 47] },
        { ...birch(detail), ...tree, radius: 0.16, count: far(12), ring: [10, 44], scale: [0.8, 1.3] },
        { ...bush(detail, ['#3f8a30', '#4f9a35'], '#ff7aa8'), count: far(16), ring: [9, 42], spacing: 2.6, scale: [0.8, 1.7], radius: 0.5, height: 0.8, tilt: 0.05, tint: 0.25 },
        { ...rock(5, '#8b8d90', ['#5f8f3a', 0.55]), count: 14, ring: [9, 36], spacing: 3, scale: [0.35, 1.25], radius: 0.86, height: 0, tilt: 3, tint: 0.2, sink: 0.2 },
        { ...daisies(), ...small, count: far(46) },
        { ...toadstools(), ...small, count: far(18), ring: [8, 32] },
      ],
      landmarks: [standingStones()],
    }
  }
  if (id === 'prairie') {
    return {
      kinds: [
        { ...broadleaf(detail, ['#9aa63c', '#b0b248', '#868f30'], '#7a6248', 1.25), ...tree, count: 7, ring: [18, 46], spacing: 9, scale: [1.1, 1.7] },
        { ...hayBale(), count: far(11), ring: [10, 38], spacing: 5, scale: [0.9, 1.15], radius: 0.8, height: 1.5, tilt: 0.04, tint: 0.14 },
        { ...rock(9, '#a59a82', ['#b5a25a', 0.7]), count: 7, ring: [10, 36], spacing: 4, scale: [0.3, 0.8], radius: 0.86, height: 0, tilt: 3, tint: 0.2, sink: 0.25 },
        { ...sunflower(), ...small, count: far(46), ring: [7, 34], inLane: false, spacing: 1.1 },
        { ...fence(), count: 12, ring: [0, 0], spacing: 0, scale: [1, 1], radius: 0, height: 0, tilt: 0, tint: 0.2, spots: Array.from({ length: 12 }, (_, index) => ({ x: -8.2 - Math.sin(index * 0.5) * 0.5, z: 9 - index * 2.45, heading: Math.cos(index * 0.5) * -0.1 })) },
      ],
      landmarks: [windmill(), elevator()],
    }
  }
  if (id === 'twilight') {
    return {
      kinds: [
        { ...pine(isHigh ? 9 : 7), ...tree, count: far(40), ring: [11, 47], spacing: 3.4, scale: [0.8, 1.7], tilt: 0.06 },
        { ...mushrooms(1, 3.4, 3), light: 3.4, count: 7, ring: [9, 34], spacing: 5, scale: [0.8, 1.3], radius: 0.3, height: 2, tilt: 0.1, tint: 0.1 },
        { ...crystals(4, ['#7af0ff', '#b99bff', '#5ad8f0']), light: 2.4, count: far(9), ring: [9, 36], spacing: 4, scale: [0.8, 1.7], radius: 0.4, height: 1, tilt: 0.1, tint: 0.15 },
        { ...rock(12, '#566472', ['#2f8f7a', 0.5]), count: 10, ring: [9, 36], spacing: 3, scale: [0.35, 1.2], radius: 0.86, height: 0, tilt: 3, tint: 0.2, sink: 0.2 },
        { ...mushrooms(5, 1, 8), light: 1.1, ...small, count: far(54), tint: 0.1 },
      ],
      landmarks: [moonGate()],
    }
  }
  if (id === 'cherry') {
    return {
      kinds: [
        { ...sakura(detail), ...tree, count: far(34), ring: [11, 47], scale: [0.95, 1.65], spacing: 4.6, tint: 0.16 },
        { ...stoneLantern(), light: 3, count: 9, ring: [8, 30], spacing: 5, scale: [1, 1.2], radius: 0.36, height: 1.8, tilt: 0.03, tint: 0.1 },
        // A row of lanterns down each side of the lane.
        { ...stoneLantern(), light: 3, count: 8, ring: [0, 0], spacing: 0, scale: [1.1, 1.1], radius: 0.36, height: 1.8, tilt: 0.02, tint: 0.1, spots: Array.from({ length: 8 }, (_, index) => ({ x: index % 2 ? 7.4 : -7.4, z: 1 - Math.floor(index / 2) * 7.5, heading: 0 })) },
        { ...bush(detail, ['#4f9a45', '#5aa84a'], '#fff0f6'), count: far(12), ring: [9, 40], spacing: 3, scale: [0.7, 1.4], radius: 0.5, height: 0.8, tilt: 0.05, tint: 0.2 },
        { ...rock(15, '#9a9a96', ['#6f9a4a', 0.6]), count: 12, ring: [9, 36], spacing: 3, scale: [0.3, 1.1], radius: 0.86, height: 0, tilt: 3, tint: 0.2, sink: 0.2 },
        { ...daisies(), ...small, count: far(30) },
      ],
      landmarks: [torii()],
    }
  }
  return {
    kinds: [
      { ...deadTree(3), ...tree, count: far(20), ring: [12, 47], spacing: 5, tint: 0.2 },
      { ...basalt(6), count: far(13), ring: [10, 44], spacing: 5.5, scale: [0.8, 1.6], radius: 1.3, height: 2, tilt: 0.04, tint: 0.2 },
      { ...rock(17, '#2c2626', undefined, (place) => smoothstep(0.25, 0.5, noise(place.x * 2.4 + 3, place.z * 2.4 + place.y * 2)) * 0.9, '#ff5a1c'), light: 1.5, count: 14, ring: [9, 36], spacing: 3, scale: [0.35, 1.3], radius: 0.86, height: 0, tilt: 3, tint: 0.15, sink: 0.2 },
      { ...vent(), light: 2.6, count: 7, ring: [9, 34], spacing: 5, scale: [0.8, 1.5], radius: 0.8, height: 0.8, tilt: 0.05, tint: 0.1 },
      { ...shards(2, true), light: 0.9, ...small, count: far(40) },
    ],
    landmarks: [lavaPool()],
  }
}
