import { CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { createRandom } from '../../core/math'
import type { Biome } from './biomes'
import type { Obstacle } from './dog-brain'
import { TERRAIN_SIZE, type Terrain } from './terrain'

type Point = readonly [number, number]
const GLOW: Record<Biome['id'], string> = { meadow: '#4fd8f0', prairie: '#000000', twilight: '#3fd0ff', cherry: '#ffb45c', volcanic: '#ff4a12' }

function createLayer(texels: number, isColor: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = texels
  const context = canvas.getContext('2d')!
  // One unit is one metre, with the middle of the field at the origin.
  context.setTransform(texels / TERRAIN_SIZE, 0, 0, texels / TERRAIN_SIZE, texels / 2, texels / 2)
  context.lineCap = context.lineJoin = 'round'
  const texture = new CanvasTexture(canvas)
  // Rows run north to south, the way the grass reads them.
  texture.flipY = false
  if (isColor) texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.anisotropy = 4
  return { context, texture }
}

/**
 * The ground of each biome, painted when the biome is shown: its colour, where grass grows (alpha
 * of `cover`) and where light pools at night (`glow`).
 */
export function createGroundPaint(terrain: Terrain, isHigh: boolean) {
  const albedo = createLayer(isHigh ? 2048 : 1024, true)
  const cover = createLayer(512, false)
  const glow = createLayer(256, true)
  const uniforms = { uFarTint: { value: new Color() }, uCover: { value: cover.texture } }

  const coordinates = terrain.mesh.geometry.getAttribute('uv')
  for (let index = 0; index < coordinates.count; index++) coordinates.setY(index, 1 - coordinates.getY(index))
  const { material } = terrain.mesh
  material.color.set('#ffffff')
  material.map = albedo.texture
  material.emissiveMap = glow.texture
  material.emissive.set('#ffffff')
  // Far off, where blades are no longer drawn, the ground takes the colour the grass would have.
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform vec3 uFarTint;
        uniform sampler2D uCover;
        float grain(vec2 at) {
          vec2 cell = floor(at);
          vec2 within = at - cell;
          within *= within * (3.0 - 2.0 * within);
          vec4 corners = fract(sin(vec4(dot(cell, vec2(127.1, 311.7)), dot(cell + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(cell + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(cell + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
          return mix(mix(corners.x, corners.y, within.x), mix(corners.z, corners.w, within.x), within.y);
        }`)
      // Close to the eye the painting is read through a little noise, which frays the edge of a path the way
      // trodden earth does, and is given a fine grain of its own, so it never looks like a stretched picture.
      .replace('#include <map_fragment>', /* glsl */ `
        vec2 metres = vMapUv * ${TERRAIN_SIZE.toFixed(1)};
        float near = 1.0 - smoothstep(9.0, 24.0, length(vViewPosition));
        vec2 fray = (vec2(grain(metres * 2.6), grain(metres * 2.6 + 37.0)) - 0.5) * 0.3 + (vec2(grain(metres * 9.0 + 11.0), grain(metres * 9.0 + 71.0)) - 0.5) * 0.09;
        diffuseColor *= texture2D(map, vMapUv + fray * near / ${TERRAIN_SIZE.toFixed(1)});
        diffuseColor.rgb *= 1.0 + (grain(metres * 14.0) + grain(metres * 47.0) - 1.0) * 0.16 * near;
        diffuseColor.rgb = mix(diffuseColor.rgb, uFarTint, smoothstep(12.0, 34.0, length(vViewPosition)) * 0.6 * texture2D(uCover, vMapUv).a);`)
  }

  const spot = (context: CanvasRenderingContext2D, x: number, z: number, radius: number, color: string, strength: number) => {
    const fill = context.createRadialGradient(x, z, 0, x, z, radius)
    fill.addColorStop(0, color)
    fill.addColorStop(1, 'rgba(0,0,0,0)')
    context.globalAlpha = strength
    context.fillStyle = fill
    context.fillRect(x - radius, z - radius, radius * 2, radius * 2)
    context.globalAlpha = 1
  }
  const stroke = (context: CanvasRenderingContext2D, points: readonly Point[], width: number, color: string, strength: number, isCurved = false) => {
    context.beginPath()
    context.moveTo(...points[0])
    // A curved line bends through the middle of each leg, so a path has no corners.
    for (let index = 1; index < points.length; index++) {
      const [x, z] = points[index]
      const last = index === points.length - 1
      if (!isCurved) context.lineTo(x, z)
      else context.quadraticCurveTo(x, z, last ? x : (x + points[index + 1][0]) / 2, last ? z : (z + points[index + 1][1]) / 2)
    }
    context.strokeStyle = color
    context.globalAlpha = strength
    context.lineWidth = width
    context.stroke()
    context.globalAlpha = 1
  }
  /** Removes grass: softly round a point, or along a line. */
  const bare = (draw: () => void) => {
    cover.context.globalCompositeOperation = 'destination-out'
    draw()
    cover.context.globalCompositeOperation = 'source-over'
  }
  const trail = (points: readonly Point[], width: number, color: string, wear = 0.8) => {
    // Several widths, each a little stronger, shade the edge off instead of stepping it.
    for (let band = 0; band < 5; band++) stroke(albedo.context, points, width * (2.1 - band * 0.28), color, 0.3, true)
    bare(() => {
      for (let band = 0; band < 4; band++) stroke(cover.context, points, width * (2.3 - band * 0.37), '#000', wear * 0.45, true)
    })
  }
  const wander = (from: Point, heading: number, steps: number, stride: number, random: () => number) => {
    const points: Point[] = [from]
    let [x, z] = from
    for (let step = 0; step < steps; step++) {
      heading += (random() - 0.5) * 1.3
      x += Math.cos(heading) * stride * (0.6 + random() * 0.8)
      z += Math.sin(heading) * stride * (0.6 + random() * 0.8)
      points.push([x, z])
    }
    return points
  }

  const shade = new Color()
  const blend = (first: string, second: string, amount: number) => `#${shade.set(first).lerp(new Color(second), amount).getHexString()}`

  return {
    uniforms, glow: glow.texture, cover: cover.texture,
    paint(biome: Biome, obstacles: readonly Obstacle[], lights: readonly { x: number; z: number; radius: number }[]) {
      const random = createRandom(biome.id.length * 97 + 5)
      const half = TERRAIN_SIZE / 2
      const anywhere = (): Point => [(random() - 0.5) * TERRAIN_SIZE, (random() - 0.5) * TERRAIN_SIZE]
      const land = albedo.context
      land.fillStyle = biome.ground
      land.fillRect(-half, -half, TERRAIN_SIZE, TERRAIN_SIZE)
      cover.context.clearRect(-half, -half, TERRAIN_SIZE, TERRAIN_SIZE)
      cover.context.fillStyle = '#fff'
      cover.context.fillRect(-half, -half, TERRAIN_SIZE, TERRAIN_SIZE)
      glow.context.fillStyle = '#000'
      glow.context.fillRect(-half, -half, TERRAIN_SIZE, TERRAIN_SIZE)

      // Mottled earth: broad patches, then fine speckle.
      const tones = [blend(biome.ground, biome.tip, 0.35), blend(biome.ground, '#000000', 0.4), blend(biome.ground, biome.dirt, 0.5), blend(biome.ground, biome.base, 0.6)]
      for (let patch = 0; patch < 240; patch++) spot(land, ...anywhere(), 2 + random() * 6, tones[patch % tones.length], 0.22 + random() * 0.25)
      for (let fleck = 0; fleck < 5000; fleck++) {
        land.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.12)'
        land.fillRect(...anywhere(), 0.1 + random() * 0.25, 0.1 + random() * 0.25)
      }

      // Worn earth where the thrower and the dog stand, and bare ground under whatever is planted.
      for (const [x, z, radius] of [[0, 10.6, 3.4], [-1.1, 7.4, 2.2]]) {
        spot(land, x, z, radius, biome.dirt, 0.75)
        bare(() => spot(cover.context, x, z, radius, '#000', 0.62))
      }
      for (const obstacle of obstacles) {
        spot(land, obstacle.x, obstacle.z, obstacle.radius + 1.1, blend(biome.dirt, '#000000', 0.35), 0.8)
        bare(() => spot(cover.context, obstacle.x, obstacle.z, obstacle.radius + 0.9, '#000', 0.8))
      }

      if (biome.id === 'meadow') {
        // A footpath out to the standing stones, and clover.
        trail([[0.4, 13], [-1.6, 6.5], [1.4, -1.5], [-1.2, -9.5], [2.4, -17.5], [4.6, -23.5]], 0.8, biome.dirt)
        for (let clover = 0; clover < 40; clover++) spot(land, ...anywhere(), 1 + random() * 2.2, '#6dbf4a', 0.5)
      } else if (biome.id === 'prairie') {
        // Fields on the far slopes, in strips: stubble, fallow and one of canola.
        land.save()
        land.beginPath()
        land.rect(-half, -half, TERRAIN_SIZE, TERRAIN_SIZE)
        land.arc(0, 0, 33, 0, Math.PI * 2)
        land.clip('evenodd')
        land.rotate(0.35)
        land.globalAlpha = 0.45
        for (let strip = -12; strip < 12; strip++) {
          land.fillStyle = ['#c9a94e', '#8f7a34', '#b7a04a', '#e3c63c', '#9c8a44'][(strip + 12) % 5]
          land.fillRect(-80, strip * 6.5, 160, 6.5)
        }
        land.restore()
        for (let stubble = 0; stubble < 50; stubble++) spot(land, ...anywhere(), 1.5 + random() * 3, '#d9bf6a', 0.35)
        // A farm track: two ruts that wander across the field.
        for (const offset of [-0.8, 0.8]) {
          trail(Array.from({ length: 26 }, (_, index): Point => [-50 + index * 4, -9 + offset + Math.sin(index * 0.5) * 3 - index * 0.22]), 0.5, biome.dirt, 0.95)
        }
      } else if (biome.id === 'twilight') {
        // Fairy rings that light up at night.
        for (let ring = 0; ring < 9; ring++) {
          const [x, z] = anywhere()
          if (Math.hypot(x, z) > 36 || Math.hypot(x, z - 10) < 5) continue
          const radius = 1.1 + random() * 1.4
          const circle = Array.from({ length: 25 }, (_, index): Point => [x + Math.cos(index * 0.2618) * radius, z + Math.sin(index * 0.2618) * radius])
          stroke(glow.context, circle, 0.9, ring % 2 ? '#3fe8ff' : '#e85cff', 0.4)
          stroke(glow.context, circle, 0.3, '#c8ffff', 0.9)
          bare(() => stroke(cover.context, circle, 0.5, '#000', 0.55))
        }
        for (let moss = 0; moss < 50; moss++) spot(land, ...anywhere(), 1 + random() * 3, '#2fa88a', 0.4)
      } else if (biome.id === 'cherry') {
        // Stepping stones to the gate, and fallen petals in drifts.
        for (let step = 0; step < 34; step++) {
          const z = 12.5 - step * 1.12
          const x = 0.3 + Math.sin(step * 0.33) * 1.5 + (step / 34) ** 2 * 4
          land.fillStyle = step % 2 ? '#8f8c84' : '#7f7c75'
          land.beginPath()
          land.ellipse(x, z, 0.42, 0.3, step, 0, Math.PI * 2)
          land.fill()
          bare(() => spot(cover.context, x, z, 0.7, '#000', 1))
        }
        for (let drift = 0; drift < 150; drift++) spot(land, ...anywhere(), 0.8 + random() * 2.4, drift % 3 ? '#ffb3d1' : '#fff0f5', 0.5)
      } else {
        // Cracks with lava in them.
        for (let crack = 0; crack < 15; crack++) {
          const from = anywhere()
          if (Math.hypot(from[0], from[1] - 10) < 7 || Math.hypot(from[0], from[1]) > 40) continue
          const lines = [wander(from, random() * 6.28, 7 + Math.floor(random() * 7), 1.8, random)]
          lines.push(wander(lines[0][3], random() * 6.28, 4, 1.4, random), wander(lines[0][5], random() * 6.28, 3, 1.2, random))
          for (const line of lines) {
            stroke(land, line, 1.5, '#0c0909', 0.75)
            stroke(land, line, 0.28, '#ff6a1c', 1)
            stroke(glow.context, line, 2.6, '#ff3a08', 0.16)
            stroke(glow.context, line, 0.9, '#ff5a14', 0.5)
            stroke(glow.context, line, 0.3, '#ffc060', 1)
            bare(() => stroke(cover.context, line, 1.5, '#000', 0.9))
          }
        }
        for (let scorch = 0; scorch < 40; scorch++) spot(land, ...anywhere(), 1.5 + random() * 3, '#3a2a26', 0.45)
      }

      glow.context.globalCompositeOperation = 'lighter'
      for (const light of lights) spot(glow.context, light.x, light.z, light.radius, GLOW[biome.id], 0.85)
      glow.context.globalCompositeOperation = 'source-over'
      albedo.texture.needsUpdate = cover.texture.needsUpdate = glow.texture.needsUpdate = true
    },
    dispose() {
      // The ground's own material frees `albedo` and `glow`; the cover is only held by uniforms.
      cover.texture.dispose()
    },
  }
}
