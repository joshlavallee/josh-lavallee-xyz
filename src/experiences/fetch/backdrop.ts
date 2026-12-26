import { BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial } from 'three'
import { createRandom } from '../../core/math'
import type { Biome } from './biomes'

const STEPS = 256
const RADII = [84, 118, 165]
/** How far each layer has faded into the air: the further, the paler. */
const HAZE = [0.16, 0.36, 0.56]
/** Where the far peak stands, as a turn from straight ahead. */
export const PEAK_TURN = 0.2
export const PEAK_RADIUS = RADII[2]

/** Heights of one layer of hills all the way round, for a biome. */
function outline(biome: Biome, layer: number, target: Float32Array) {
  const random = createRandom(900 + layer * 31)
  const waves = Array.from({ length: 7 }, (_, index) => ({ turns: 2 + index * 2 + Math.floor(random() * 2), phase: random() * 6.28, size: 1 / (1 + index * 0.75) }))
  const { peak } = biome
  for (let step = 0; step < STEPS; step++) {
    const turn = (step / STEPS) * Math.PI * 2
    let rolling = 0
    let sharp = 0
    for (const wave of waves) {
      const swing = Math.sin(turn * wave.turns + wave.phase)
      rolling += swing * wave.size
      sharp += (1 - Math.abs(swing) * 2) * wave.size
    }
    const shape = rolling * (1 - biome.jagged) * 0.3 + sharp * biome.jagged * 0.42
    let height = biome.ridges[layer] * (1 + shape * (0.3 + biome.jagged * 0.25))
    if (peak && layer === 2) {
      const away = Math.atan2(Math.sin(turn - PEAK_TURN), Math.cos(turn - PEAK_TURN)) / peak.width
      const cone = peak.height * Math.exp(-1.6 * Math.abs(away) ** 1.5)
      // A crater flattens the top and dips in the middle.
      const rim = peak.height * (1 - peak.crater * 0.42)
      const mouth = cone > rim ? rim - (cone - rim) * 0.5 : cone
      height = Math.max(height, mouth * (1 + shape * 0.05))
    }
    target[step] = height
  }
}

/** Three rings of far hills beyond the field, with a snow cap or a lit crater where the biome has a peak. */
export function createBackdrop(biome: Biome) {
  const group = new Group()
  const uniforms = {
    uRidge: { value: new Color() }, uHaze: { value: new Color() }, uCap: { value: new Color() },
    uCapLine: { value: 1000 }, uCapGlow: { value: 0 },
  }
  const layers = RADII.map((radius, layer) => {
    const positions = new Float32Array((STEPS + 1) * 2 * 3)
    const ups = new Float32Array((STEPS + 1) * 2)
    const indices: number[] = []
    for (let step = 0; step <= STEPS; step++) {
      const turn = (step / STEPS) * Math.PI * 2
      for (const row of [0, 1]) {
        positions.set([Math.sin(turn) * radius, -4, -Math.cos(turn) * radius], (step * 2 + row) * 3)
        ups[step * 2 + row] = row
      }
      if (step < STEPS) indices.push(step * 2, step * 2 + 2, step * 2 + 1, step * 2 + 1, step * 2 + 2, step * 2 + 3)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    geometry.setAttribute('aUp', new BufferAttribute(ups, 1))
    geometry.setIndex(indices)
    const mesh = new Mesh(geometry, new ShaderMaterial({
      fog: false,
      uniforms: { ...uniforms, uFade: { value: HAZE[layer] } },
      vertexShader: /* glsl */ `
        attribute float aUp;
        varying float vUp;
        varying float vHeight;
        varying float vTurn;
        void main() {
          vUp = aUp;
          vHeight = position.y;
          vTurn = atan(position.x, -position.z);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uRidge, uHaze, uCap;
        uniform float uFade, uCapLine, uCapGlow;
        varying float vUp;
        varying float vHeight;
        varying float vTurn;
        void main() {
          // Mist pools at the foot of each ridge.
          float mist = 1.0 - smoothstep(0.25, 0.95, vUp);
          vec3 color = mix(uRidge * (0.8 + 0.3 * vUp), uHaze, clamp(uFade + mist * (1.0 - uFade) * 0.6, 0.0, 1.0));
          float ragged = sin(vTurn * 90.0) * 1.2 + sin(vTurn * 37.0) * 2.0;
          float cap = smoothstep(uCapLine + ragged - 1.5, uCapLine + ragged + 2.5, vHeight);
          color = mix(color, mix(uCap, uHaze, uFade * 0.35 * (1.0 - uCapGlow)), cap);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    mesh.frustumCulled = false
    group.add(mesh)
    const heights = new Float32Array(STEPS)
    const target = new Float32Array(STEPS)
    outline(biome, layer, target)
    heights.set(target)
    return { mesh, heights, target, positions: geometry.getAttribute('position') as BufferAttribute }
  })
  const write = () => {
    for (const { heights, positions } of layers) {
      for (let step = 0; step <= STEPS; step++) positions.setY(step * 2 + 1, heights[step % STEPS])
      positions.needsUpdate = true
    }
  }
  write()
  let isSettled = true

  return {
    group, uniforms,
    aim(next: Biome) {
      layers.forEach(({ target }, layer) => outline(next, layer, target))
      isSettled = false
    },
    update(delta: number) {
      if (isSettled) return
      const blend = 1 - Math.exp(-3 * delta)
      let furthest = 0
      for (const { heights, target } of layers) {
        for (let step = 0; step < STEPS; step++) {
          heights[step] += (target[step] - heights[step]) * blend
          furthest = Math.max(furthest, Math.abs(target[step] - heights[step]))
        }
      }
      isSettled = furthest < 0.02
      write()
    },
  }
}
