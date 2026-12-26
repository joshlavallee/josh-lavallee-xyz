import { AdditiveBlending, BufferAttribute, Color, BufferGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, Points, Quaternion, ShaderMaterial, TetrahedronGeometry, Vector3, type Material } from 'three'
import { createRandom } from '../../core/math'
import { shipDistance } from './hull-shape'
import type { ShipLamp } from './ship'

export const FLECK = 0
export const SPARK = 1
export const GAS = 2

/**
 * Short-lived specks: flecks and sparks from knocks against the hull, and puffs of thruster gas. Each one is written
 * once, when it is born; the shader works out where it has drifted to since.
 */
export function createSpecks(capacity: number) {
  const starts = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage)
  const velocities = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage)
  const births = new BufferAttribute(new Float32Array(capacity * 2).fill(-100), 2).setUsage(DynamicDrawUsage) // time of birth, kind
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', starts)
  geometry.setAttribute('aVelocity', velocities)
  geometry.setAttribute('aBirth', births)
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uGlow: { value: new Vector3(0.55, 1, 0.16) } },
    vertexShader: /* glsl */ `
      attribute vec3 aVelocity;
      attribute vec2 aBirth;
      uniform float uTime, uPixelRatio;
      uniform vec3 uGlow;
      varying vec3 vColor;
      void main() {
        float age = uTime - aBirth.x;
        float kind = aBirth.y;
        float isSpark = step(0.5, kind) * step(kind, 1.5);
        float isGas = step(1.5, kind);
        float lifetime = mix(2.6, 0.7, isSpark) + isGas * -1.7;
        float life = clamp(age / lifetime, 0.0, 1.0);
        // Nothing slows a speck in a vacuum, but gas thins out as it spreads.
        vec3 place = position + aVelocity * age * mix(1.0, 1.0 / (1.0 + age * 3.0), isGas);
        vec4 viewPosition = modelViewMatrix * vec4(place, 1.0);
        vec3 dust = vec3(0.3, 0.3, 0.28) + uGlow * 0.5;
        vec3 spark = mix(vec3(1.0, 0.9, 0.7), vec3(1.0, 0.4, 0.1), life);
        vec3 gas = vec3(0.75, 0.88, 1.0);
        float strength = mix(0.55 * (1.0 - life), 4.0 * (1.0 - life * life), isSpark);
        strength = mix(strength, 0.13 * (1.0 - life) * (1.0 - life), isGas);
        vColor = mix(mix(dust, spark, isSpark), gas, isGas) * strength * step(age, lifetime) * step(0.0, age);
        gl_Position = projectionMatrix * viewPosition;
        // Sizes are in pixels at one metre away, for a screen about 800 pixels tall.
        float size = mix(mix(26.0 + age * 12.0, 20.0, isSpark), 70.0 + age * 520.0, isGas);
        gl_PointSize = clamp(size / -viewPosition.z, 1.0, 110.0) * uPixelRatio;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float span = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vColor * (1.0 - smoothstep(0.05, 0.5, span)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  let cursor = 0
  let state = 12345

  // Its own small generator: the same throw gives the same puff, and nothing is allocated.
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }

  return {
    points, uniforms: material.uniforms,
    /** Throws `count` specks out from a point, fanned around a direction. */
    emit(kind: number, origin: Vector3, direction: Vector3, speed: number, spread: number, count: number) {
      const time = material.uniforms.uTime.value as number
      for (let made = 0; made < count; made++) {
        const pace = speed * (0.35 + random() * 0.65)
        starts.setXYZ(cursor, origin.x, origin.y, origin.z)
        velocities.setXYZ(cursor,
          (direction.x + (random() * 2 - 1) * spread) * pace,
          (direction.y + (random() * 2 - 1) * spread) * pace,
          (direction.z + (random() * 2 - 1) * spread) * pace)
        births.setXY(cursor, time, kind)
        cursor = (cursor + 1) % capacity
      }
      starts.needsUpdate = true
      velocities.needsUpdate = true
      births.needsUpdate = true
    },
  }
}

/** Soft points of light for the ship's beacon, windows and status lamps. Lamps with a period blink slowly. */
export function createLamps(lamps: readonly ShipLamp[]) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(lamps.flatMap((lamp) => lamp.position.toArray())), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(lamps.flatMap((lamp) => lamp.color.toArray())), 3))
  geometry.setAttribute('aBlink', new BufferAttribute(new Float32Array(lamps.flatMap((lamp) => [lamp.size, lamp.period, lamp.phase])), 3))
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uScale: { value: 1000 }, uSteady: { value: 0 }, uTint: { value: new Color(1, 1, 1) } },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute vec3 aBlink;
      uniform float uTime, uScale, uSteady;
      uniform vec3 uTint;
      varying vec3 vColor;
      void main() {
        // A blinking lamp is lit for a moment at the start of each period and fades out slowly.
        float beat = fract((uTime + aBlink.z) / max(aBlink.y, 0.001));
        float flash = smoothstep(0.0, 0.03, beat) * (1.0 - smoothstep(0.05, 0.4, beat));
        float lit = aBlink.y > 0.0 ? mix(0.06 + 0.94 * flash, 0.5, uSteady) : 0.55;
        vColor = color * uTint * lit;
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = max(aBlink.x * uScale / -viewPosition.z, 2.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float span = length(gl_PointCoord - 0.5) * 2.0;
        float core = 1.0 - smoothstep(0.0, 0.16, span);
        float halo = pow(max(1.0 - span, 0.0), 3.0) * 0.4;
        gl_FragColor = vec4(vColor * (core * 1.6 + halo), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  return { points, uniforms: material.uniforms }
}

/** A few tiny shards adrift around the ship, turning slowly so they catch the planet's light now and then. */
export function createDebris(count: number, material: Material) {
  const random = createRandom(909)
  const mesh = new InstancedMesh(new TetrahedronGeometry(1, 0), material, count)
  mesh.frustumCulled = false
  const shards = Array.from({ length: count }, () => {
    const position = new Vector3()
    // Keep clear of the hull, and of the space right in front of the lens.
    do position.set((random() * 2 - 1) * 9, -1.5 + random() * 6.5, 4 - random() * 22)
    while (shipDistance(position.x, position.y, position.z) < 0.8 || (position.z > 2 && Math.abs(position.x) < 2))
    return {
      position,
      axis: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
      rate: 0.15 + random() * 0.5,
      size: new Vector3(0.02 + random() * 0.05, 0.012 + random() * 0.03, 0.02 + random() * 0.06),
    }
  })
  const turn = new Quaternion()
  const matrix = new Matrix4()
  return {
    mesh,
    update(time: number) {
      shards.forEach((shard, index) => {
        matrix.compose(shard.position, turn.setFromAxisAngle(shard.axis, time * shard.rate + index), shard.size)
        mesh.setMatrixAt(index, matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
