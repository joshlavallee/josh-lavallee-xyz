import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Euler, Group,
  IcosahedronGeometry, Matrix4, Mesh, MeshStandardMaterial, Points, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, createRandom, damp } from '../../core/math'
import type { RouteId } from '../../routes'
import { createTennisBallTexture } from '../shared/tennis-ball'
import type { Mirror } from './mirror'
import type { SkyUniforms } from './sky'

const UP = new Vector3(0, 1, 0)
const GRAVITY = 9.8
const normal = new Vector3()
const tilt = new Quaternion()
const spin = new Quaternion()

type HeightAt = (x: number, z: number) => number
type Disturb = (x: number, z: number, radius: number, impulse: number) => void

interface BuoyShape {
  /** Size of the ball the physics treats it as. */
  radius: number
  /** How far above the water it rides: 0 floats, more hovers. */
  lift?: number
  /** How much it leans with the waves, 0 to 1. */
  lean?: number
  /** Turns per second, in radians. */
  turn?: number
  /** Height of its middle and its top above its own origin, for the pointer and the label. */
  middle: number
  top: number
  /** Called every frame with how excited it is (0 to 1, pointer over it). */
  animate?(time: number, delta: number, excitement: number): void
}

/** A floating object: it rides the water, slides down its slopes and is loosely moored to its spot. */
export class Buoy {
  readonly group = new Group()
  readonly velocity = new Vector3()
  readonly home = new Vector3()
  /** How much of it is really in the water, 0 to 1. */
  wetness = 0
  excitement = 0
  private heading = 0

  constructor(readonly route: RouteId | undefined, body: Group, readonly shape: BuoyShape) {
    this.group.add(body)
    this.heading = shape.radius * 9
  }

  get radius() { return this.shape.radius }

  moveHome(x: number, z: number, isSudden: boolean) {
    this.home.set(x, 0, z)
    if (isSudden) this.group.position.set(x, (this.shape.lift ?? 0) + 0.05, z)
  }

  step(delta: number, heightAt: HeightAt, disturb: Disturb) {
    const { position } = this.group
    const { velocity } = this
    const { radius, lift = 0, lean = 1, turn = 0.2 } = this.shape
    // The water under it, averaged over its footprint so that small ripples do not toss it about.
    const gap = radius * 0.6
    const east = heightAt(position.x + gap, position.z)
    const west = heightAt(position.x - gap, position.z)
    const south = heightAt(position.x, position.z + gap)
    const north = heightAt(position.x, position.z - gap)
    const surface = (east + west + south + north + heightAt(position.x, position.z) * 2) / 6
    const slopeX = (east - west) / (2 * gap)
    const slopeZ = (south - north) / (2 * gap)

    // Held to the waterline (or a cushion above it) by a damped spring. Thrown clear of it, it falls.
    const above = position.y - (surface + lift)
    const hold = clamp(1 - above / radius, 0, 1)
    velocity.y += (-(above * 42 + velocity.y * 5) * hold - GRAVITY * (1 - hold)) * delta
    velocity.x += (-slopeX * GRAVITY * 0.22 * lean * hold + (this.home.x - position.x) * 1.5) * delta
    velocity.z += (-slopeZ * GRAVITY * 0.22 * lean * hold + (this.home.z - position.z) * 1.5) * delta
    const drag = Math.exp(-(0.1 + hold * 1.2) * delta)
    velocity.x *= drag
    velocity.z *= drag
    position.addScaledVector(velocity, delta)

    this.wetness = clamp(0.5 - (position.y - surface) / (2 * radius), 0, 1) * 2
    if (this.wetness > 0.02) disturb(position.x, position.z, radius, (velocity.y * 2.5 - Math.hypot(velocity.x, velocity.z) * 0.6) * Math.min(this.wetness, 1) * delta)

    // It leans with the water, but only so far: however rough it gets, it still looks afloat.
    const steepness = Math.hypot(slopeX, slopeZ) * lean
    const ease = lean * Math.min(1, 0.3 / Math.max(steepness, 1e-4))
    normal.set(-slopeX * ease, 1, -slopeZ * ease).normalize()
    tilt.setFromUnitVectors(UP, normal)
    this.heading += delta * turn
    tilt.multiply(spin.setFromAxisAngle(UP, this.heading))
    this.group.quaternion.slerp(tilt, 1 - Math.exp(-5 * delta))
  }

  /** Eases towards being pointed at, and runs its own animation. */
  animate(time: number, delta: number, isExcited: boolean) {
    this.excitement = damp(this.excitement, isExcited ? 1 : 0, 8, delta)
    this.group.scale.setScalar(1 + this.excitement * 0.12)
    this.shape.animate?.(time, delta, this.excitement)
  }
}

type Triple = readonly [number, number, number]
const placement = new Matrix4()
const paintColour = new Color()

/** Gathers painted shapes into one mesh, so each object is a draw call or two. */
class Painter {
  private readonly parts: BufferGeometry[] = []
  private readonly random = createRandom(23)
  private readonly frame = new Matrix4()

  add(source: BufferGeometry, colour: string, at: Triple = [0, 0, 0], turn: Triple = [0, 0, 0], scale: Triple = [1, 1, 1]) {
    const geometry = source.index ? source.toNonIndexed() : source.clone()
    source.dispose()
    geometry.deleteAttribute('uv')
    const count = geometry.getAttribute('position').count
    const colours = new Float32Array(count * 3)
    paintColour.set(colour)
    for (let corner = 0; corner < count; corner += 3) {
      // Each facet a touch lighter or darker, which reads as hand-cut.
      const light = 0.93 + this.random() * 0.14
      for (let index = corner; index < corner + 3; index++) colours.set([paintColour.r * light, paintColour.g * light, paintColour.b * light], index * 3)
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3))
    geometry.applyMatrix4(placement.compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale)))
    geometry.applyMatrix4(this.frame)
    this.parts.push(geometry)
    return this
  }

  /** Everything added inside `draw` is placed relative to this spot, facing `heading`. */
  within(at: Triple, heading: number, draw: (painter: this) => void) {
    this.frame.makeRotationY(heading).setPosition(...at)
    draw(this)
    this.frame.identity()
    return this
  }

  build() {
    const merged = mergeGeometries(this.parts)
    this.parts.forEach((part) => part.dispose())
    return merged
  }
}

/** A soft round glow, for light that should spill past its source. */
function haloTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const fade = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255,255,255,1)')
  fade.addColorStop(0.25, 'rgba(255,255,255,0.45)')
  fade.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = fade
  context.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

/** Winnie's Woods in miniature: a floating islet with the stump house, two pines and Winnie waiting by the door. */
function createIslet(mirror: Mirror, sky: SkyUniforms) {
  const land = new Painter()
    .add(new CylinderGeometry(0.7, 0.5, 0.5, 11), '#7b5335', [0, -0.13, 0])
    .add(new CylinderGeometry(0.74, 0.71, 0.1, 11), '#6aa83a', [0, 0.16, 0])
    // The stump house, its door and a leafy roof.
    .add(new CylinderGeometry(0.21, 0.29, 0.44, 10), '#a06d42', [-0.12, 0.42, -0.1])
    .add(new CylinderGeometry(0.31, 0.33, 0.05, 10), '#8a5a35', [-0.12, 0.22, -0.1])
    .add(new BoxGeometry(0.11, 0.19, 0.04), '#4b2e1b', [-0.12, 0.31, 0.17])
    .add(new ConeGeometry(0.44, 0.3, 10), '#4c9838', [-0.12, 0.76, -0.1])
    .add(new ConeGeometry(0.31, 0.3, 9), '#5eae42', [-0.12, 0.95, -0.1], [0, 0.4, 0])
    .add(new CylinderGeometry(0.035, 0.035, 0.16, 6), '#6d4a30', [-0.24, 0.94, -0.16])
    // Pines.
    .add(new CylinderGeometry(0.03, 0.04, 0.14, 6), '#6d4a30', [0.44, 0.27, -0.28])
    .add(new ConeGeometry(0.17, 0.28, 7), '#2f7d46', [0.44, 0.46, -0.28])
    .add(new ConeGeometry(0.12, 0.24, 7), '#3a8f50', [0.44, 0.62, -0.28], [0, 0.5, 0])
    .add(new CylinderGeometry(0.022, 0.03, 0.1, 6), '#6d4a30', [-0.5, 0.25, 0.26])
    .add(new ConeGeometry(0.12, 0.2, 7), '#2f7d46', [-0.5, 0.39, 0.26])
    .add(new ConeGeometry(0.085, 0.17, 7), '#3a8f50', [-0.5, 0.5, 0.26], [0, 0.5, 0])
    // A signpost, a lamp post and a few stones.
    .add(new BoxGeometry(0.025, 0.2, 0.025), '#5c3d26', [0.12, 0.31, 0.5])
    .add(new BoxGeometry(0.17, 0.09, 0.025), '#d9b98a', [0.12, 0.4, 0.51], [0, 0, -0.06])
    .add(new BoxGeometry(0.025, 0.3, 0.025), '#3a3340', [0.16, 0.36, 0.12])
    .add(new IcosahedronGeometry(0.07, 0), '#8d8f98', [0.55, 0.23, 0.2])
    .add(new IcosahedronGeometry(0.05, 0), '#a2a4ad', [-0.3, 0.22, 0.55])
    .add(new IcosahedronGeometry(0.06, 0), '#8d8f98', [-0.52, 0.22, -0.3])
    // Stepping stones from the door, and a few flowers.
    .add(new CylinderGeometry(0.06, 0.06, 0.015, 7), '#b9b4a6', [-0.06, 0.215, 0.33])
    .add(new CylinderGeometry(0.05, 0.05, 0.015, 7), '#a8a396', [0.02, 0.215, 0.47])
    .add(new CylinderGeometry(0.055, 0.055, 0.015, 7), '#b9b4a6', [-0.04, 0.215, 0.6])
    .add(new IcosahedronGeometry(0.022, 0), '#ff9ec4', [-0.3, 0.225, 0.45])
    .add(new IcosahedronGeometry(0.02, 0), '#fff3c4', [-0.22, 0.225, 0.52])
    .add(new IcosahedronGeometry(0.022, 0), '#ffd24a', [0.58, 0.225, -0.05])
    .add(new IcosahedronGeometry(0.02, 0), '#ff9ec4', [0.22, 0.225, -0.5])
    .add(new IcosahedronGeometry(0.022, 0), '#fff3c4', [-0.45, 0.225, -0.05])
    // Winnie: a goldendoodle in a pink harness, sitting by the path with her ball.
    .within([0.36, 0.21, 0.36], 0.7, (dog) => dog
      .add(new SphereGeometry(0.075, 8, 6), '#e0a468', [0, 0.06, -0.03], [0, 0, 0], [1, 0.85, 1.15])
      .add(new CapsuleGeometry(0.055, 0.07, 3, 8), '#e0a468', [0, 0.14, 0.025], [0.35, 0, 0])
      .add(new CylinderGeometry(0.06, 0.06, 0.03, 8), '#efb3b4', [0, 0.155, 0.03], [0.35, 0, 0])
      .add(new CylinderGeometry(0.016, 0.018, 0.11, 6), '#ebbc88', [0.032, 0.055, 0.085])
      .add(new CylinderGeometry(0.016, 0.018, 0.11, 6), '#ebbc88', [-0.032, 0.055, 0.085])
      .add(new SphereGeometry(0.064, 8, 6), '#ebbc88', [0, 0.265, 0.07])
      .add(new SphereGeometry(0.034, 7, 5), '#f2cfa2', [0, 0.25, 0.13], [0, 0, 0], [0.95, 0.8, 1.3])
      .add(new SphereGeometry(0.014, 5, 4), '#17130f', [0, 0.258, 0.172])
      .add(new SphereGeometry(0.008, 4, 3), '#17130f', [0.026, 0.285, 0.122])
      .add(new SphereGeometry(0.008, 4, 3), '#17130f', [-0.026, 0.285, 0.122])
      .add(new SphereGeometry(0.032, 6, 5), '#c07c45', [0.062, 0.25, 0.045], [0, 0, -0.25], [0.5, 1.4, 0.85])
      .add(new SphereGeometry(0.032, 6, 5), '#c07c45', [-0.062, 0.25, 0.045], [0, 0, 0.25], [0.5, 1.4, 0.85])
      .add(new SphereGeometry(0.03, 6, 5), '#f2cfa2', [0, 0.32, 0.055])
      .add(new SphereGeometry(0.026, 6, 5), '#ebbc88', [0, 0.09, -0.12], [0, 0, 0], [0.8, 1.5, 0.8])
      .add(new SphereGeometry(0.03, 8, 6), '#c9e82c', [0.11, 0.03, 0.12]))
    .build()
  const glow = new Painter()
    .add(new CylinderGeometry(0.05, 0.05, 0.03, 10), '#ffd98a', [0.06, 0.47, 0.03], [Math.PI / 2, 0, -0.9])
    .add(new CylinderGeometry(0.05, 0.05, 0.03, 10), '#ffd98a', [-0.3, 0.47, 0.03], [Math.PI / 2, 0, 0.9])
    .add(new CylinderGeometry(0.05, 0.05, 0.03, 10), '#ffd98a', [-0.12, 0.47, -0.33], [Math.PI / 2, 0, 0])
    .add(new SphereGeometry(0.04, 8, 6), '#ffe2a8', [0.16, 0.53, 0.12])
    .build()

  const lit = mirror.clip(new MeshStandardMaterial({ vertexColors: true, emissive: '#ffb648', emissiveIntensity: 1.6 }))
  const smokeMaterial = mirror.clip(new MeshStandardMaterial({ color: '#d8d8e2', transparent: true, opacity: 0.5, depthWrite: false, roughness: 1 }))
  const puffGeometry = new IcosahedronGeometry(0.05, 1)
  const puffs = [0, 1, 2].map(() => new Mesh(puffGeometry, smokeMaterial))
  const body = new Group()
  body.add(new Mesh(land, mirror.clip(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }))), new Mesh(glow, lit), ...puffs)
  // Warm light spilling from the lamp and the front window.
  const haloMaterial = new SpriteMaterial({ map: haloTexture(), color: '#ffb35a', blending: AdditiveBlending, depthWrite: false, transparent: true })
  const lampHalo = new Sprite(haloMaterial)
  lampHalo.position.set(0.16, 0.53, 0.12)
  lampHalo.scale.setScalar(0.62)
  const windowHalo = new Sprite(haloMaterial)
  windowHalo.position.set(0.14, 0.47, 0.1)
  windowHalo.scale.setScalar(0.5)
  body.add(lampHalo, windowHalo)
  body.scale.setScalar(1.25)

  const buoy = new Buoy('village', body, {
    radius: 0.75, middle: 0.45, top: 1.42, turn: 0.14,
    animate(time, _delta, excitement) {
      lit.emissiveIntensity = (1.5 + excitement * 1.6 + Math.sin(time * 2.3) * 0.15) * (1 - sky.uLight.value * 0.75)
      haloMaterial.opacity = lit.emissiveIntensity * 0.55
      // Smoke from the chimney: each puff rises, swells and starts again.
      puffs.forEach((puff, index) => {
        const age = (time * 0.32 + index / puffs.length) % 1
        puff.position.set(-0.24 + Math.sin(time + index * 2) * 0.03 * age, 1.05 + age * 0.42, -0.16 + age * 0.08)
        puff.scale.setScalar((0.5 + age * 1.3) * Math.sin(age * Math.PI))
      })
    },
  })
  return { buoy, dispose() { haloMaterial.map?.dispose(); haloMaterial.dispose() } }
}

function createBall(mirror: Mirror) {
  const body = new Group()
  const ball = new Mesh(new SphereGeometry(0.5, 40, 28), mirror.clip(new MeshStandardMaterial({ map: createTennisBallTexture(), roughness: 0.85 })))
  ball.position.y = 0.2 // tennis balls float high
  ball.rotation.set(0.5, 0, 0.3)
  body.add(ball)
  return new Buoy('fetch', body, {
    radius: 0.5, middle: 0.2, top: 0.72, turn: 0.3,
    animate(_time, delta, excitement) { ball.rotation.x += delta * excitement * 2.2 },
  })
}

/** Particle Peg: a cube made of dots, which loosens into a cloud when pointed at. */
function createParticleCube(mirror: Mirror, sky: SkyUniforms) {
  const perSide = 8
  const positions = new Float32Array(perSide ** 3 * 3)
  const seeds = new Float32Array(perSide ** 3)
  const random = createRandom(5)
  for (let index = 0; index < perSide ** 3; index++) {
    positions.set([index % perSide, Math.floor(index / perSide) % perSide, Math.floor(index / perSide ** 2)].map((step) => (step / (perSide - 1) - 0.5) * 0.78), index * 3)
    seeds[index] = random()
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1))
  const uniforms = { uLow: sky.uLow, uMiddle: sky.uMiddle, uHigh: sky.uHigh, uLight: sky.uLight, uTime: sky.uTime, uMirrorPass: mirror.passUniform, uBurst: { value: 0 }, uPixels: { value: 400 } }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
uniform vec3 uLow;
uniform vec3 uMiddle;
uniform vec3 uHigh;
uniform float uTime;
uniform float uBurst;
uniform float uPixels;
attribute float seed;
varying vec3 vColour;
varying float vHeight;
void main() {
  float wave = sin(uTime * 1.5 + (position.x + position.y + position.z) * 4.0);
  vec3 place = position + normalize(position) * (uBurst * (0.1 + 0.5 * seed) + 0.012 * wave);
  vec4 world = modelMatrix * vec4(place, 1.0);
  vHeight = world.y;
  vec4 eye = viewMatrix * world;
  gl_Position = projectionMatrix * eye;
  gl_PointSize = (0.062 + 0.02 * wave) * uPixels * projectionMatrix[1][1] / -eye.z;
  float along = clamp((position.x + position.y - position.z) * 0.9 + 0.5, 0.0, 1.0);
  vColour = along < 0.5 ? mix(uLow, uMiddle, along * 2.0) : mix(uMiddle, uHigh, along * 2.0 - 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uLight;
uniform float uMirrorPass;
varying vec3 vColour;
varying float vHeight;
void main() {
  vec2 offset = gl_PointCoord - 0.5;
  if (dot(offset, offset) > 0.25 || (uMirrorPass > 0.5 && vHeight < 0.0)) discard;
  float shade = 1.0 - dot(offset, offset) * 2.0;
  gl_FragColor = vec4(mix(vColour * 1.8 + 0.16, vColour * 0.55, uLight) * shade, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  points.rotation.set(0.5, 0.6, 0.2)
  const body = new Group()
  body.add(points)
  return {
    setPixels(pixels: number) { uniforms.uPixels.value = pixels },
    buoy: new Buoy('particlepeg', body, {
      radius: 0.5, lift: 0.95, lean: 0.2, middle: 0, top: 0.58, turn: 0.35,
      animate(_time, _delta, excitement) { uniforms.uBurst.value = excitement * 0.32 },
    }),
  }
}

function planetTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const context = canvas.getContext('2d')!
  const random = createRandom(31)
  // Bands of storm, in the greens of the planet in Lost in Space.
  const bands = ['#2f7d1c', '#7bd60f', '#b6ef5a', '#4fa81a', '#d9f7a0', '#69c312', '#2a6b22', '#8fe03a']
  for (let row = 0; row < 128; row++) {
    for (let column = 0; column < 256; column += 4) {
      const wobble = Math.sin(column * 0.05 + row * 0.11) * 5 + Math.sin(column * 0.13) * 2
      context.fillStyle = bands[Math.floor(clamp((row + wobble) / 128, 0, 0.999) * bands.length)]
      context.globalAlpha = 0.75 + random() * 0.25
      context.fillRect(column, row, 4, 1)
    }
  }
  context.globalAlpha = 0.9
  context.fillStyle = '#f3ffd8'
  context.beginPath()
  context.ellipse(150, 78, 16, 7, 0, 0, Math.PI * 2)
  context.fill()
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function ringTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 4
  const context = canvas.getContext('2d')!
  const random = createRandom(3)
  for (let column = 0; column < 128; column++) {
    // Gaps where the texture is left clear.
    if ((column > 44 && column < 52) || column > 122 || column < 3 || random() < 0.07) continue
    context.fillStyle = `hsl(${28 + random() * 14} ${60 + random() * 25}% ${52 + random() * 22}%)`
    context.fillRect(column, 0, 1, 4)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** Lost in Space: a ringed, storm-covered planet with a small moon going round it. */
function createPlanet(mirror: Mirror) {
  const surface = planetTexture()
  const globe = new Mesh(new SphereGeometry(0.45, 40, 28), mirror.clip(new MeshStandardMaterial({ map: surface, roughness: 0.7, emissive: '#ffffff', emissiveMap: surface, emissiveIntensity: 0.22 })))
  const ringGeometry = new RingGeometry(0.6, 0.98, 72, 1)
  // Across the ring, not around it, so the texture's stripes become circles.
  const ringPositions = ringGeometry.getAttribute('position')
  const ringCoordinates = ringGeometry.getAttribute('uv')
  for (let index = 0; index < ringPositions.count; index++) ringCoordinates.setXY(index, (Math.hypot(ringPositions.getX(index), ringPositions.getY(index)) - 0.6) / 0.38, 0.5)
  const ringColours = ringTexture()
  const ring = new Mesh(ringGeometry, mirror.clip(new MeshStandardMaterial({ map: ringColours, alphaTest: 0.5, side: DoubleSide, roughness: 0.8, emissive: '#ffffff', emissiveMap: ringColours, emissiveIntensity: 0.3 })))
  ring.rotation.x = -Math.PI / 2
  const moon = new Mesh(new IcosahedronGeometry(0.06, 2), mirror.clip(new MeshStandardMaterial({ color: '#e9e6df', roughness: 0.9, emissive: '#55534d' })))
  const tilted = new Group()
  tilted.add(globe, ring, moon)
  tilted.rotation.set(0.42, 0, 0.3)
  const body = new Group()
  body.add(tilted)
  return new Buoy('space', body, {
    radius: 0.5, lift: 1.05, lean: 0.15, middle: 0, top: 0.5, turn: 0.1,
    animate(time, delta, excitement) {
      globe.rotation.y += delta * (0.35 + excitement * 1.4)
      const angle = time * (0.8 + excitement) + 1
      moon.position.set(Math.cos(angle) * 1.14, Math.sin(angle * 0.5) * 0.12, Math.sin(angle) * 1.14)
    },
  })
}

/** A folded paper boat that goes wherever the waves push it. It leads nowhere. */
function createPaperBoat(mirror: Mirror) {
  const bow: Triple = [0.46, 0.2, 0]
  const stern: Triple = [-0.46, 0.2, 0]
  const keelFront: Triple = [0.2, -0.04, 0]
  const keelBack: Triple = [-0.2, -0.04, 0]
  const peak: Triple = [0, 0.4, 0]
  const corners: number[] = []
  for (const side of [1, -1]) {
    const rail: Triple = [0, 0.15, 0.17 * side]
    const fold: Triple = [0, 0.12, 0.05 * side]
    for (const triangle of [[bow, keelFront, rail], [keelFront, keelBack, rail], [keelBack, stern, rail], [[0.16, 0.12, 0], fold, peak], [fold, [-0.16, 0.12, 0], peak]] as Triple[][]) {
      corners.push(...triangle.flat())
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3))
  geometry.computeVertexNormals()
  const body = new Group()
  body.add(new Mesh(geometry, mirror.clip(new MeshStandardMaterial({ color: '#f6f1e6', side: DoubleSide, flatShading: true, roughness: 0.8, emissive: '#3a3833' }))))
  body.scale.setScalar(0.8)
  return new Buoy(undefined, body, { radius: 0.3, middle: 0.12, top: 0.4, turn: 0.07 })
}

export function createBuoys(mirror: Mirror, sky: SkyUniforms) {
  const cube = createParticleCube(mirror, sky)
  const islet = createIslet(mirror, sky)
  return {
    /** The featured one comes first. */
    destinations: [islet.buoy, createBall(mirror), cube.buoy, createPlanet(mirror)],
    /** Frees what clearing the scene's meshes does not reach. */
    dispose: islet.dispose,
    boat: createPaperBoat(mirror),
    setPixels: cube.setPixels,
  }
}
