import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from 'three'
import { mix } from '../../core/math'
import { POND_LEVEL, WATERFALL } from './layout'

type GroundAt = (x: number, z: number) => number

/** Where the brook rises, well back from the edge, and the bends it takes on its way to the fall. */
const BROOK: readonly (readonly [number, number])[] = [[-22.6, -9.6], [-21.2, -7.4], [-19.4, -6.2], [-18.6, -4.6]]
const POOL = { radius: 2.1, back: 2.5 }

/**
 * Running water: a brook that rises among rocks, a pool it fills, and the sheet that drops
 * from the pool's lip into the pond. All one mesh. `kind` 0 lies on the ground and 1 falls.
 */
export function createWaterfall(groundAt: GroundAt) {
  const positions: number[] = []
  const flows: number[] = [] // metres along the water, and -1 to 1 across it
  const kinds: number[] = []
  const indices: number[] = []
  /** A strip of water through a line of cross-sections, each given as its left and right bank. */
  const strip = (rows: readonly { left: readonly [number, number, number]; right: readonly [number, number, number]; along: number }[], kind: number, columns: number) => {
    const first = positions.length / 3
    rows.forEach(({ left, right, along }) => {
      for (let column = 0; column <= columns; column++) {
        const across = column / columns
        positions.push(mix(left[0], right[0], across), mix(left[1], right[1], across), mix(left[2], right[2], across))
        flows.push(along, across * 2 - 1)
        kinds.push(kind)
      }
    })
    for (let row = 0; row < rows.length - 1; row++) for (let column = 0; column < columns; column++) {
      const corner = first + row * (columns + 1) + column
      indices.push(corner, corner + columns + 1, corner + 1, corner + 1, corner + columns + 1, corner + columns + 2)
    }
  }

  const { x: middle, width, top } = WATERFALL
  // The lip is where the ground first drops away towards the pond.
  let lip = WATERFALL.z - 3
  while (groundAt(middle, lip + 0.2) > top - 0.25 && lip < WATERFALL.z + 3) lip += 0.2
  const surface = top + 0.3
  const foot = POND_LEVEL - 0.3
  const pool = { x: middle, z: lip - POOL.back }

  // The brook: lying on the land from the spring to the pool.
  const course = [...BROOK, [pool.x - 0.5, pool.z - POOL.radius * 0.6] as const]
  const brook = []
  let travelled = 0
  for (let piece = 0; piece <= (course.length - 1) * 6; piece++) {
    const section = Math.min(Math.floor(piece / 6), course.length - 2)
    const amount = piece / 6 - section
    const x = mix(course[section][0], course[section + 1][0], amount)
    const z = mix(course[section][1], course[section + 1][1], amount)
    const alongX = course[section + 1][0] - course[section][0]
    const alongZ = course[section + 1][1] - course[section][1]
    const length = Math.hypot(alongX, alongZ)
    const half = 0.38 + 0.3 * (piece / ((course.length - 1) * 6)) + Math.sin(piece * 1.7) * 0.07
    const bank = (side: number): [number, number, number] => {
      const bankX = x - (alongZ / length) * half * side
      const bankZ = z + (alongX / length) * half * side
      return [bankX, Math.max(groundAt(bankX, bankZ), groundAt(x, z)) + 0.07, bankZ]
    }
    if (piece > 0) travelled += length / 6
    brook.push({ left: bank(-1), right: bank(1), along: travelled })
  }
  strip(brook, 0, 2)

  // The pool: a round of still water behind the lip, flowing slowly towards it.
  const rings = 14
  const poolRows = []
  for (let row = 0; row <= rings; row++) {
    const z = pool.z - POOL.radius + (row / rings) * (POOL.radius * 2 + 0.2)
    const reach = z > pool.z ? mix(POOL.radius, width / 2, ((z - pool.z) / (POOL.radius + 0.2)) ** 2) : Math.sqrt(Math.max(POOL.radius ** 2 - (z - pool.z) ** 2, 0.05))
    const height = Math.max(surface - 0.22, groundAt(pool.x, z) + 0.06)
    poolRows.push({ left: [pool.x - reach, height, z] as const, right: [pool.x + reach, height, z] as const, along: travelled + row * 0.3 })
  }
  strip(poolRows, 0, 6)

  // The fall: thrown clear of the rock, then straight down.
  const drop = surface - 0.22 - foot
  const fallRows = []
  for (let row = 0; row <= 14; row++) {
    const amount = row / 14
    const fallen = amount * amount * drop
    let z = lip + 0.15 + Math.sqrt(amount) * 1.15
    const y = surface - 0.22 - fallen
    while (groundAt(middle, z) > y - 0.3 && z < lip + 4) z += 0.1
    const half = (width / 2) * (1 + amount * 0.12)
    fallRows.push({ left: [middle - half, y, z] as const, right: [middle + half, y, z] as const, along: amount * drop })
  }
  strip(fallRows, 1, 8)
  const landing = fallRows[fallRows.length - 1].left[2]

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('aFlow', new BufferAttribute(new Float32Array(flows), 2))
  geometry.setAttribute('aKind', new BufferAttribute(new Float32Array(kinds), 1))
  geometry.setIndex(indices)
  const uniforms = UniformsUtils.merge([UniformsLib.fog, {
    uTime: { value: 0 }, uNight: { value: 0 }, uShallow: { value: new Color('#8fd6c0') }, uDeep: { value: new Color('#2a7a86') }, uSky: { value: new Color('#dcefc8') },
  }])
  const mesh = new Mesh(geometry, new ShaderMaterial({
    uniforms, transparent: true, fog: true, depthWrite: false, side: DoubleSide,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute vec2 aFlow;
      attribute float aKind;
      uniform float uTime;
      varying vec2 vFlow;
      varying float vKind;
      varying vec3 vWorld;
      void main() {
        vFlow = aFlow;
        vKind = aKind;
        vec3 place = position;
        // The sheet shivers as it falls.
        place.z += aKind * sin(uTime * 5.0 + position.y * 2.3 + position.x * 3.1) * 0.035;
        vWorld = place;
        vec4 mvPosition = modelViewMatrix * vec4(place, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float uTime, uNight;
      uniform vec3 uShallow, uDeep, uSky;
      varying vec2 vFlow;
      varying float vKind;
      varying vec3 vWorld;
      float hash(vec2 at) { return fract(sin(dot(at, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 at) {
        vec2 cell = floor(at);
        vec2 within = fract(at);
        within = within * within * (3.0 - 2.0 * within);
        return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), within.x), mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), within.x), within.y);
      }
      void main() {
        float edge = 1.0 - abs(vFlow.y);
        float dim = mix(1.0, 0.3, uNight);
        vec3 color;
        float alpha;
        if (vKind > 0.5) {
          // Falling: long streaks racing down, thickest in the middle, white where it leaves and where it lands.
          float streaks = noise(vec2(vFlow.y * 9.0, vFlow.x * 0.9 - uTime * 3.2)) * 0.6 + noise(vec2(vFlow.y * 23.0 + 4.0, vFlow.x * 1.7 - uTime * 5.0)) * 0.4;
          float froth = smoothstep(0.42, 0.75, streaks);
          float ends = (1.0 - smoothstep(0.0, 0.7, vFlow.x)) * 0.5 + smoothstep(${(drop - 1.6).toFixed(2)}, ${drop.toFixed(2)}, vFlow.x);
          color = mix(mix(uDeep, uShallow, 0.7), vec3(0.95, 0.99, 1.0), clamp(froth * 0.75 + ends, 0.0, 1.0)) * dim;
          color += uSky * 0.12 * dim;
          // Ragged at the sides, where the sheet breaks up into strands.
          float ragged = smoothstep(0.0, 0.3, edge - noise(vec2(vFlow.y * 6.0, vFlow.x * 1.3 - uTime * 3.0)) * 0.22);
          alpha = ragged * mix(0.72, 0.96, clamp(froth + ends, 0.0, 1.0));
        } else {
          // Lying on the land: ripples slipping downstream, and froth along the banks.
          float ripple = noise(vec2(vFlow.y * 3.0 + vWorld.x * 0.7, vFlow.x * 1.8 - uTime * 1.3)) * 0.6 + noise(vec2(vWorld.x * 4.0, vWorld.z * 4.0 - uTime * 0.9)) * 0.4;
          color = mix(uDeep, uShallow, smoothstep(0.3, 0.8, ripple) * 0.7 + (1.0 - smoothstep(0.0, 0.45, edge)) * 0.3) * dim;
          color += uSky * smoothstep(0.62, 0.8, ripple) * 0.35 * dim;
          float froth = (1.0 - smoothstep(0.05, 0.2, edge + (ripple - 0.5) * 0.12));
          color = mix(color, vec3(0.93, 0.98, 0.96) * dim, froth * 0.7);
          alpha = smoothstep(0.0, 0.08, edge) * 0.9;
        }
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }))
  mesh.renderOrder = 1
  return {
    mesh, uniforms: mesh.material.uniforms,
    /** Where things stand, for the rocks and mist that go round it. */
    spring: { x: BROOK[0][0], z: BROOK[0][1] }, course, pool: { ...pool, radius: POOL.radius, height: surface - 0.22 }, lip, landing, foot,
  }
}
