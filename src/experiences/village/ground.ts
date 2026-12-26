import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three'
import { clamp, mix, smoothstep } from '../../core/math'
import { createNoise2D } from '../../core/noise'
import { Terrain } from '../fetch/terrain'
import { EDGE, GREAT_TREE, HOUSES, LAND_SIZE, landHeight, pathAt, POND, WATERFALL } from './layout'
import { createTiledNoise } from './paint'

const TEXELS = 1024
const COARSE = 176
const TILE = 256
const LIGHT_TEXELS = 256

/** Paints the ground once: grass, trodden paths, wet sand and the mossy bank. Alpha marks where grass grows. */
function paintGround(terrain: Terrain) {
  const noise = createNoise2D(5)
  const tiled = createTiledNoise(6)
  // Fine speckle is worked out once for a small square and repeated.
  const speckles = new Float32Array(TILE * TILE)
  const flecks = new Float32Array(TILE * TILE)
  for (let row = 0; row < TILE; row++) {
    for (let column = 0; column < TILE; column++) {
      speckles[row * TILE + column] = tiled((column / TILE) * 24, (row / TILE) * 24, 24) * 0.6 + tiled((column / TILE) * 60, (row / TILE) * 60, 60) * 0.4
      flecks[row * TILE + column] = tiled((column / TILE) * 64 + 0.5, (row / TILE) * 64 + 0.5, 64) * 0.5 + tiled(column / 2 + 9, row / 2, 64) * 0.5
    }
  }
  // Anything slow to work out is sampled coarsely and smoothed between: paths, broad patches of colour,
  // and the soft shade where houses and the Great Tree meet the ground.
  const side = COARSE + 1
  const paths = new Float32Array(side * side)
  const patches = new Float32Array(side * side)
  const shadows = new Float32Array(side * side)
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const x = (column / COARSE - 0.5) * LAND_SIZE
      const z = (row / COARSE - 0.5) * LAND_SIZE
      let shadow = 1 - 0.45 * Math.exp(-((Math.max(0, Math.hypot(x - GREAT_TREE.x, z - GREAT_TREE.z) - GREAT_TREE.radius * 1.6) / 1.6) ** 2))
      for (const house of HOUSES) shadow *= 1 - 0.42 * Math.exp(-((Math.max(0, Math.hypot(x - house.x, z - house.z) - house.radius * 1.15) / 0.9) ** 2))
      paths[row * side + column] = Math.hypot(x, z) < EDGE + 3 ? pathAt(x, z) : 0
      patches[row * side + column] = noise(x * 0.16, z * 0.16)
      shadows[row * side + column] = shadow * (1 + noise(x * 0.45 + 40, z * 0.45) * 0.07)
    }
  }

  // How steep the land is at each corner of its mesh: banks are bare, and nothing grows on them.
  const { cells, heights } = terrain
  const corners = cells + 1
  const slopes = new Float32Array(corners * corners)
  const cellSize = LAND_SIZE / cells
  for (let row = 0; row < corners; row++) {
    for (let column = 0; column < corners; column++) {
      const east = heights[row * corners + Math.min(column + 1, cells)] - heights[row * corners + Math.max(column - 1, 0)]
      const south = heights[Math.min(row + 1, cells) * corners + column] - heights[Math.max(row - 1, 0) * corners + column]
      slopes[row * corners + column] = Math.hypot(east, south) / (cellSize * 2)
    }
  }

  const texels = new Uint8Array(TEXELS * TEXELS * 4)
  const shades = {
    grass: new Color('#3f6b24'), meadow: new Color('#5c8c2f'), floor: new Color('#2f4a1e'),
    dirt: new Color('#aa8856'), worn: new Color('#c3a572'), damp: new Color('#7d6240'), pebble: new Color('#d9cfb4'),
    sand: new Color('#b09c6c'), earth: new Color('#4b3d28'), moss: new Color('#3e5a27'), crevice: new Color('#231c12'),
    litterA: new Color('#c79a3a'), litterB: new Color('#9c5a2c'),
  }
  const color = new Color()
  const layer = new Color()
  for (let row = 0; row < TEXELS; row++) {
    const z = ((row + 0.5) / TEXELS - 0.5) * LAND_SIZE
    const coarseRow = Math.min(((row + 0.5) / TEXELS) * COARSE, COARSE - 0.001)
    const top = Math.floor(coarseRow)
    const alongZ = coarseRow - top
    const cornerRow = Math.min(((row + 0.5) / TEXELS) * cells, cells - 0.001)
    const upper = Math.floor(cornerRow)
    for (let column = 0; column < TEXELS; column++) {
      const x = ((column + 0.5) / TEXELS - 0.5) * LAND_SIZE
      const coarseColumn = Math.min(((column + 0.5) / TEXELS) * COARSE, COARSE - 0.001)
      const left = Math.floor(coarseColumn)
      const alongX = coarseColumn - left
      const near = top * side + left
      const far = near + side
      const nearLeft = (1 - alongX) * (1 - alongZ)
      const nearRight = alongX * (1 - alongZ)
      const farLeft = (1 - alongX) * alongZ
      const farRight = alongX * alongZ
      const trodden = paths[near] * nearLeft + paths[near + 1] * nearRight + paths[far] * farLeft + paths[far + 1] * farRight
      const patch = patches[near] * nearLeft + patches[near + 1] * nearRight + patches[far] * farLeft + patches[far + 1] * farRight
      const shadow = shadows[near] * nearLeft + shadows[near + 1] * nearRight + shadows[far] * farLeft + shadows[far + 1] * farRight
      const speckle = speckles[(row % TILE) * TILE + (column % TILE)]
      const fleck = flecks[((row * 3) % TILE) * TILE + ((column * 3) % TILE)]
      const fromMiddle = Math.hypot(x, z)
      const fromPond = Math.hypot(x - POND.x, z - POND.z)

      // A ragged edge where grass creeps onto the path, and a worn stripe down its middle.
      const path = smoothstep(0.3, 0.62, trodden + (speckle - 0.5) * 0.5)
      const shore = fromPond < POND.radius + 1.2 ? 1 - smoothstep(POND.radius - 0.5, POND.radius + 0.7, fromPond + (speckle - 0.5) * 0.8) : 0
      const cornerColumn = Math.min(((column + 0.5) / TEXELS) * cells, cells - 0.001)
      const corner = upper * corners + Math.floor(cornerColumn)
      const slope = mix(mix(slopes[corner], slopes[corner + 1], cornerColumn % 1), mix(slopes[corner + corners], slopes[corner + corners + 1], cornerColumn % 1), cornerRow - upper)
      // Only true banks are bare: on a gentler rise the turf carries on, and the rock beds are drawn per pixel (paint.ts).
      const bank = slope > 0.8 ? smoothstep(1, 1.12, slope + (speckle - 0.5) * 0.08) : 0
      // Spray keeps the rock dark and the grass lush round the waterfall.
      const wet = Math.abs(x - WATERFALL.x) < 6 && Math.abs(z - WATERFALL.z) < 6 ? 1 - smoothstep(2, 5.5, Math.hypot(x - WATERFALL.x, z - WATERFALL.z - 0.6)) : 0

      color.copy(shades.grass).lerp(shades.meadow, clamp(0.45 + patch * 0.8 + (speckle - 0.5) * 0.5, 0, 1))
      if (fromMiddle > EDGE - 10) color.lerp(shades.floor, smoothstep(EDGE - 7, EDGE + 1, fromMiddle + patch * 3) * 0.8)
      if (path > 0) {
        layer.copy(shades.damp).lerp(shades.dirt, smoothstep(0.35, 0.8, trodden + (speckle - 0.5) * 0.3)).lerp(shades.worn, smoothstep(0.7, 1, trodden) * clamp(0.5 + patch * 0.9, 0, 1) * 0.7)
        if (fleck > 0.76) layer.lerp(shades.pebble, smoothstep(0.76, 0.82, fleck) * 0.3)
        else if (fleck < 0.27) layer.lerp(shades.damp, 0.35)
        color.lerp(layer, path)
      }
      if (shore > 0) color.lerp(shades.sand, shore)
      if (bank > 0) {
        const strata = 0.5 + 0.5 * Math.sin(terrain.heightAt(x, z) * 4.2 + patch * 4 + speckle * 3)
        layer.copy(shades.earth).lerp(shades.moss, clamp(0.35 + patch * 0.6 + speckle * 0.4, 0, 1)).lerp(shades.crevice, smoothstep(0.75, 1, strata) * 0.28)
        color.lerp(layer, bank)
      }
      // Fallen leaves gather beside the paths.
      const litter = fleck + patch * 0.05 + path * (1 - path) * 0.2 > 0.83 ? smoothstep(0.83, 0.88, fleck + patch * 0.05 + path * (1 - path) * 0.2) * (1 - bank) : 0
      if (litter > 0 && shore < 0.5) color.lerp(speckle > 0.5 ? shades.litterA : shades.litterB, litter * 0.45)
      color.multiplyScalar((0.9 + speckle * 0.2) * shadow * (1 - wet * 0.3))

      const texel = (row * TEXELS + column) * 4
      // Stored for display: a square root is close enough to the proper curve, and much quicker.
      texels[texel] = Math.min(Math.sqrt(color.r) * 255, 255)
      texels[texel + 1] = Math.min(Math.sqrt(color.g) * 255, 255)
      texels[texel + 2] = Math.min(Math.sqrt(color.b) * 255, 255)
      texels[texel + 3] = (1 - path) * (1 - shore) * (1 - bank) * 255
    }
  }
  const texture = new DataTexture(texels, TEXELS, TEXELS, RGBAFormat, UnsignedByteType)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

/** Lamplight baked into the ground: dozens of lanterns for the price of one texture read. Each lamp may have its own colour. */
export function paintLamplight(lamps: readonly { x: number; z: number; strength: number; tint?: string }[]) {
  const light = new Float32Array(LIGHT_TEXELS * LIGHT_TEXELS * 3)
  const tint = new Color()
  const texelSize = LAND_SIZE / LIGHT_TEXELS
  for (const lamp of lamps) {
    if (lamp.strength <= 0) continue
    if (lamp.tint) tint.set(lamp.tint).convertLinearToSRGB()
    else tint.setRGB(1, 0.62, 0.27)
    const middleColumn = (lamp.x / LAND_SIZE + 0.5) * LIGHT_TEXELS
    const middleRow = (lamp.z / LAND_SIZE + 0.5) * LIGHT_TEXELS
    const reach = Math.ceil(8 / texelSize)
    for (let row = Math.max(0, Math.floor(middleRow - reach)); row < Math.min(LIGHT_TEXELS, middleRow + reach); row++) {
      for (let column = Math.max(0, Math.floor(middleColumn - reach)); column < Math.min(LIGHT_TEXELS, middleColumn + reach); column++) {
        const x = ((column + 0.5) / LIGHT_TEXELS - 0.5) * LAND_SIZE
        const z = ((row + 0.5) / LIGHT_TEXELS - 0.5) * LAND_SIZE
        const glow = lamp.strength * Math.exp(-((x - lamp.x) ** 2 + (z - lamp.z) ** 2) / 7)
        const texel = (row * LIGHT_TEXELS + column) * 3
        light[texel] += tint.r * glow
        light[texel + 1] += tint.g * glow
        light[texel + 2] += tint.b * glow
      }
    }
  }
  const texels = new Uint8Array(LIGHT_TEXELS * LIGHT_TEXELS * 4)
  for (let texel = 0; texel < LIGHT_TEXELS * LIGHT_TEXELS; texel++) {
    // Bright spots ease off rather than clip, which keeps their colour.
    const brightest = Math.max(light[texel * 3], light[texel * 3 + 1], light[texel * 3 + 2], 1e-4)
    const eased = (1 - Math.exp(-brightest * 1.4)) / brightest
    texels.set([light[texel * 3] * eased * 255, light[texel * 3 + 1] * eased * 255, light[texel * 3 + 2] * eased * 255, 255], texel * 4)
  }
  const texture = new DataTexture(texels, LIGHT_TEXELS, LIGHT_TEXELS, RGBAFormat, UnsignedByteType)
  texture.magFilter = texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

export function createGround() {
  const terrain = new Terrain(landHeight, 252, LAND_SIZE)
  // The painted rows run north to south; a plane's own coordinates run the other way.
  const coordinates = terrain.mesh.geometry.getAttribute('uv')
  for (let index = 0; index < coordinates.count; index++) coordinates.setY(index, 1 - coordinates.getY(index))
  const paint = paintGround(terrain)
  terrain.mesh.material.map = paint
  return { terrain, paint }
}
