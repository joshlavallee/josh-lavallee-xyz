import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Mesh, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector3, type Camera } from 'three'
import { createRandom } from '../../core/math'

const CAPACITY = 320

export interface BurstLook {
  count: number
  color: Color
  /** Outward speed in metres per second, and how much of it goes up. */
  speed: number
  lift: number
  size: number
  life: number
  /** 1 falls like a pebble, 0 hangs, negative rises. */
  weight: number
  /** 0 is dust, 1 is a spark. */
  glow: number
}

/** Short bursts of dust, petals and sparks. Each particle flies on the GPU; the CPU only starts them. */
export function createBursts() {
  const random = createRandom(301)
  const origins = new BufferAttribute(new Float32Array(CAPACITY * 3), 3)
  const speeds = new BufferAttribute(new Float32Array(CAPACITY * 3), 3)
  const births = new BufferAttribute(new Float32Array(CAPACITY * 4).fill(-100), 4) // start, life, size, weight
  const looks = new BufferAttribute(new Float32Array(CAPACITY * 4), 4) // colour, glow
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', origins)
  geometry.setAttribute('aSpeed', speeds)
  geometry.setAttribute('aBirth', births)
  geometry.setAttribute('aLook', looks)
  const uniforms = { uTime: { value: 0 }, uScale: { value: 800 } }
  const points = new Points(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aSpeed;
      attribute vec4 aBirth, aLook;
      uniform float uTime, uScale;
      varying vec4 vLook;
      varying float vAge;
      void main() {
        float age = uTime - aBirth.x;
        vAge = age / aBirth.y;
        vLook = aLook;
        // Air slows each one quickly; weight then takes over.
        float travelled = (1.0 - exp(-3.0 * age)) / 3.0;
        vec3 place = position + aSpeed * travelled + vec3(0.0, -4.9 * aBirth.w * age * age, 0.0);
        vec4 viewPosition = modelViewMatrix * vec4(place, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        float alive = step(0.0, vAge) * step(vAge, 1.0);
        gl_PointSize = alive * aBirth.z * mix(1.0 + vAge * 1.2, 1.0 - vAge * 0.6, aLook.a) * uScale / max(-viewPosition.z, 0.5);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vLook;
      varying float vAge;
      void main() {
        float reach = length(gl_PointCoord - 0.5);
        float shape = 1.0 - smoothstep(mix(0.28, 0.0, vLook.a), 0.5, reach);
        float alpha = shape * (1.0 - vAge) * mix(0.7, 1.0, vLook.a);
        gl_FragColor = vec4(vLook.rgb * alpha * mix(1.0, 1.8, vLook.a), alpha * (1.0 - vLook.a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  points.frustumCulled = false
  let next = 0

  return {
    points, uniforms,
    burst(at: { x: number; y: number; z: number }, look: BurstLook, time: number) {
      for (let index = 0; index < look.count; index++) {
        const turn = random() * Math.PI * 2
        const speed = look.speed * (0.4 + random() * 0.8)
        origins.setXYZ(next, at.x + (random() - 0.5) * 0.15, at.y + random() * 0.1, at.z + (random() - 0.5) * 0.15)
        speeds.setXYZ(next, Math.cos(turn) * speed, look.lift * (0.5 + random()), Math.sin(turn) * speed)
        births.setXYZW(next, time + random() * 0.05, look.life * (0.6 + random() * 0.6), look.size * (0.6 + random() * 0.8), look.weight)
        const shade = 0.8 + random() * 0.4
        looks.setXYZW(next, look.color.r * shade, look.color.g * shade, look.color.b * shade, look.glow)
        next = (next + 1) % CAPACITY
      }
      origins.needsUpdate = speeds.needsUpdate = births.needsUpdate = looks.needsUpdate = true
    },
  }
}

const TRAIL = 26
const STEP = 1 / 80

/** A ribbon that follows a thrown toy and fades behind it. */
export function createTrail() {
  const positions = new BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3)
  const fades = new BufferAttribute(new Float32Array(TRAIL * 2), 1)
  const indices: number[] = []
  for (let link = 0; link < TRAIL - 1; link++) indices.push(link * 2, link * 2 + 1, link * 2 + 2, link * 2 + 1, link * 2 + 3, link * 2 + 2)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('aFade', fades)
  geometry.setIndex(indices)
  const uniforms = { uColor: { value: new Color('#ffffff') }, uStrength: { value: 0 } }
  const mesh = new Mesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, uniforms,
    vertexShader: 'attribute float aFade; varying float vFade; void main() { vFade = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      varying float vFade;
      void main() {
        gl_FragColor = vec4(uColor, vFade * vFade * uStrength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.frustumCulled = false
  const history = Array.from({ length: TRAIL }, () => new Vector3())
  const along = new Vector3()
  const side = new Vector3()
  const toCamera = new Vector3()
  let strength = 0
  let since = 0

  return {
    mesh, uniforms,
    /** Starts again from one point, so a new throw is not joined to the last. */
    reset(at: Vector3) { history.forEach((point) => point.copy(at)) },
    update(at: Vector3, isFlying: boolean, width: number, camera: Camera, delta: number) {
      strength += ((isFlying ? 0.42 : 0) - strength) * (1 - Math.exp(-(isFlying ? 12 : 4) * delta))
      uniforms.uStrength.value = strength
      mesh.visible = strength > 0.01
      if (!mesh.visible) return
      // The ribbon is the last third of a second of flight, whatever the frame rate.
      since = Math.min(since + delta, STEP * 4)
      while (since >= STEP) {
        since -= STEP
        for (let link = TRAIL - 1; link > 0; link--) history[link].copy(history[link - 1])
      }
      history[0].copy(at)
      for (let link = 0; link < TRAIL; link++) {
        const point = history[link]
        along.copy(history[Math.max(link - 1, 0)]).sub(history[Math.min(link + 1, TRAIL - 1)])
        side.crossVectors(along, toCamera.copy(camera.position).sub(point))
        const length = side.length()
        const fade = 1 - link / (TRAIL - 1)
        if (length > 1e-5) side.multiplyScalar((width * (0.35 + 0.65 * fade)) / length)
        else side.set(0, 0, 0)
        positions.setXYZ(link * 2, point.x + side.x, point.y + side.y, point.z + side.z)
        positions.setXYZ(link * 2 + 1, point.x - side.x, point.y - side.y, point.z - side.z)
        fades.setX(link * 2, fade)
        fades.setX(link * 2 + 1, fade)
      }
      positions.needsUpdate = fades.needsUpdate = true
    },
  }
}
