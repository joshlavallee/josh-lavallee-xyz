import { BackSide, BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, MeshStandardMaterial, Object3D, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, RepeatWrapping } from 'three'
import { clamp, createRandom, mix, smoothstep } from '../../core/math'
import type { BiomeId } from './biomes'
import type { Obstacle } from './dog-brain'
import { createKit, type Kind } from './props'
import type { HeightSource, Terrain } from './terrain'

const LANDMARK_SITE = { x: 4.8, z: -27.3 }

/** Levels the ground where the landmark of each biome stands. */
export function withLandmarkSite(source: HeightSource): HeightSource {
  const level = source(LANDMARK_SITE.x, LANDMARK_SITE.z)
  return (x, z) => mix(level, source(x, z), smoothstep(4.5, 10, Math.hypot(x - LANDMARK_SITE.x, z - LANDMARK_SITE.z)))
}

/** A solid thing in the field, as the physics engine needs it. A half height of 0 is a ball. */
export interface Solid { x: number; y: number; z: number; radius: number; halfHeight: number }
interface Placed { mesh: InstancedMesh; base: Matrix4[] }

/**
 * Trees, rocks and landmarks. Each biome has its own set, built when first shown; changing biome
 * shrinks one set into the ground and grows the next.
 */
export function createScenery(terrain: Terrain, isHigh: boolean) {
  const group = new Group()
  const uniforms = { uTime: { value: 0 }, uGlow: { value: 1 }, uSway: { value: 1 } }
  const createMaterial = (sways: boolean) => {
    const material = new MeshLambertMaterial({ vertexColors: true })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;\nuniform float uTime, uSway;')
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          vGlow = glow;
          ${sways ? /* glsl */ `
          #ifdef USE_INSTANCING
            vec2 rooted = instanceMatrix[3].xz;
          #else
            vec2 rooted = vec2(0.0);
          #endif
          float reach = min(position.y, 1.2) * 0.035 + position.y * position.y * 0.003;
          transformed.xz += vec2(0.8, 0.45) * sin(uTime * 1.4 + rooted.x * 0.3 + rooted.y * 0.2 + position.y * 0.5) * max(reach, 0.0) * uSway;` : ''}`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float uGlow;')
        .replace('#include <emissivemap_fragment>', 'vec3 lit = diffuseColor.rgb * vGlow; totalEmissiveRadiance += lit * uGlow; diffuseColor.rgb -= lit * 0.6;')
    }
    material.customProgramCacheKey = () => (sways ? 'fetch-props-sway' : 'fetch-props')
    return material
  }
  const rigid = createMaterial(false)
  const swaying = createMaterial(true)

  const obstacles: Obstacle[] = []
  const solids: Solid[] = []
  /** Where light pools on the ground: lanterns, mushrooms, lava. */
  const lights: { x: number; z: number; radius: number }[] = []
  let placed: Placed[] = []
  let spinners: { placed: Placed; frame: Matrix4; speed: number; angle: number }[] = []
  let growth = 1
  const dummy = new Object3D()
  const scratch = new Matrix4()
  const turned = new Matrix4()
  const size = new Vector3()

  const addMesh = (prop: { geometry: Kind['geometry']; sways?: boolean }, count: number, castsShadow: boolean) => {
    const mesh = new InstancedMesh(prop.geometry, prop.sways ? swaying : rigid, count)
    mesh.castShadow = castsShadow
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    const entry: Placed = { mesh, base: [] }
    placed.push(entry)
    return entry
  }

  const clear = () => {
    for (const { mesh } of placed) {
      group.remove(mesh)
      mesh.geometry.dispose()
      mesh.dispose()
    }
    placed = []
    spinners = []
    obstacles.length = 0
    solids.length = 0
    lights.length = 0
  }

  const build = (id: BiomeId) => {
    clear()
    const random = createRandom(21)
    const kit = createKit(id, isHigh)
    const taken: Obstacle[] = []

    for (const landmark of kit.landmarks) {
      const ground = Math.min(...[0, 1, 2, 3].map((corner) => terrain.heightAt(landmark.x + Math.cos(corner * 1.57) * 2.5, landmark.z + Math.sin(corner * 1.57) * 2.5)))
      dummy.position.set(landmark.x, ground - 0.05, landmark.z)
      dummy.rotation.set(0, landmark.heading, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      addMesh(landmark, 1, true).base.push(dummy.matrix.clone())
      if (landmark.spinner) {
        const wheel = addMesh({ geometry: landmark.spinner.geometry }, 1, true)
        const frame = dummy.matrix.clone().multiply(new Matrix4().makeTranslation(...landmark.spinner.at))
        wheel.base.push(frame.clone())
        spinners.push({ placed: wheel, frame, speed: landmark.spinner.speed, angle: 0 })
      }
      let reach = 0
      for (const collider of landmark.colliders) {
        const x = landmark.x + collider.x * Math.cos(landmark.heading) + collider.z * Math.sin(landmark.heading)
        const z = landmark.z - collider.x * Math.sin(landmark.heading) + collider.z * Math.cos(landmark.heading)
        obstacles.push({ x, z, radius: collider.radius })
        solids.push({ x, y: ground + collider.height / 2, z, radius: collider.radius, halfHeight: collider.height / 2 })
        reach = Math.max(reach, Math.hypot(collider.x, collider.z) + collider.radius)
      }
      taken.push({ x: landmark.x, z: landmark.z, radius: reach + 1.5 })
      if (landmark.light) lights.push({ x: landmark.x, z: landmark.z, radius: landmark.light })
    }

    const findSpot = (kind: Kind) => {
      for (let attempt = 0; attempt < 200; attempt++) {
        const angle = random() * Math.PI * 2
        const radius = kind.ring[0] + Math.sqrt(random()) * (kind.ring[1] - kind.ring[0])
        const x = Math.cos(angle) * radius
        const z = Math.sin(angle) * radius
        const isInThrowingLane = kind.inLane ? Math.hypot(x, z - 10) < 4.5 : z > -20 && z < 22 && Math.abs(x) < 6.5
        const isAtCrates = Math.hypot(x + 5.6, z + 3.5) < (kind.inLane ? 2 : 3.5)
        const isCrowded = taken.some((other) => Math.hypot(other.x - x, other.z - z) < Math.max(kind.spacing, other.radius + kind.radius + 0.6))
        if (!isInThrowingLane && !isCrowded && !isAtCrates) return { x, z, heading: random() * Math.PI * 2 }
      }
      return null
    }

    for (const kind of kit.kinds) {
      const entry = addMesh(kind, kind.count, kind.radius > 0)
      let count = 0
      for (let index = 0; index < kind.count; index++) {
        const spot = kind.spots ? kind.spots[index] : findSpot(kind)
        if (!spot) continue
        const scale = mix(kind.scale[0], kind.scale[1], kind.height === 0 && kind.radius > 0 ? random() ** 2 : random())
        const ground = terrain.heightAt(spot.x, spot.z)
        dummy.position.set(spot.x, ground + (kind.sink ?? 0) * scale, spot.z)
        if (kind.tilt > 1) dummy.rotation.set(random() * 6, random() * 6, random() * 6)
        else dummy.rotation.set((random() - 0.5) * kind.tilt, spot.heading, (random() - 0.5) * kind.tilt)
        dummy.scale.set(scale, scale * (kind.height > 2 ? 0.9 + random() * 0.3 : 1), scale)
        dummy.updateMatrix()
        entry.base.push(dummy.matrix.clone())
        entry.mesh.setColorAt(count, new Color().setScalar(1 - kind.tint / 2 + random() * kind.tint))
        count += 1
        if (kind.light) lights.push({ x: spot.x, z: spot.z, radius: kind.light * scale })
        if (kind.radius === 0) continue
        const radius = kind.radius * scale
        taken.push({ x: spot.x, z: spot.z, radius })
        obstacles.push({ x: spot.x, z: spot.z, radius: kind.height === 0 ? radius : radius * (kind.height > 2 ? 1 : 0.9) })
        solids.push(kind.height === 0
          ? { x: spot.x, y: dummy.position.y, z: spot.z, radius: radius * 1.02, halfHeight: 0 }
          : { x: spot.x, y: ground + (kind.height * scale) / 2, z: spot.z, radius: radius * (kind.height > 2 ? 0.8 : 1), halfHeight: (kind.height * scale) / 2 })
      }
      entry.mesh.count = count
    }
    growth = -1
  }

  const grow = (amount: number) => {
    if (amount === growth) return
    growth = amount
    for (const { mesh, base } of placed) {
      for (let index = 0; index < base.length; index++) {
        // A little later for each, so the change ripples through the field.
        const own = clamp(amount * 1.5 - ((index * 0.618) % 1) * 0.5, 0, 1)
        const eased = own * own * (3 - 2 * own)
        mesh.setMatrixAt(index, scratch.copy(base[index]).scale(size.setScalar(Math.max(eased, 1e-4))))
      }
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  return {
    group, uniforms, obstacles, solids, lights, build, grow,
    update(delta: number, wind: number) {
      for (const spinner of spinners) {
        spinner.angle += delta * spinner.speed * wind
        spinner.placed.mesh.setMatrixAt(0, scratch.copy(spinner.frame).multiply(turned.makeRotationZ(spinner.angle)).scale(size.setScalar(Math.max(growth, 1e-4))))
        spinner.placed.mesh.instanceMatrix.needsUpdate = true
      }
    },
    dispose() {
      clear()
      rigid.dispose()
      swaying.dispose()
    },
  }
}

export function createCrateMaterial() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const random = createRandom(4)
  for (let plank = 0; plank < 4; plank++) {
    context.fillStyle = `hsl(31 45% ${46 + random() * 10}%)`
    context.fillRect(0, plank * 32, 128, 32)
    context.fillStyle = 'rgba(60,30,8,0.55)'
    context.fillRect(0, plank * 32, 128, 2)
    for (let grain = 0; grain < 16; grain++) {
      context.fillStyle = `rgba(70,38,12,${random() * 0.22})`
      context.fillRect(random() * 90, plank * 32 + random() * 32, 20 + random() * 60, 1)
    }
  }
  context.strokeStyle = '#7a4c22'
  context.lineWidth = 14
  context.strokeRect(7, 7, 114, 114)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  return new MeshStandardMaterial({ map: texture, roughness: 0.85 })
}

export function createSky() {
  const uniforms = { uNight: { value: 0 }, uHazeDay: { value: new Color() }, uHazeNight: { value: new Color() }, uSun: { value: new Vector3() }, uMoon: { value: new Vector3() } }
  const mesh = new Mesh(new SphereGeometry(120, 32, 20), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: 'varying vec3 vPlace; void main() { vPlace = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uNight;
      uniform vec3 uHazeDay, uHazeNight, uSun, uMoon;
      varying vec3 vPlace;
      void main() {
        vec3 direction = normalize(vPlace);
        float up = smoothstep(-0.02, 0.55, direction.y);
        vec3 day = mix(uHazeDay, vec3(0.10, 0.34, 0.78), up);
        vec3 night = mix(uHazeNight, vec3(0.006, 0.010, 0.035), up);
        float sun = max(dot(direction, uSun), 0.0);
        day += vec3(1.0, 0.72, 0.38) * (pow(sun, 8.0) * 0.28 + pow(sun, 90.0) * 0.5) + vec3(1.0, 0.95, 0.85) * smoothstep(0.9988, 0.9994, sun) * 4.0;
        float moon = max(dot(direction, uMoon), 0.0);
        night += vec3(0.32, 0.44, 0.75) * (pow(moon, 12.0) * 0.10 + pow(moon, 220.0) * 0.4) + vec3(0.95, 0.97, 1.0) * smoothstep(0.9982, 0.9988, moon) * 1.6;
        gl_FragColor = vec4(mix(day, night, uNight), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = -2
  return { mesh, uniforms }
}

/** Dots that show where a throw will go. */
export function createAimGuide(points: number) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points * 3), 3))
  return geometry
}
