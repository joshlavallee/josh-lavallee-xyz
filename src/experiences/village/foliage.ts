import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, IcosahedronGeometry, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector3 } from 'three'
import { createRandom } from '../../core/math'

/** Quarters of the leaf sheet. */
export const TILE = { leaves: 0, fern: 1, flowers: 2, vine: 3 } as const
const CELL = 512

type Random = () => number

function drawLeaf(context: CanvasRenderingContext2D, x: number, y: number, angle: number, length: number, width: number, base: string, tip: string) {
  context.save()
  context.translate(x, y)
  context.rotate(angle)
  const fill = context.createLinearGradient(0, 0, 0, length)
  fill.addColorStop(0, base)
  fill.addColorStop(1, tip)
  context.fillStyle = fill
  context.beginPath()
  context.moveTo(0, 0)
  context.bezierCurveTo(width, length * 0.25, width * 0.8, length * 0.75, 0, length)
  context.bezierCurveTo(-width * 0.8, length * 0.75, -width, length * 0.25, 0, 0)
  context.fill()
  context.strokeStyle = 'rgba(255,255,255,0.16)'
  context.lineWidth = Math.max(1, width * 0.09)
  context.beginPath()
  context.moveTo(0, length * 0.1)
  context.lineTo(0, length * 0.86)
  context.stroke()
  context.restore()
}

const grey = (light: number, warmth = 0) => `hsl(${92 - warmth * 30} ${16 + Math.abs(warmth) * 20}% ${light}%)`

/** A loose ball of leaves, light on the outside. Painted pale so each tree can tint it. */
function paintLeaves(context: CanvasRenderingContext2D, random: Random) {
  for (let leaf = 0; leaf < 64; leaf++) {
    const depth = leaf / 64 // drawn back to front: the last leaves are the brightest
    const angle = random() * Math.PI * 2
    const reach = Math.sqrt(random()) * CELL * 0.27
    const length = CELL * (0.17 + random() * 0.08)
    const light = 34 + depth * 46 + random() * 14
    drawLeaf(context, CELL / 2 + Math.cos(angle) * reach, CELL / 2 + Math.sin(angle) * reach, angle - Math.PI / 2 + (random() - 0.5) * 1.5, length, length * (0.36 + random() * 0.12), grey(light - 16, random() - 0.5), grey(Math.min(light + 6, 97), random() - 0.3))
  }
}

/** One fern frond, base at the bottom. */
function paintFern(context: CanvasRenderingContext2D, random: Random) {
  context.strokeStyle = grey(52)
  context.lineWidth = 7
  context.beginPath()
  context.moveTo(CELL / 2, CELL * 0.97)
  context.lineTo(CELL / 2, CELL * 0.06)
  context.stroke()
  for (let pair = 0; pair < 19; pair++) {
    const along = pair / 18
    const y = CELL * (0.93 - along * 0.85)
    const length = CELL * 0.42 * Math.sin(Math.min(1, along * 1.15 + 0.12) * Math.PI * 0.95) + 8
    for (const side of [-1, 1]) {
      const light = 62 + random() * 22 + along * 8
      drawLeaf(context, CELL / 2, y, side * (-1.15 - along * 0.35) + (random() - 0.5) * 0.12, length, length * 0.19 + 5, grey(light - 20, 0.2), grey(light, 0.35))
    }
  }
  drawLeaf(context, CELL / 2, CELL * 0.1, Math.PI, CELL * 0.07, 9, grey(70), grey(88))
}

/** A low bush in its true colours, dotted with blossom. */
function paintFlowers(context: CanvasRenderingContext2D, random: Random) {
  for (let leaf = 0; leaf < 70; leaf++) {
    const angle = random() * Math.PI * 2
    const reach = Math.sqrt(random()) * CELL * 0.31
    const length = CELL * (0.1 + random() * 0.07)
    const light = 20 + (leaf / 70) * 20 + random() * 8
    drawLeaf(context, CELL / 2 + Math.cos(angle) * reach, CELL / 2 + Math.sin(angle) * reach, angle - Math.PI / 2 + (random() - 0.5) * 1.6, length, length * 0.34, `hsl(${100 + random() * 20} 46% ${light - 8}%)`, `hsl(${88 + random() * 20} 52% ${light + 6}%)`)
  }
  const petals = ['#fff6f0', '#ffd0e0', '#ffe27a', '#d9c8ff', '#ff9fb4', '#ffffff']
  for (let flower = 0; flower < 16; flower++) {
    const angle = random() * Math.PI * 2
    const reach = Math.sqrt(random()) * CELL * 0.34
    const x = CELL / 2 + Math.cos(angle) * reach
    const y = CELL / 2 + Math.sin(angle) * reach
    const size = CELL * (0.028 + random() * 0.02)
    context.fillStyle = petals[flower % petals.length]
    for (let petal = 0; petal < 5; petal++) {
      context.beginPath()
      context.ellipse(x + Math.cos(petal * 1.257 + flower) * size, y + Math.sin(petal * 1.257 + flower) * size, size * 0.82, size * 0.6, petal * 1.257 + flower, 0, Math.PI * 2)
      context.fill()
    }
    context.fillStyle = '#f2a922'
    context.beginPath()
    context.arc(x, y, size * 0.5, 0, Math.PI * 2)
    context.fill()
  }
}

/** Strands of ivy hanging from the top edge. */
function paintVine(context: CanvasRenderingContext2D, random: Random) {
  for (let strand = 0; strand < 7; strand++) {
    const top = CELL * (0.14 + (strand / 6) * 0.72)
    const drop = CELL * (0.45 + random() * 0.5)
    const swing = (random() - 0.5) * CELL * 0.12
    const placeAt = (along: number) => ({ x: top + Math.sin(along * 5 + strand) * CELL * 0.025 + swing * along, y: 4 + along * drop })
    context.strokeStyle = grey(38, 0.3)
    context.lineWidth = 4
    context.beginPath()
    for (let step = 0; step <= 16; step++) context.lineTo(placeAt(step / 16).x, placeAt(step / 16).y)
    context.stroke()
    const leaves = Math.round(drop / 19)
    for (let leaf = 0; leaf < leaves; leaf++) {
      const along = (leaf + random() * 0.5) / leaves
      const { x, y } = placeAt(along)
      const length = CELL * (0.085 - along * 0.03 + random() * 0.02)
      const light = 52 + random() * 30 + along * 12
      drawLeaf(context, x, y, (leaf % 2 ? 1 : -1) * (0.75 + random() * 0.5), length, length * 0.42, grey(light - 22, random() * 0.4), grey(Math.min(light, 96), random() * 0.5))
    }
  }
}

/** Paints all four kinds of leaf into one sheet. */
function paintLeafSheet() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = CELL * 2
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  const random = createRandom(27)
  ;[paintLeaves, paintFern, paintFlowers, paintVine].forEach((paint, tile) => {
    context.save()
    context.translate((tile % 2) * CELL, Math.floor(tile / 2) * CELL)
    context.beginPath()
    context.rect(4, 4, CELL - 8, CELL - 8)
    context.clip()
    paint(context, random)
    context.restore()
  })
  // Clear texels keep a leafy colour, so no dark fringe shows where a leaf's edge is blended.
  const { data } = context.getImageData(0, 0, CELL * 2, CELL * 2)
  for (let texel = 0; texel < data.length; texel += 4) {
    if (data[texel + 3] > 0) continue
    const isBush = texel / 4 % (CELL * 2) < CELL && texel / 4 >= CELL * 2 * CELL
    data.set(isBush ? [58, 96, 40] : [150, 168, 130], texel)
  }
  const texture = new DataTexture(new Uint8Array(data.buffer), CELL * 2, CELL * 2, RGBAFormat, UnsignedByteType)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

interface Card { corners: Vector3[]; normals: Vector3[]; shades: number[]; /** Corner coordinates within its quarter of the sheet, 0 to 1. */ coordinates: [number, number][] }

function buildCards(cards: readonly Card[], tile: number) {
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const coordinates: number[] = []
  const indices: number[] = []
  cards.forEach((card, cardIndex) => {
    card.corners.forEach((corner, cornerIndex) => {
      positions.push(corner.x, corner.y, corner.z)
      normals.push(card.normals[cornerIndex].x, card.normals[cornerIndex].y, card.normals[cornerIndex].z)
      colors.push(card.shades[cornerIndex], card.shades[cornerIndex], card.shades[cornerIndex])
      coordinates.push(((tile % 2) + 0.01 + card.coordinates[cornerIndex][0] * 0.98) / 2, (Math.floor(tile / 2) + 0.01 + card.coordinates[cornerIndex][1] * 0.98) / 2)
    })
    const first = cardIndex * 4
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(coordinates), 2))
  geometry.setIndex(indices)
  return geometry
}

const SQUARE: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]

/**
 * A ball of leaf cards about one metre in radius. Every card is lit as if it were part of a
 * sphere, which is what makes a handful of flat cards read as one soft, rounded mass.
 */
export function createClumpShape(count: number, seed: number) {
  const random = createRandom(seed)
  const cards: Card[] = []
  const randomDirection = () => new Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize()
  for (let card = 0; card < count; card++) {
    // Spread evenly round the ball, then loosened.
    const height = 1 - ((card + 0.5) / count) * 1.5
    const turn = card * 2.39996
    const outward = new Vector3(Math.cos(turn) * Math.sqrt(1 - height * height), height, Math.sin(turn) * Math.sqrt(1 - height * height))
    const middle = outward.clone().multiplyScalar(0.5 + random() * 0.32).multiply(new Vector3(1, 0.82, 1))
    const facing = outward.clone().addScaledVector(randomDirection(), 0.55).normalize()
    const across = new Vector3().crossVectors(facing, randomDirection()).normalize()
    const upward = new Vector3().crossVectors(facing, across)
    const size = 0.56 + random() * 0.26
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sideways, vertical]) => middle.clone().addScaledVector(across, sideways * size).addScaledVector(upward, vertical * size))
    cards.push({
      corners,
      normals: corners.map((corner) => corner.clone().multiply(new Vector3(1, 1.15, 1)).addScaledVector(outward, 0.6).add(new Vector3(0, 0.25, 0)).normalize()),
      shades: corners.map((corner) => Math.min(1.12, Math.max(0.42, 0.42 + corner.length() * 0.42 + corner.y * 0.26))),
      coordinates: SQUARE,
    })
  }
  return buildCards(cards, TILE.leaves)
}

/** A rosette of arching fronds. */
export function createFernShape(seed: number) {
  const random = createRandom(seed)
  const cards: Card[] = []
  const fronds = 9
  for (let frond = 0; frond < fronds; frond++) {
    const isYoung = frond >= 6 // a few upright ones in the middle
    const turn = (frond / (isYoung ? 3 : 6)) * Math.PI * 2 + random() * 0.5
    const length = isYoung ? 0.7 : 1.05 + random() * 0.25
    const lift = isYoung ? 0.95 : 0.5 + random() * 0.15
    const out = new Vector3(Math.sin(turn), 0, Math.cos(turn))
    const side = new Vector3(out.z, 0, -out.x)
    const pieces = 3
    const spine = (along: number) => out.clone().multiplyScalar(along * length * (isYoung ? 0.45 : 1)).setY(0.04 + Math.sin(along * (isYoung ? 1.7 : 2.5)) * lift)
    for (let piece = 0; piece < pieces; piece++) {
      const [start, end] = [piece / pieces, (piece + 1) / pieces]
      const halfWidth = isYoung ? 0.17 : 0.27
      const corners = [spine(start).addScaledVector(side, -halfWidth), spine(start).addScaledVector(side, halfWidth), spine(end).addScaledVector(side, halfWidth), spine(end).addScaledVector(side, -halfWidth)]
      const normal = new Vector3(0, 1, 0).addScaledVector(out, 0.35).normalize()
      cards.push({
        corners, normals: corners.map(() => normal),
        shades: [start, start, end, end].map((along) => 0.55 + along * 0.55),
        coordinates: [[0.08, 1 - start], [0.92, 1 - start], [0.92, 1 - end], [0.08, 1 - end]],
      })
    }
  }
  return buildCards(cards, TILE.fern)
}

/** A curtain of ivy that hangs two metres down from where it is placed. */
export function createVineShape() {
  const cards: Card[] = []
  for (const turn of [0, 1.05, 2.1]) {
    const across = new Vector3(Math.cos(turn), 0, Math.sin(turn))
    const corners = [across.clone().multiplyScalar(-0.6), across.clone().multiplyScalar(0.6), across.clone().multiplyScalar(0.6).setY(-2), across.clone().multiplyScalar(-0.6).setY(-2)]
    cards.push({ corners, normals: corners.map((corner) => corner.clone().setY(0.9).normalize()), shades: [0.7, 0.7, 1.05, 1.05], coordinates: [[0, 0], [1, 0], [1, 1], [0, 1]] })
  }
  return buildCards(cards, TILE.vine)
}

/** The dark heart of a clump: it hides the sky behind the leaves and casts the tree's shadow. */
export function createCoreShape() {
  const core = new IcosahedronGeometry(0.66, 0)
  core.deleteAttribute('uv')
  const positions = core.getAttribute('position')
  // Lit as a ball rather than as twenty flat faces.
  core.setAttribute('normal', new BufferAttribute(Float32Array.from(positions.array, (value) => value / 0.66), 3))
  const colors = new Float32Array(positions.count * 3)
  for (let index = 0; index < positions.count; index++) colors.fill(0.55 + 0.45 * Math.max(0, positions.getY(index) / 0.66), index * 3, index * 3 + 3)
  core.setAttribute('color', new BufferAttribute(colors, 3))
  return core.scale(1, 0.8, 1)
}

/** Leaves, ferns and vines share one painted sheet and one way of moving in the wind. */
export function createFoliage() {
  const texture = paintLeafSheet()
  const uniforms = { uTime: { value: 0 }, uSway: { value: 1 } }
  /**
   * `isTiled` lets each instance choose its quarter of the sheet through an `aTile` attribute.
   * `bend` is how far the tips move, in metres.
   */
  const material = (isTiled: boolean, bend: number) => {
    const leaves = new MeshLambertMaterial({ map: texture, vertexColors: true, side: DoubleSide, alphaTest: 0.4 }) // the shader sets its own threshold; this switches the test on
    leaves.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime, uSway;\n${isTiled ? 'attribute float aTile;' : ''}`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n${isTiled ? 'vMapUv += vec2(mod(aTile, 2.0), floor(aTile * 0.5)) * 0.5;' : ''}`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 rootPlace = instanceMatrix[3].xyz;
            float rootSize = length(instanceMatrix[0].xyz);
          #else
            vec3 rootPlace = vec3(0.0);
            float rootSize = 1.0;
          #endif
          float gust = 0.6 + 0.4 * sin(uTime * 0.6 + rootPlace.x * 0.21 + rootPlace.z * 0.17);
          vec3 drift = vec3(sin(uTime * 1.3 + rootPlace.x + position.y * 2.1 + position.z), sin(uTime * 1.7 + rootPlace.z * 1.3 + position.x * 2.4) * 0.45, cos(uTime * 1.1 + rootPlace.z + position.x * 1.7 + position.y));
          transformed += drift * gust * ${bend.toFixed(3)} * uSway * ${isTiled ? '1.0' : 'abs(position.y) * 1.4'} / sqrt(rootSize);`)
      shader.fragmentShader = shader.fragmentShader
        // Both faces of a card take the light of the rounded mass they belong to.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        // Far away the leaves close up into one soft shape, which stops them sparkling.
        .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < mix(0.4, 0.1, smoothstep(12.0, 34.0, length(vViewPosition)))) discard;')
    }
    leaves.customProgramCacheKey = () => `leaves ${isTiled} ${bend}`
    return leaves
  }
  return { texture, uniforms, material }
}
