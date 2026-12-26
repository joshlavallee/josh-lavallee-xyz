import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, Group, InstancedMesh, MeshLambertMaterial, Object3D, PointLight, Points, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, Vector3 } from 'three'
import { damp } from '../../core/math'
import { SKILLS } from './profile'
import { ShapeBuilder } from './shapes'

function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.22, 'rgba(255,255,255,0.6)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

/** Soft light around each lantern, window and glowing mushroom after dark: every halo in one draw call. */
export function createHalos(lamps: readonly { x: number; z: number; flame?: number; size?: number; tint?: string }[]) {
  const lit = lamps.filter((lamp) => lamp.flame !== undefined)
  const tint = new Color()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(lit.flatMap(({ x, z, flame }) => [x, flame!, z])), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(lit.flatMap((lamp) => tint.set(lamp.tint ?? '#ffb457').toArray())), 3))
  geometry.setAttribute('aSize', new BufferAttribute(new Float32Array(lit.map((lamp) => lamp.size ?? 2.6)), 1))
  const halos = new Points(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uStrength: { value: 0 }, uTime: { value: 0 }, uSize: { value: 800 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 color;
      uniform float uSize, uTime;
      varying vec3 vTint;
      void main() {
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        // Each flame flickers in its own time.
        vTint = color * (0.9 + 0.1 * sin(uTime * 7.0 + position.x * 13.0) * sin(uTime * 3.1 + position.z * 7.0));
        gl_Position = projectionMatrix * seen;
        gl_PointSize = min(uSize * aSize / max(-seen.z, 0.5), 400.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uStrength;
      varying vec3 vTint;
      void main() {
        float fall = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
        gl_FragColor = vec4(vTint * (fall * fall * 0.55 + pow(fall, 6.0) * 0.6) * uStrength, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  halos.frustumCulled = false
  halos.renderOrder = 4
  return halos
}

/** Glowing acorns, one for each skill. */
export function createAcorns(floorAt: (x: number, z: number) => number) {
  const shapes = new ShapeBuilder()
  shapes.add(new SphereGeometry(0.15, 14, 10), '#ffc247', { scale: [0.86, 1.15, 0.86], mottle: 0.05 })
  shapes.add(new ConeGeometry(0.03, 0.07, 8), '#ffc247', { at: [0, -0.185, 0], turn: [Math.PI, 0, 0] })
  shapes.add(new SphereGeometry(0.155, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.46), '#8a5a2e', { at: [0, 0.035, 0], mottle: 0.2 })
  shapes.add(new CylinderGeometry(0.016, 0.024, 0.09, 6), '#6b4423', { at: [0, 0.225, 0] })
  const material = new MeshLambertMaterial({ vertexColors: true, emissive: '#ffb02e', emissiveIntensity: 0.55 })
  const mesh = new InstancedMesh(shapes.build(), material, SKILLS.length)
  mesh.frustumCulled = false
  const places = SKILLS.map((skill) => new Vector3(skill.x, floorAt(skill.x, skill.z) + 0.62 + (skill.y ?? 0), skill.z))
  const texture = glowTexture()
  const halos = places.map((place) => {
    const halo = new Sprite(new SpriteMaterial({ map: texture, color: '#ffbf4d', transparent: true, opacity: 0.26, blending: AdditiveBlending, depthWrite: false }))
    halo.position.copy(place)
    return halo
  })
  const group = new Group()
  group.add(mesh, ...halos)
  const dummy = new Object3D()
  return {
    group, places,
    /** Sprites are not found by the usual clean-up, so they are freed here. */
    dispose() {
      texture.dispose()
      halos.forEach((halo) => halo.material.dispose())
    },
    /** `raised` is the acorn being held up after it was found. */
    update(elapsed: number, found: ReadonlySet<string>, raised: { index: number; place: Vector3 } | null) {
      SKILLS.forEach((skill, index) => {
        const isRaised = raised?.index === index
        const isVisible = isRaised || !found.has(skill.id)
        dummy.position.copy(isRaised ? raised.place : places[index])
        if (!isRaised) dummy.position.y += Math.sin(elapsed * 1.9 + index) * 0.07
        dummy.rotation.set(0.18, elapsed * 1.4 + index, 0)
        dummy.scale.setScalar(isVisible ? 1 : 0)
        dummy.updateMatrix()
        mesh.setMatrixAt(index, dummy.matrix)
        halos[index].visible = isVisible
        halos[index].position.copy(dummy.position)
        halos[index].scale.setScalar(0.85 + Math.sin(elapsed * 2.6 + index) * 0.1)
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

/** Pip: a firefly who floats at Josh's shoulder and flies ahead to things worth reading. */
export function createFirefly() {
  const group = new Group()
  const texture = glowTexture()
  const halo = new Sprite(new SpriteMaterial({ map: texture, color: '#bff28a', transparent: true, blending: AdditiveBlending, depthWrite: false }))
  const core = new Sprite(new SpriteMaterial({ map: texture, color: '#ffffff', transparent: true, blending: AdditiveBlending, depthWrite: false }))
  halo.scale.setScalar(0.55)
  core.scale.setScalar(0.17)
  const light = new PointLight('#d6ff9e', 0, 8, 1.6)
  group.add(halo, core, light)
  const goal = new Vector3()
  return {
    group,
    dispose() {
      texture.dispose()
      halo.material.dispose()
      core.material.dispose()
    },
    snap(place: { x: number; y: number; z: number }) { group.position.set(place.x, place.y + 1.8, place.z) },
    update(delta: number, elapsed: number, josh: { x: number; y: number; z: number; heading: number }, target: Vector3 | null, night: number) {
      if (target) goal.set(target.x + Math.cos(elapsed * 1.8) * 0.5, target.y + Math.sin(elapsed * 3) * 0.12, target.z + Math.sin(elapsed * 1.8) * 0.5)
      else goal.set(josh.x + Math.sin(josh.heading - 1.9) * 0.75 + Math.sin(elapsed * 1.3) * 0.12, josh.y + 1.85 + Math.sin(elapsed * 2.1) * 0.12, josh.z + Math.cos(josh.heading - 1.9) * 0.75 + Math.cos(elapsed * 1.1) * 0.12)
      group.position.set(damp(group.position.x, goal.x, 4, delta), damp(group.position.y, goal.y, 4, delta), damp(group.position.z, goal.z, 4, delta))
      halo.material.opacity = 0.4 + Math.sin(elapsed * 6) * 0.08 + night * 0.3
      light.intensity = night * 7
    },
  }
}
