import { Bone, BufferGeometry, Color, Euler, Float32BufferAttribute, Group, Matrix4, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three'
import { clamp, mix, smoothstep } from '../../core/math'

/** The sculpting and rigging kit behind the code-built characters. */
export const TURN = Math.PI * 2
export type Triple = readonly [number, number, number]

/** One corner of a surface: where it is, its paint, and the two bones that carry it. */
/** One corner of a surface as it is being drawn. `facing` overrides the shading normal, for parts that should melt into a neighbour. */
export interface Sample { position: Vector3; colour: Color; bone: number; other: number; blend: number; gloss: number; fuzz: number; facing?: Vector3 }
export interface Placement { at?: Triple; turn?: Triple; scale?: Triple | number; gloss?: number; fuzz?: number; tint?: (point: Vector3, colour: Color) => void }

export const spread = (from: number, to: number, steps: number) => Array.from({ length: steps + 1 }, (_, index) => from + ((to - from) * index) / steps)

/** A smooth line through [position, value] keys. */
export function curve(...keys: (readonly [number, number])[]) {
  const last = keys.length - 1
  return (position: number) => {
    if (position <= keys[0][0]) return keys[0][1]
    if (position >= keys[last][0]) return keys[last][1]
    let index = 0
    while (keys[index + 1][0] < position) index++
    const [startAt, start] = keys[index]
    const [endAt, end] = keys[index + 1]
    const before = keys[Math.max(index - 1, 0)]
    const after = keys[Math.min(index + 2, last)]
    const span = endAt - startAt
    const amount = (position - startAt) / span
    const startSlope = ((end - before[1]) / (endAt - before[0])) * span
    const endSlope = ((after[1] - start) / (after[0] - startAt)) * span
    const squared = amount * amount
    const cubed = squared * amount
    return (2 * cubed - 3 * squared + 1) * start + (cubed - 2 * squared + amount) * startSlope + (3 * squared - 2 * cubed) * end + (cubed - squared) * endSlope
  }
}

/** Collects smooth, painted, bone-bound surfaces into one mesh: a whole character in a single draw call. */
export class SkinBuilder {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colours: number[] = []
  private readonly bones: number[] = []
  private readonly weights: number[] = []
  private readonly glosses: number[] = []
  private readonly fuzzes: number[] = []
  private readonly indices: number[] = []
  private readonly sample: Sample = { position: new Vector3(), colour: new Color(), bone: 0, other: 0, blend: 0, gloss: 0, fuzz: 0 }
  private readonly first = new Vector3()
  private readonly centre = new Vector3()
  private readonly tangent = new Vector3()
  private readonly side = new Vector3()
  private readonly across = new Vector3()

  private push({ position, colour, bone, other, blend, gloss, fuzz }: Sample, normal?: Vector3) {
    this.positions.push(position.x, position.y, position.z)
    this.normals.push(normal?.x ?? NaN, normal?.y ?? NaN, normal?.z ?? NaN)
    this.colours.push(colour.r, colour.g, colour.b)
    this.bones.push(bone, other, 0, 0)
    this.weights.push(1 - blend, blend, 0, 0)
    this.glosses.push(gloss)
    this.fuzzes.push(fuzz)
    return this.positions.length / 3 - 1
  }

  /** A closed band of rings. `around` runs 0 to 1 about each ring; rings follow `alongs` in order. Facing out needs x = sin, z = cos and rings that climb. */
  surface(alongs: readonly number[], columns: number, draw: (around: number, along: number, sample: Sample) => void, flip = false) {
    const { sample } = this
    const rows = alongs.map((along) => {
      const row: number[] = []
      for (let column = 0; column < columns; column++) {
        sample.blend = sample.gloss = sample.fuzz = 0
        sample.facing = undefined
        draw(column / columns, along, sample)
        // A ring squeezed to a point shares one corner, so its tip shades smoothly.
        if (column === 1 && sample.position.distanceToSquared(this.first) < 1e-12) return Array<number>(columns).fill(row[0])
        if (column === 0) this.first.copy(sample.position)
        row.push(this.push(sample, sample.facing))
      }
      return row
    })
    for (let row = 0; row + 1 < rows.length; row++) {
      for (let column = 0; column < columns; column++) {
        const next = (column + 1) % columns
        const [low, lowNext, high, highNext] = [rows[row][column], rows[row][next], rows[row + 1][column], rows[row + 1][next]]
        if (low !== lowNext) this.indices.push(low, flip ? high : lowNext, flip ? lowNext : high)
        if (high !== highNext) this.indices.push(lowNext, flip ? high : highNext, flip ? highNext : high)
      }
    }
    return this
  }

  /** A tube along any path. `lean` says which way `around` = 0 faces; a radius of zero closes the end. */
  tube(alongs: readonly number[], columns: number, path: (along: number, centre: Vector3) => void, radius: (along: number, around: number) => number, finish: (sample: Sample, along: number, around: number) => void, lean: Triple = [1, 0, 0]) {
    const { centre, tangent, side, across } = this
    return this.surface(alongs, columns, (around, along, sample) => {
      if (around === 0) {
        path(along + 1e-4, tangent)
        path(along - 1e-4, centre)
        tangent.sub(centre).normalize()
        side.set(...lean).addScaledVector(tangent, -tangent.dot(side)).normalize()
        across.crossVectors(tangent, side)
        path(along, centre)
      }
      const reach = radius(along, around)
      sample.position.copy(centre).addScaledVector(side, Math.cos(around * TURN) * reach).addScaledVector(across, Math.sin(around * TURN) * reach)
      finish(sample, along, around)
    })
  }

  /** A ready-made shape that rides on one bone and keeps its own shading. */
  solid(source: BufferGeometry, colour: Color, bone: number, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, gloss = 0, fuzz = 0, tint }: Placement = {}) {
    const size: Triple = typeof scale === 'number' ? [scale, scale, scale] : scale
    const matrix = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...size))
    const facing = new Matrix4().copy(matrix).invert().transpose()
    const points = source.getAttribute('position')
    const facings = source.getAttribute('normal')
    const normal = new Vector3()
    const { sample } = this
    const start = this.positions.length / 3
    Object.assign(sample, { bone, other: bone, blend: 0, gloss, fuzz })
    for (let index = 0; index < points.count; index++) {
      sample.position.fromBufferAttribute(points, index).applyMatrix4(matrix)
      normal.fromBufferAttribute(facings, index).transformDirection(facing)
      sample.colour.copy(colour)
      tint?.(sample.position, sample.colour)
      this.push(sample, normal)
    }
    if (source.index) for (const index of source.index.array) this.indices.push(start + index)
    else for (let index = 0; index < points.count; index++) this.indices.push(start + index)
    source.dispose()
    return this
  }

  build() {
    const geometry = new BufferGeometry()
    geometry.setIndex(this.indices)
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colours, 3))
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(this.bones, 4))
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(this.weights, 4))
    geometry.setAttribute('gloss', new Float32BufferAttribute(this.glosses, 1))
    geometry.setAttribute('fuzz', new Float32BufferAttribute(this.fuzzes, 1))
    geometry.computeVertexNormals()
    const normals = geometry.getAttribute('normal').array
    this.normals.forEach((value, index) => { if (!Number.isNaN(value)) normals[index] = value })
    return geometry
  }
}

/** Bones from a table of [parent, x, y, z], placed as the figure stands at rest. Parents come first. */
export function createRig<Layout extends Record<string, readonly [string | null, number, number, number]>>(layout: Layout) {
  type Name = keyof Layout & string
  const names = Object.keys(layout) as Name[]
  const bones = {} as Record<Name, Bone>
  const index = {} as Record<Name, number>
  names.forEach((name, order) => {
    const [parent, x, y, z] = layout[name]
    const bone = new Bone()
    bone.name = name
    bone.position.set(x, y, z)
    if (parent) {
      const [, parentX, parentY, parentZ] = layout[parent]
      bone.position.set(x - parentX, y - parentY, z - parentZ)
      bones[parent as Name].add(bone)
    }
    bones[name] = bone
    index[name] = order
  })
  return { bones, index, list: names.map((name) => bones[name]) }
}

/**
 * How proud a lock of fleece stands at a place, from 0 in the partings to 1 on the crest. Locks are packed like
 * oranges in a crate, then stirred. The fragment shader below repeats this sum, so the two must change together.
 */
export function fleeceAt({ x, y, z }: Vector3, grain: number) {
  const [wideX, wideY, wideZ] = [x * grain, y * grain, z * grain]
  const stirX = wideX + 0.7 * Math.sin(wideY * 0.53 + 1.7) + 0.35 * Math.sin(wideZ * 1.31)
  const stirY = wideY + 0.7 * Math.sin(wideZ * 0.53 + 1.7) + 0.35 * Math.sin(wideX * 1.31)
  const stirZ = wideZ + 0.7 * Math.sin(wideX * 0.53 + 1.7) + 0.35 * Math.sin(wideY * 1.31)
  const packed = Math.max(Math.abs(Math.sin(stirX) * Math.sin(stirY) * Math.sin(stirZ)), Math.abs(Math.cos(stirX) * Math.cos(stirY) * Math.cos(stirZ)))
  return clamp((packed - 0.3536) / 0.6464, 0, 1) ** 0.8
}

/** Fur is drawn in full within the first distance and is gone by the second, in metres from the camera. */
const [FUR_NEAR, FUR_FAR] = [4.5, 6]

/**
 * One material for a whole character: vertex colours, a per-corner `gloss`, a soft rim light, and fleece wherever
 * `fuzz` is set. `grain` is how many locks fit in a metre or so; the fleece fades out before it can shimmer. With `fur` it
 * becomes the material for a coat of shells: see `furCoat`.
 */
export function characterMaterial(roughness: number, rim: number, grain = 200, fur?: { length: number; strands: number }) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness })
  // Without a key of its own, every character would share whichever shader happened to compile first.
  material.customProgramCacheKey = () => `character:${rim}:${grain}:${fur ? `${fur.length}:${fur.strands}` : 'bare'}`
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float gloss;\nattribute float fuzz;\nattribute float shell;\nvarying float vGloss;\nvarying float vFuzz;\nvarying float vShell;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = gloss;\nvFuzz = fuzz;\nvRest = position;\nvShell = 0.0;')
    // Fur: each layer stands a little further off the skin, and the whole coat lies down and vanishes with distance.
    if (fur) shader.vertexShader = shader.vertexShader
      .replace('vShell = 0.0;', `vShell = shell;
        float furReach = 1.0 - smoothstep(${FUR_NEAR.toFixed(1)}, ${FUR_FAR.toFixed(1)}, distance(cameraPosition, modelMatrix[3].xyz));
        transformed += normal * shell * fuzz * furReach * ${fur.length.toFixed(4)};`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nif (furReach <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vGloss;
        varying float vFuzz;
        varying float vShell;
        varying vec3 vRest;
        float fleeceLocks(vec3 wide) {
          vec3 stirred = wide + 0.7 * sin(wide.yzx * 0.53 + 1.7) + 0.35 * sin(wide.zxy * 1.31);
          vec3 wave = sin(stirred);
          vec3 turn = cos(stirred);
          float packed = max(abs(wave.x * wave.y * wave.z), abs(turn.x * turn.y * turn.z));
          return pow(clamp((packed - 0.3536) / 0.6464, 0.0, 1.0), 0.8);
        }
        // Big locks, with smaller curls inside them that only show up close.
        float fleeceHeight(vec3 place, float detail) {
          float locks = fleeceLocks(place * ${grain.toFixed(1)});
          return mix(locks, 0.86 * locks + 0.14 * fleeceLocks(place.zxy * ${(grain * 2.83).toFixed(1)} + 2.4), detail);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fleecePixel = length(fwidth(vRest)) * ${grain.toFixed(1)};
        float fleeceAmount = vFuzz * (1.0 - smoothstep(0.45, 1.3, fleecePixel));
        float fleeceDetail = 1.0 - smoothstep(0.12, 0.42, fleecePixel);
        float fleece = fleeceHeight(vRest, fleeceDetail);
        diffuseColor.rgb *= mix(1.0, 0.94 + 0.08 * fleece, fleeceAmount);${fur ? `
        // Strands: wavy tufts of uneven height that thin toward their tips. Too small to draw cleanly, they merge into a soft nap.
        vec3 strandPlace = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6) * vRest * ${fur.strands.toFixed(1)} + 1.6 * sin(vRest.zxy * 173.0 + vec3(1.0, 3.0, 5.0)) + vShell * 1.5 * sin(vRest.yzx * 41.0 + vec3(0.0, 2.1, 4.2));
        vec3 strandCell = floor(strandPlace);
        vec3 strandWithin = fract(strandPlace) - 0.5;
        float strandPick = fract(sin(dot(strandCell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
        float strand = 1.0 - vShell / (0.45 + 0.55 * strandPick) - dot(strandWithin, strandWithin) * 2.4;
        strand = mix(strand, 0.5 - vShell, smoothstep(0.3, 0.8, length(fwidth(vRest)) * ${fur.strands.toFixed(1)}));
        if (strand < 0.0) discard;
        diffuseColor.rgb *= mix(vec3(0.84, 0.8, 0.76), vec3(1.06, 1.07, 1.08), vShell) * (0.95 + 0.1 * strandPick);` : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.14, vGloss);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 acrossX = dFdx(-vViewPosition);
        vec3 acrossY = dFdy(-vViewPosition);
        vec3 slopeX = cross(acrossY, normal);
        vec3 slopeY = cross(normal, acrossX);
        float area = dot(acrossX, slopeX);
        // Slopes are measured along the surface itself, which keeps them smooth from pixel to pixel.
        vec2 climb = vec2(fleeceHeight(vRest + dFdx(vRest), fleeceDetail), fleeceHeight(vRest + dFdy(vRest), fleeceDetail)) - fleece;
        normal = normalize(abs(area) * normal - sign(area) * (climb.x * slopeX + climb.y * slopeY) * fleeceAmount * ${((fur ? 0.06 : 0.15) / grain).toFixed(5)});`)
      .replace('#include <opaque_fragment>', `float rimEdge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        outgoingLight += irradiance * RECIPROCAL_PI * mix(vec3(0.55), diffuseColor.rgb, 0.5) * rimEdge * ${rim.toFixed(2)};
        #include <opaque_fragment>`)
  }
  return material
}

/** Wraps a built skin and its bones into something a scene can hold. */
export function skinned(geometry: BufferGeometry, material: MeshStandardMaterial, root: Bone, bones: Bone[]) {
  const rig = new Group()
  rig.add(root)
  rig.updateMatrixWorld(true)
  const mesh = new SkinnedMesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  rig.add(mesh)
  mesh.bind(new Skeleton(bones))
  return rig
}

/**
 * Gives a skinned figure real fluff: the fuzzy part of its skin again in a few layers, each standing further off and
 * keeping fewer strands. One more draw call, no shadows of its own, and nothing at all once the camera is far away.
 */
export function furCoat(rig: Group, material: MeshStandardMaterial, budget: number) {
  const body = rig.children.find((child): child is SkinnedMesh => child instanceof SkinnedMesh)
  const corners = body?.geometry.index
  if (!body || !corners) return
  const fuzz = body.geometry.getAttribute('fuzz')
  const kept: number[] = []
  for (let corner = 0; corner < corners.count; corner += 3) {
    const triangle = [corners.getX(corner), corners.getX(corner + 1), corners.getX(corner + 2)]
    if (triangle.every((vertex) => fuzz.getX(vertex) > 0)) kept.push(...triangle)
  }
  const vertices = [...new Set(kept)]
  const order = new Map(vertices.map((vertex, place) => [vertex, place]))
  const layers = clamp(Math.floor(budget / (kept.length / 3)), 2, 8)
  const geometry = new BufferGeometry()
  for (const name of ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'gloss', 'fuzz']) {
    const source = body.geometry.getAttribute(name)
    const { itemSize } = source
    const values = new (name === 'skinIndex' ? Uint16Array : Float32Array)(vertices.length * layers * itemSize)
    vertices.forEach((vertex, place) => {
      for (let layer = 0; layer < layers; layer++) for (let part = 0; part < itemSize; part++) values[((layer * vertices.length + place) * itemSize) + part] = source.getComponent(vertex, part)
    })
    geometry.setAttribute(name, name === 'skinIndex' ? new Uint16BufferAttribute(values, itemSize) : new Float32BufferAttribute(values, itemSize))
  }
  const shells = new Float32Array(vertices.length * layers)
  const indices: number[] = []
  for (let layer = 0; layer < layers; layer++) {
    shells.fill((layer + 1) / layers, layer * vertices.length, (layer + 1) * vertices.length)
    for (const vertex of kept) indices.push(layer * vertices.length + order.get(vertex)!)
  }
  geometry.setAttribute('shell', new Float32BufferAttribute(shells, 1))
  geometry.setIndex(indices)
  const coat = new SkinnedMesh(geometry, material)
  coat.receiveShadow = true
  coat.frustumCulled = false
  rig.add(coat)
  coat.bind(body.skeleton, body.bindMatrix)
}

/** A number that chases its goal with weight: it can overshoot and settle. */
export class Spring {
  private speed = 0
  constructor(public value = 0) {}
  kick(amount: number) { this.speed += amount }
  chase(goal: number, stiffness: number, damping: number, delta: number) {
    const steps = Math.ceil(delta * 90)
    for (let step = 0; step < steps; step++) {
      this.speed += ((goal - this.value) * stiffness - this.speed * damping) * (delta / steps)
      this.value += this.speed * (delta / steps)
    }
    return this.value
  }
}

/** The same, for a point in space. */
export class Follower {
  readonly value = new Vector3()
  private readonly speed = new Vector3()
  chase(goal: Vector3, stiffness: number, damping: number, delta: number) {
    const steps = Math.ceil(delta * 90)
    const { value, speed } = this
    for (let step = 0; step < steps; step++) {
      const slice = delta / steps
      speed.x += ((goal.x - value.x) * stiffness - speed.x * damping) * slice
      speed.y += ((goal.y - value.y) * stiffness - speed.y * damping) * slice
      speed.z += ((goal.z - value.z) * stiffness - speed.z * damping) * slice
      value.addScaledVector(speed, slice)
    }
    return value
  }
}

const reach = new Vector3()
const aim = new Vector3()
const bendSide = new Vector3()
const upperAxis = new Vector3()
const lowerAxis = new Vector3()
const hingeAxis = new Vector3()
const forwardAxis = new Vector3()
const basis = new Matrix4()

/**
 * Bends a two-part limb so its end lands on `target`, with the middle joint pushed towards `pole`.
 * Everything is in the space of the upper bone's parent. Arms fold forwards, legs fold back.
 */
export function solveLimb(upper: Bone, lower: Bone, target: Vector3, pole: Vector3, upperLength: number, lowerLength: number, foldsBack: boolean) {
  reach.copy(target).sub(upper.position)
  const distance = clamp(reach.length(), Math.abs(upperLength - lowerLength) + 1e-3, (upperLength + lowerLength) * 0.999)
  aim.copy(reach).normalize()
  bendSide.copy(pole).addScaledVector(aim, -aim.dot(pole)).normalize()
  const corner = Math.acos(clamp((upperLength * upperLength + distance * distance - lowerLength * lowerLength) / (2 * upperLength * distance), -1, 1))
  upperAxis.copy(aim).multiplyScalar(Math.cos(corner)).addScaledVector(bendSide, Math.sin(corner))
  lowerAxis.copy(aim).multiplyScalar(distance).addScaledVector(upperAxis, -upperLength).normalize()
  const bend = Math.acos(clamp(upperAxis.dot(lowerAxis), -1, 1))
  // The bone's own z axis lies in the plane of the bend.
  forwardAxis.copy(lowerAxis).addScaledVector(upperAxis, -upperAxis.dot(lowerAxis))
  if (forwardAxis.lengthSq() < 1e-8) forwardAxis.copy(bendSide).negate()
  forwardAxis.normalize().multiplyScalar(foldsBack ? -1 : 1)
  upperAxis.negate()
  hingeAxis.crossVectors(upperAxis, forwardAxis)
  upper.quaternion.setFromRotationMatrix(basis.makeBasis(hingeAxis, upperAxis, forwardAxis))
  lower.rotation.x = foldsBack ? bend : -bend
}

/** Where an ankle is through one stride, written to `out`; returns the pitch of the foot. Planted feet travel back at exactly walking pace. */
export function footfall(cycle: number, duty: number, stride: number, lift: number, toeOff: number, kick: number, out: Vector3) {
  if (cycle < duty) {
    const through = cycle / duty
    const pitch = smoothstep(0.55, 1, through) * toeOff - (1 - smoothstep(0, 0.22, through)) * 0.28
    const peel = Math.max(pitch, 0)
    out.set(0, 0.13 * Math.sin(peel), stride * (0.5 - through) + 0.13 * (1 - Math.cos(peel)))
    return pitch
  }
  const through = (cycle - duty) / (1 - duty)
  const squared = through * through
  const cubed = squared * through
  const start = -stride / 2 + 0.13 * (1 - Math.cos(toeOff))
  const slope = -Math.min(1.1, (0.35 * (1 - duty)) / duty) * stride
  out.set(0, 0.13 * Math.sin(toeOff) * (1 - through) ** 2 + lift * Math.sin(Math.PI * through ** 0.8), (2 * cubed - 3 * squared + 1) * start + (cubed - 2 * squared + through) * slope + (3 * squared - 2 * cubed) * (stride / 2) + (cubed - squared) * slope)
  return mix(toeOff + kick * Math.sin(Math.PI * Math.min(1, through * 1.7)), -0.28, smoothstep(0.3, 1, through))
}
