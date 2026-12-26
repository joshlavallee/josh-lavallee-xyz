import { BoxGeometry, BufferAttribute, Color, DirectionalLight, Fog, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PointLight, Points, PointsMaterial, Raycaster, RingGeometry, Scene, Vector2, Vector3 } from 'three'
import type { Collider, RigidBody } from '@dimforge/rapier3d-compat'
import { disposeTree } from '../../core/dispose'
import type { ExperienceFactory } from '../../core/experience'
import { FixedStep } from '../../core/fixed-step'
import { clamp, damp, mix } from '../../core/math'
import { loadModel } from '../../core/models'
import { loadPhysics } from '../../core/physics'
import { preferences, read, write } from '../../core/preferences'
import { create } from '../../ui/dom'
import { createMotes } from '../shared/motes'
import { createStars } from '../space/stars'
import { loadWinnie } from '../village/characters'
import { createBackdrop, PEAK_RADIUS, PEAK_TURN } from './backdrop'
import { BIOMES, type Biome } from './biomes'
import { createButterflies } from './butterflies'
import { DogView } from './dog'
import { decide, move, type Obstacle, type Point, type ToyState } from './dog-brain'
import { createBursts, createTrail, type BurstLook } from './effects'
import './fetch.css'
import { createHoop, createRecordFlag } from './goals'
import { createGrass } from './grass'
import { createGroundPaint } from './ground'
import { createAimGuide, createCrateMaterial, createScenery, withLandmarkSite } from './scenery'
import { createBiomeSky } from './sky'
import { FetchSounds } from './sounds'
import { rollingBowl, Terrain, TERRAIN_SIZE } from './terrain'
import { GRAVITY, predictPath, throwSpeed, Toy, TOYS, type ToyId } from './toys'
import { createWeather } from './weather'

const PLAYER: Point = { x: 0, z: 11 }
const DOG_HOME: Point = { x: -1.1, z: 7.4 }
const MOON = new Vector3(0.5, 0.42, -0.66).normalize()
const CRATE = 0.62
const BEST_KEY = 'fetch-longest-throw'
const BEST_SPOT_KEY = 'fetch-longest-spot'
const GUIDE_POINTS = 38
const STILL = { x: 0, y: 0, z: 0 }
const MAX_BUTTERFLIES = 9
const TRAILS: Record<ToyId, { color: string; width: number }> = { ball: { color: '#efff7a', width: 0.08 }, frisbee: { color: '#ffa07a', width: 0.16 }, stick: { color: '#f3dfb4', width: 0.06 } }

/** Colours that ease from one biome to the next. */
const SHADES = ['base', 'tip', 'flowerA', 'flowerB', 'ground', 'dirt', 'hazeDay', 'hazeNight', 'zenithDay', 'zenithNight', 'cloudDay', 'cloudNight', 'sunColor', 'sunGlow', 'skyLight', 'ridgeDay', 'ridgeNight'] as const
const EXTRA_SHADES = ['weatherA', 'weatherB', 'cap', 'capNight', 'ember'] as const
type ShadeName = (typeof SHADES)[number] | (typeof EXTRA_SHADES)[number]

/** Numbers that ease the same way. */
const settingsFor = (biome: Biome, isCalm: boolean) => ({
  height: biome.grassHeight, wind: biome.wind * (isCalm ? 0.3 : 1), flowers: biome.flowers, flowerSplit: biome.flowerSplit, head: biome.head, patch: biome.patch, glow: biome.glow,
  cloud: biome.cloud, aurora: biome.aurora, lamp: biome.lamp, fogNear: biome.fog[0], fogFar: biome.fog[1], capLine: biome.peak?.capLine ?? 400, ember: biome.ember ? 1 : 0,
  sunX: biome.sun[0], sunY: biome.sun[1], sunZ: biome.sun[2],
  driftX: biome.weather.drift[0] * (isCalm ? 0.3 : 1), driftY: biome.weather.drift[1] * (isCalm ? 0.3 : 1), driftZ: biome.weather.drift[2] * (isCalm ? 0.3 : 1),
  sway: biome.weather.sway, flake: biome.weather.size, amount: biome.weather.amount, shine: biome.weather.glow, petal: biome.weather.petal,
})

export const createFetch: ExperienceFactory = async ({ canvas, pointer, tier, overlay }) => {
  const [RAPIER, winnie, butterflyModel] = await Promise.all([loadPhysics(), loadWinnie(), loadModel('Butterfly', 1)])
  const buildStart = performance.now()
  const isHigh = tier === 'high'
  const scene = new Scene()
  const camera = new PerspectiveCamera(48, 1, 0.1, 320)
  const fog = new Fog('#ffffff', 22, 62)
  scene.fog = fog
  const requestedBiome = new URLSearchParams(location.search).get('biome')
  let biome = BIOMES.find((candidate) => candidate.id === requestedBiome) ?? BIOMES[0]

  // --- World -------------------------------------------------------------
  const terrain = new Terrain(withLandmarkSite(rollingBowl(12)))
  const ground = createGroundPaint(terrain, isHigh)
  const grass = createGrass(terrain, isHigh ? 90000 : 32000, { cover: ground.cover, light: ground.glow, crispCover: true })
  const scenery = createScenery(terrain, isHigh)
  scenery.build(biome.id)
  scenery.grow(1)
  ground.paint(biome, scenery.obstacles, scenery.lights)
  const sky = createBiomeSky()
  const backdrop = createBackdrop(biome)
  const stars = createStars(isHigh ? 2500 : 1200)
  stars.points.scale.setScalar(3.1)
  const weather = createWeather(isHigh ? 520 : 220)
  const motes = createMotes(isHigh ? 220 : 90)
  const butterflies = createButterflies(butterflyModel.model, MAX_BUTTERFLIES, terrain)
  butterflies.mesh.count = biome.butterflies
  const bursts = createBursts()
  const trail = createTrail()
  sky.uniforms.uMoon.value.copy(MOON)
  sky.uniforms.uEmberAt.value.set(Math.sin(PEAK_TURN) * PEAK_RADIUS, 58, -Math.cos(PEAK_TURN) * PEAK_RADIUS).normalize()
  const light = new DirectionalLight('#ffffff', 3)
  light.castShadow = true
  light.shadow.mapSize.setScalar(isHigh ? 2048 : 1024)
  light.shadow.camera.left = light.shadow.camera.bottom = -20
  light.shadow.camera.right = light.shadow.camera.top = 20
  light.shadow.camera.far = 80
  light.shadow.bias = -0.0006
  light.shadow.normalBias = 0.04
  const ambient = new HemisphereLight('#ffffff', '#ffffff', 1.4)
  // A warm lamp that travels with the thrower, so Winnie and the toy are never lost in the dark.
  const lamp = new PointLight('#ffd3a0', 0, 15, 2)
  scene.add(terrain.mesh, grass.mesh, scenery.group, sky.mesh, backdrop.group, stars.points, butterflies.mesh, weather.points, motes, bursts.points, trail.mesh, light, light.target, ambient, lamp)

  // --- Physics -----------------------------------------------------------
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 })
  world.createCollider(RAPIER.ColliderDesc.heightfield(terrain.cells, terrain.cells, terrain.physicsHeights(), { x: TERRAIN_SIZE, y: 1, z: TERRAIN_SIZE }).setFriction(0.9).setRestitution(0.45))
  let sceneryColliders: Collider[] = []
  const hoop = createHoop(RAPIER, world, terrain, PLAYER)
  const flag = createRecordFlag(terrain)
  scene.add(hoop.group, flag.mesh)
  const obstacles: Obstacle[] = []
  /** Matches what can be bumped into with what is standing in the field now. */
  const syncSolids = () => {
    for (const collider of sceneryColliders) world.removeCollider(collider, false)
    sceneryColliders = scenery.solids.map((solid) => world.createCollider((solid.halfHeight > 0 ? RAPIER.ColliderDesc.cylinder(solid.halfHeight, solid.radius) : RAPIER.ColliderDesc.ball(solid.radius))
      .setTranslation(solid.x, solid.y, solid.z).setRestitution(solid.halfHeight > 0 ? 0.4 : 0.5)))
    obstacles.length = 0
    obstacles.push(...scenery.obstacles, hoop.obstacle)
  }
  syncSolids()

  const crateSpots: Vector3[] = []
  for (let level = 0; level < 4; level++) {
    for (let index = 0; index < 4 - level; index++) crateSpots.push(new Vector3(-5.6 + (index - (3 - level) / 2) * (CRATE + 0.03), CRATE / 2 + level * (CRATE + 0.005), -3.5))
  }
  const crateGround = Math.max(...crateSpots.map((spot) => terrain.heightAt(spot.x, spot.z)))
  const crateMesh = new InstancedMesh(new BoxGeometry(CRATE, CRATE, CRATE), createCrateMaterial(), crateSpots.length)
  crateMesh.castShadow = crateMesh.receiveShadow = true
  crateMesh.frustumCulled = false
  scene.add(crateMesh)
  const crates: RigidBody[] = crateSpots.map((spot) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(spot.x, spot.y + crateGround, spot.z))
    world.createCollider(RAPIER.ColliderDesc.cuboid(CRATE / 2, CRATE / 2, CRATE / 2).setDensity(0.12).setFriction(0.7).setRestitution(0.15), body)
    return body
  })
  const crateIsMoving = crates.map(() => false)
  let isStackDown = false
  let restackIn = 0
  const stackCrates = () => {
    isStackDown = false
    restackIn = 0
    crates.forEach((body, index) => {
      const spot = crateSpots[index]
      body.setTranslation({ x: spot.x, y: spot.y + crateGround, z: spot.z }, true)
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
      body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    })
  }

  // --- Winnie and toys -------------------------------------------------------
  const dog = new DogView(winnie, { ...DOG_HOME })
  scene.add(winnie.object)
  const dogCollider = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased())
  world.createCollider(RAPIER.ColliderDesc.ball(0.36).setFriction(0.4), dogCollider)

  const toys = Object.fromEntries(TOYS.map(({ id }) => [id, new Toy(id, RAPIER, world)])) as Record<ToyId, Toy>
  let toy = toys.ball
  let toyState: ToyState = 'held'
  let throwOrigin: Point | null = null
  let hasLanded = false
  let looseTime = 0
  let fallSpeed = 0
  let toySpeed = 0
  let squash = 0
  const lastToyPlace = new Vector3()
  for (const candidate of Object.values(toys)) {
    candidate.group.visible = candidate === toy
    scene.add(candidate.group)
  }

  // --- Interface -----------------------------------------------------------
  const sounds = new FetchSounds()
  const score = { fetches: 0, catches: 0, hoops: 0, longest: Number.parseFloat(read(BEST_KEY) ?? '') || 0 }
  const fetchCount = create('dd', {}, '0')
  const catchCount = create('dd', {}, '0')
  const hoopCount = create('dd', {}, '0')
  const longest = create('dd')
  const toast = create('p', { class: 'toast fetch-toast', role: 'status' })
  overlay.append(
    create('h1', { hidden: true }, 'Fetch'),
    create('dl', { class: 'surface scoreboard' }, create('dt', {}, 'Fetched'), fetchCount, create('dt', {}, 'Air catches'), catchCount, create('dt', {}, 'Hoops'), hoopCount, create('dt', {}, 'Longest throw'), longest),
    toast)
  const showScore = () => {
    fetchCount.textContent = String(score.fetches)
    catchCount.textContent = String(score.catches)
    hoopCount.textContent = String(score.hoops)
    longest.textContent = `${score.longest.toFixed(1)} m`
  }
  showScore()
  // Messages take turns, so two things earned by one throw are both read.
  let toastTimer = 0
  let isSpeaking = false
  const waiting: string[] = []
  const speak = () => {
    const message = waiting.shift()
    isSpeaking = message !== undefined
    toast.classList.toggle('is-visible', isSpeaking)
    if (message === undefined) return
    toast.textContent = message
    toastTimer = window.setTimeout(speak, waiting.length > 0 ? 1300 : 1900)
  }
  const announce = (message: string) => {
    waiting.push(message)
    if (!isSpeaking) speak()
  }
  const [bestX, bestZ] = (read(BEST_SPOT_KEY) ?? '').split(',').map(Number.parseFloat)
  if (score.longest > 0) flag.plant(Number.isFinite(bestX) && Number.isFinite(bestZ) ? { x: bestX, z: bestZ } : { x: PLAYER.x, z: PLAYER.z - 2 - score.longest }, false)

  // --- Look: biome and time of day -------------------------------------------
  const shadeNames: readonly ShadeName[] = [...SHADES, ...EXTRA_SHADES]
  const shades = Object.fromEntries(shadeNames.map((name) => [name, new Color()])) as Record<ShadeName, Color>
  const shadeGoals = Object.fromEntries(shadeNames.map((name) => [name, new Color()])) as Record<ShadeName, Color>
  const values = settingsFor(biome, preferences.reducedMotion)
  let goals = values
  const valueNames = Object.keys(values) as (keyof typeof values)[]
  const aimAtBiome = () => {
    for (const name of SHADES) shadeGoals[name].set(biome[name])
    shadeGoals.weatherA.set(biome.weather.colorA)
    shadeGoals.weatherB.set(biome.weather.colorB)
    shadeGoals.cap.set(biome.peak?.cap ?? biome.ridgeDay)
    shadeGoals.capNight.set(biome.peak?.capNight ?? biome.ridgeNight)
    shadeGoals.ember.set(biome.ember ?? '#000000')
    goals = settingsFor(biome, preferences.reducedMotion)
  }
  aimAtBiome()
  shadeNames.forEach((name) => shades[name].copy(shadeGoals[name]))
  Object.assign(values, goals)

  let night = preferences.colorMode === 'dark' ? 1 : 0
  /** 1 when the scenery stands at full size; it dips to 0 while one biome gives way to the next. */
  let growth = 1
  let change: 'none' | 'out' | 'in' = 'none'
  const NIGHT_SKY = new Color('#5f86d9')
  const MOON_LIGHT = new Color('#a9c4ff')
  const lightDirection = new Vector3()
  const sunDirection = new Vector3()
  const farTint = new Color()

  const showBiome = () => {
    scenery.build(biome.id)
    ground.paint(biome, scenery.obstacles, scenery.lights)
    syncSolids()
    butterflies.mesh.count = biome.butterflies
  }
  const setBiome = (id: string | null) => {
    const next = BIOMES.find((candidate) => candidate.id === id)
    if (!next || next === biome) return
    biome = next
    aimAtBiome()
    backdrop.aim(biome)
    if (preferences.reducedMotion) {
      showBiome()
      scenery.grow(1)
    } else change = 'out'
  }

  const updateLook = (delta: number) => {
    const blend = 1 - Math.exp(-2.6 * delta)
    for (const name of shadeNames) shades[name].lerp(shadeGoals[name], blend)
    for (const name of valueNames) values[name] = damp(values[name], goals[name], 2.6, delta)
    night = damp(night, preferences.colorMode === 'dark' ? 1 : 0, 2.4, delta)

    if (change === 'out') {
      growth = Math.max(0, growth - delta / 0.55)
      if (growth === 0) {
        showBiome()
        change = 'in'
      }
    } else if (change === 'in') {
      growth = Math.min(1, growth + delta / 1.1)
      if (growth === 1) change = 'none'
    }
    scenery.grow(growth)

    const { uniforms } = grass
    uniforms.uBase.value.copy(shades.base)
    uniforms.uTip.value.copy(shades.tip)
    uniforms.uFlowerA.value.copy(shades.flowerA)
    uniforms.uFlowerB.value.copy(shades.flowerB)
    uniforms.uHeight.value = values.height * (0.08 + 0.92 * growth * growth)
    uniforms.uWind.value = values.wind
    uniforms.uFlowers.value = values.flowers
    uniforms.uFlowerSplit.value = values.flowerSplit
    uniforms.uHead.value = values.head
    uniforms.uPatch.value = values.patch
    uniforms.uSheen.value = preferences.reducedMotion ? 0.3 : 1
    uniforms.uGlow.value = values.glow * night * 0.9
    uniforms.uLightStrength.value = values.glow * mix(0.35, 1.7, night)
    terrain.mesh.material.emissiveIntensity = values.glow * mix(0.3, 1.5, night)
    ground.uniforms.uFarTint.value.copy(farTint.copy(shades.base).lerp(shades.tip, 0.62).multiplyScalar(0.8))

    fog.color.lerpColors(shades.hazeDay, shades.hazeNight, night)
    fog.near = values.fogNear
    fog.far = values.fogFar
    sunDirection.set(values.sunX, values.sunY, values.sunZ).normalize()
    const above = sky.uniforms
    above.uHazeDay.value.copy(shades.hazeDay)
    above.uHazeNight.value.copy(shades.hazeNight)
    above.uZenithDay.value.copy(shades.zenithDay)
    above.uZenithNight.value.copy(shades.zenithNight)
    above.uSunGlow.value.copy(shades.sunGlow)
    above.uCloudDay.value.copy(shades.cloudDay)
    above.uCloudNight.value.copy(shades.cloudNight)
    above.uEmberColor.value.copy(shades.ember)
    above.uSun.value.copy(sunDirection)
    above.uNight.value = night
    above.uCloud.value = values.cloud
    above.uAurora.value = values.aurora
    above.uEmber.value = values.ember * mix(0.45, 1, night)
    backdrop.uniforms.uRidge.value.lerpColors(shades.ridgeDay, shades.ridgeNight, night)
    backdrop.uniforms.uHaze.value.copy(fog.color)
    backdrop.uniforms.uCap.value.lerpColors(shades.cap, shades.capNight, night)
    backdrop.uniforms.uCapLine.value = values.capLine
    backdrop.uniforms.uCapGlow.value = values.ember
    backdrop.update(delta)

    ambient.color.lerpColors(shades.skyLight, NIGHT_SKY, night)
    ambient.groundColor.copy(shades.ground).lerp(shades.tip, 0.35)
    ambient.intensity = mix(1.15, 1.9, night)
    light.color.lerpColors(shades.sunColor, MOON_LIGHT, night)
    light.intensity = 0.15 + Math.abs(night - 0.5) * 2 * (night > 0.5 ? 2.1 : 3.4)
    lightDirection.copy(night > 0.5 ? MOON : sunDirection)
    stars.points.visible = night > 0.5
    lamp.intensity = mix(values.lamp, 1, night) * 26
    scenery.uniforms.uGlow.value = mix(0.8, 1.9, night)
    scenery.uniforms.uSway.value = values.wind

    const air = weather.uniforms
    air.uColorA.value.copy(shades.weatherA)
    air.uColorB.value.copy(shades.weatherB)
    air.uDrift.value.set(values.driftX, values.driftY, values.driftZ)
    air.uSway.value = values.sway
    air.uSize.value = values.flake
    air.uAmount.value = values.amount
    air.uGlow.value = values.shine
    air.uPetal.value = values.petal
    air.uLight.value = mix(1, 0.4, night)
  }

  // --- Effects ---------------------------------------------------------------
  let now = 0
  const dust: BurstLook = { count: 8, color: new Color(), speed: 2.2, lift: 1.6, size: 0.075, life: 0.65, weight: 0.3, glow: 0 }
  const sparks: BurstLook = { count: 22, color: new Color('#ffe9a8'), speed: 3.6, lift: 2.6, size: 0.09, life: 0.8, weight: 0.5, glow: 1 }
  const puff = (at: { x: number; y: number; z: number }, strength: number) => {
    // Dust takes the colour of the ground, with a little of whatever grows there.
    dust.color.copy(shades.dirt).lerp(shades.tip, 0.2).lerp(shades.flowerA, biome.id === 'cherry' ? 0.6 : 0.05)
    dust.count = Math.round(clamp(strength * 2.2, 3, 22))
    dust.speed = clamp(strength * 0.4, 0.8, 3)
    dust.lift = clamp(strength * 0.3, 0.5, 2.2)
    dust.glow = biome.id === 'volcanic' ? 0.6 : 0
    if (biome.id === 'volcanic') dust.color.lerp(shades.flowerA, 0.6)
    bursts.burst(at, dust, now)
  }
  const sparkle = (at: { x: number; y: number; z: number }, color: string, count = 22) => {
    sparks.color.set(color)
    sparks.count = count
    bursts.burst(at, sparks, now)
  }

  // --- Throwing --------------------------------------------------------------
  const guideGeometry = createAimGuide(GUIDE_POINTS)
  const guidePositions = guideGeometry.getAttribute('position') as BufferAttribute
  const guide = new Points(guideGeometry, new PointsMaterial({ color: '#ffffff', size: 0.13, transparent: true, opacity: 0.9, fog: false, depthWrite: false }))
  guide.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_particle_fragment>', 'if (length(gl_PointCoord - 0.5) > 0.5) discard;')
  }
  guide.visible = false
  guide.frustumCulled = false
  // A ring on the ground where the toy should come down.
  const landing = new Mesh(new RingGeometry(0.3, 0.4, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, fog: false, depthTest: false, depthWrite: false }))
  landing.visible = false
  landing.renderOrder = 5
  scene.add(guide, landing)
  const hand = new Vector3()
  const raycaster = new Raycaster()
  const pointerPosition = new Vector2()
  const aim = { isActive: false, startX: 0, startY: 0, power: 0, turn: 0 }
  const keys = new Set<string>()
  let whistle: Point | null = null
  let isCharging = false

  const readAim = (clientX: number, clientY: number) => {
    const reach = Math.min(window.innerWidth, window.innerHeight) * 0.42
    const pullX = clientX - aim.startX
    const pullY = clientY - aim.startY
    const pull = Math.hypot(pullX, pullY)
    aim.power = clamp(pull / reach, 0, 1)
    // Pull down to throw forwards; pulling sideways turns the throw, up to 70 degrees.
    aim.turn = clamp(Math.atan2(-pullX, Math.max(pullY, 1)), -1.22, 1.22)
    return pull
  }
  const release = () => {
    guide.visible = false
    if (toyState !== 'held') return
    toy.launch(hand, throwSpeed(toy.id, aim.power, aim.turn))
    toyState = 'loose'
    throwOrigin = { x: hand.x, z: hand.z }
    hasLanded = false
    looseTime = 0
    fallSpeed = 0
    whistle = null
    lastToyPlace.copy(hand)
    trail.reset(hand)
    trail.uniforms.uColor.value.set(TRAILS[toy.id].color)
    sounds.throwToy(aim.power)
  }
  const callDogToPointer = () => {
    pointerPosition.set(pointer.x, pointer.y)
    raycaster.setFromCamera(pointerPosition, camera)
    const [hit] = raycaster.intersectObject(terrain.mesh)
    if (!hit || Math.hypot(hit.point.x, hit.point.z) >= 38) return
    whistle = { x: hit.point.x, z: hit.point.z }
    sounds.whistle()
    sparkle({ x: hit.point.x, y: hit.point.y + 0.3, z: hit.point.z }, '#ffffff', 8)
  }

  const events = new AbortController()
  const { signal } = events
  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) return
    canvas.setPointerCapture(event.pointerId)
    Object.assign(aim, { isActive: true, startX: event.clientX, startY: event.clientY, power: 0, turn: 0 })
  }, { signal })
  canvas.addEventListener('pointermove', (event) => {
    if (!aim.isActive || !event.isPrimary) return
    guide.visible = readAim(event.clientX, event.clientY) > 14 && toyState === 'held'
  }, { signal })
  canvas.addEventListener('pointerup', (event) => {
    if (!aim.isActive || !event.isPrimary) return
    aim.isActive = false
    if (readAim(event.clientX, event.clientY) > 14) release()
    else callDogToPointer()
  }, { signal })
  canvas.addEventListener('pointercancel', () => { aim.isActive = false; guide.visible = false }, { signal })
  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || (event.target as Element).closest?.('button, a, input, [popover]')) return
    if (event.key === ' ') {
      event.preventDefault()
      if (!event.repeat && toyState === 'held') {
        isCharging = true
        Object.assign(aim, { power: 0, turn: 0 })
      }
      return
    }
    keys.add(event.key.toLowerCase())
  }, { signal })
  window.addEventListener('keyup', (event) => {
    keys.delete(event.key.toLowerCase())
    if (event.key === ' ' && isCharging) {
      isCharging = false
      release()
    }
  }, { signal })
  window.addEventListener('blur', () => { keys.clear(); isCharging = false; guide.visible = false }, { signal })

  const steering = { x: 0, z: 0 }
  const readSteering = (): Point | null => {
    const x = Number(keys.has('d')) - Number(keys.has('a'))
    const z = Number(keys.has('s')) - Number(keys.has('w'))
    const length = Math.hypot(x, z)
    if (length === 0) return null
    steering.x = x / length
    steering.z = z / length
    return steering
  }

  // --- Simulation ------------------------------------------------------------
  const clock = new FixedStep(1 / 60)
  /** Seconds of slowed time left, for an air catch. */
  let slowFor = 0
  let pace = 1
  let pawTimer = 0
  const hoopCentre = new Vector3()
  const dogSolid = { x: 0, y: 0, z: 0 }
  const settleThrow = (position: { x: number; y: number; z: number }) => {
    if (hasLanded || !throwOrigin) return
    hasLanded = true
    const distance = Math.hypot(position.x - throwOrigin.x, position.z - throwOrigin.z)
    if (distance <= score.longest + 0.05) return
    // A visitor's first throw is only the mark to beat: it is kept without fanfare.
    const isFirst = score.longest === 0
    score.longest = distance
    write(BEST_KEY, distance.toFixed(2))
    write(BEST_SPOT_KEY, `${position.x.toFixed(2)},${position.z.toFixed(2)}`)
    flag.plant(position, true)
    showScore()
    if (isFirst) return
    announce(`New longest throw: ${distance.toFixed(1)} m`)
    sounds.record()
    sparkle({ x: position.x, y: position.y + 0.4, z: position.z }, '#ffb86a', 16)
  }

  const toySenses = { x: 0, z: 0, height: 0, velocityX: 0, velocityY: 0, velocityZ: 0 }
  const senses = { toyState: 'held' as ToyState, home: DOG_HOME, whistle: null as Point | null, steer: null as Point | null, toy: toySenses }
  const simulate = (step: number) => {
    if (toyState === 'loose') {
      toy.applyAir(step)
      looseTime += step
      const flight = toy.body.linvel()
      if (hoop.pull(toy.body.translation(), flight, GRAVITY, step)) toy.body.setLinvel(flight, true)
    }
    hoop.step(step)
    world.timestep = step
    world.step()

    const position = toyState === 'loose' ? toy.body.translation() : toy.group.position
    const velocity = toyState === 'loose' ? toy.body.linvel() : STILL
    const height = position.y - terrain.heightAt(position.x, position.z)
    if (toyState === 'loose') {
      // A bounce: it was coming down hard and no longer is.
      if (fallSpeed < -1.6 && velocity.y > fallSpeed + 1.4 && height < 0.6 && looseTime > 0.1) {
        puff(position, -fallSpeed)
        sounds.bounce(-fallSpeed)
        if (toy.id === 'ball') squash = clamp(-fallSpeed * 0.05, 0, 0.4)
      }
      fallSpeed = velocity.y
      toySpeed = Math.hypot(velocity.x, velocity.y, velocity.z)
      if (looseTime > 0.15 && height < 0.3) settleThrow(position)
      if (hoop.passed(lastToyPlace, position)) {
        score.hoops += 1
        showScore()
        announce('Through the hoop!')
        sounds.hoop()
        sparkle(hoop.centre(hoopCentre), '#ffe08a', 30)
        hoop.score(preferences.reducedMotion)
      }
      lastToyPlace.set(position.x, position.y, position.z)
    }

    toySenses.x = position.x
    toySenses.z = position.z
    toySenses.height = height
    toySenses.velocityX = velocity.x
    toySenses.velocityY = velocity.y
    toySenses.velocityZ = velocity.z
    senses.toyState = toyState
    senses.whistle = whistle
    senses.steer = readSteering()
    const decision = decide(dog.body, senses)
    const restHeading = Math.atan2(PLAYER.x - dog.body.x, PLAYER.z - dog.body.z)
    move(dog.body, decision, obstacles, restHeading, step)
    const fromCenter = Math.hypot(dog.body.x, dog.body.z)
    if (fromCenter > 42) {
      dog.body.x *= 42 / fromCenter
      dog.body.z *= 42 / fromCenter
    }
    dogSolid.x = dog.body.x
    dogSolid.y = terrain.heightAt(dog.body.x, dog.body.z) + 0.42 + dog.body.lift
    dogSolid.z = dog.body.z
    dogCollider.setNextKinematicTranslation(dogSolid)

    if (decision.shouldPickUp && looseTime > 0.35) {
      const wasAirCatch = !hasLanded && height > 0.6
      if (!hasLanded) settleThrow(position)
      toy.setActive(false)
      toyState = 'carried'
      if (wasAirCatch) {
        score.catches += 1
        showScore()
        announce('Air catch!')
        sounds.airCatch()
        sparkle(position, '#fff2b8')
        if (!preferences.reducedMotion) slowFor = 0.5
      } else {
        dog.nod()
        sounds.pickUp()
        puff(position, 3)
      }
    }
    if (decision.shouldDrop && toyState === 'carried') {
      toyState = 'held'
      score.fetches += 1
      dog.nod()
      dog.celebrate()
      sounds.returned()
      showScore()
      if (score.fetches % 5 === 0) announce(`${score.fetches} fetches. Good girl, Winnie!`)
    }
    // A toy that leaves the field is handed back rather than lost.
    if (toyState === 'loose' && (looseTime > 25 || position.y < -10 || Math.hypot(position.x, position.z) > 47)) {
      toy.setActive(false)
      toyState = 'held'
    }

    // Crates: a knock for each one sent moving, and a cheer when the whole stack is down.
    let fallen = 0
    for (let index = 0; index < crates.length; index++) {
      const speed = crates[index].linvel()
      const isMoving = Math.hypot(speed.x, speed.y, speed.z) > 1.1
      if (isMoving && !crateIsMoving[index]) sounds.knock(Math.hypot(speed.x, speed.y, speed.z))
      crateIsMoving[index] = isMoving
      const place = crates[index].translation()
      if (Math.hypot(place.x - crateSpots[index].x, place.z - crateSpots[index].z) > 0.45 || place.y < crateSpots[index].y + crateGround - 0.3) fallen += 1
    }
    if (fallen >= crates.length - 1 && !isStackDown) {
      isStackDown = true
      restackIn = 4
      announce('Strike! The whole stack is down')
      sounds.hoop()
    }
    if (restackIn > 0) {
      restackIn -= step
      if (restackIn <= 0) stackCrates()
    }
  }

  const cameraGoal = new Vector3()
  const lookGoal = new Vector3()
  const look = new Vector3(0, 0.8, 0)
  let isNarrow = false
  const placeCamera = (delta: number) => {
    // Follow the action part of the way out, and come home with the dog.
    const toyPosition = toy.group.position
    const focusX = toyState === 'loose' ? (dog.body.x + toyPosition.x) / 2 : dog.body.x
    const focusZ = toyState === 'loose' ? (dog.body.z + toyPosition.z) / 2 : dog.body.z
    const goalZ = Math.min(PLAYER.z + 2.2, focusZ + (isNarrow ? 9.5 : 7.5))
    const goalX = focusX * 0.72
    cameraGoal.set(goalX, Math.max(terrain.heightAt(goalX, goalZ) + 2.1, terrain.heightAt(goalX, goalZ - 2) + 1.7), goalZ)
    lookGoal.set(focusX * 0.85, terrain.heightAt(focusX, focusZ) + 0.75, focusZ - 2.4)
    const rate = delta === 0 ? 1 : 1 - Math.exp(-2.6 * delta)
    camera.position.lerp(cameraGoal, rate)
    camera.position.y = Math.max(camera.position.y, terrain.heightAt(camera.position.x, camera.position.z) + 1.2)
    look.lerp(lookGoal, delta === 0 ? 1 : 1 - Math.exp(-4 * delta))
    camera.lookAt(look)
  }

  const dummy = new Object3D()
  const forward = new Vector3()
  const dogState = { isCarrying: false, isAlert: false, watch: null as Vector3 | null }
  updateLook(10)
  placeCamera(0)
  performance.measure('fetch-build', { start: buildStart, end: performance.now() })

  return {
    scene, camera,
    controls: {
      title: 'Fetch controls',
      items: [
        {
          kind: 'choice', label: 'Toy', value: 'ball', options: TOYS.map(({ id, label }) => ({ value: id, label })),
          onChange: (value) => {
            toy.setActive(false)
            toy.group.visible = false
            toy = toys[value as ToyId]
            toy.group.visible = true
            toyState = 'held'
          },
        },
        {
          kind: 'choice', label: 'Biome', value: biome.id,
          options: BIOMES.map((candidate) => ({ value: candidate.id, label: candidate.name, swatches: [candidate.base, candidate.tip, candidate.flowerA, candidate.flowerB] })),
          onChange: setBiome,
        },
        {
          kind: 'choice', label: 'Sound', value: sounds.isOn ? 'on' : 'off', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
          onChange: (value) => sounds.setOn(value === 'on'),
        },
        { kind: 'action', label: 'Stack the crates again', onPress: stackCrates },
      ],
    },
    addressChanged(search) { if (search.has('biome')) setBiome(search.get('biome')) },
    update({ delta: realDelta, elapsed }) {
      now = elapsed
      // Time slows for a moment after an air catch.
      slowFor = Math.max(0, slowFor - realDelta)
      pace = damp(pace, slowFor > 0 ? 0.3 : 1, 14, realDelta)
      const delta = realDelta * pace
      if (isCharging) {
        aim.power = Math.min(1, aim.power + delta * 0.75)
        aim.turn = clamp(aim.turn + (Number(keys.has('arrowright')) - Number(keys.has('arrowleft'))) * delta * 1.3, -1.22, 1.22)
        guide.visible = toyState === 'held'
      }
      clock.advance(delta, simulate)
      dogState.isCarrying = toyState === 'carried'
      dogState.isAlert = aim.isActive || isCharging || toyState !== 'held' || whistle !== null
      dogState.watch = toyState === 'carried' ? null : toy.group.position
      dog.update(delta, elapsed, terrain, dogState)
      const dogPlace = dog.place
      if (dog.body.speed > 5.5 && dog.body.lift === 0) {
        pawTimer -= delta
        if (pawTimer <= 0) {
          pawTimer = 0.16
          puff(dogPlace, 1.6)
        }
      }

      placeCamera(delta)
      hand.set(camera.position.x + (isNarrow ? 0.26 : 0.42), camera.position.y - 0.7, camera.position.z - 2)
      squash = damp(squash, 0, 12, delta)
      toy.group.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5)
      if (toyState === 'loose') {
        toy.syncFromBody()
        // Squash against the ground, not along whichever way the ball has rolled.
        if (squash > 0.01) toy.group.quaternion.identity()
      } else if (toyState === 'carried') {
        forward.set(Math.sin(dog.body.heading), 0, Math.cos(dog.body.heading))
        toy.group.position.copy(dog.mouth).addScaledVector(forward, toy.id === 'frisbee' ? 0.2 : 0.04)
        toy.group.rotation.set(0, dog.body.heading, toy.id === 'stick' ? Math.PI / 2 : 0)
      } else {
        const rate = 1 - Math.exp(-14 * delta)
        toy.group.position.lerp(hand, rate)
        toy.group.rotation.set(toy.id === 'frisbee' ? 0.35 : 0.4, toy.group.rotation.y + delta * 0.6, toy.id === 'stick' ? 1 : 0)
      }
      const toyPlace = toy.group.position
      trail.update(toyPlace, toyState === 'loose' && toySpeed > 4, TRAILS[toy.id].width, camera, delta)

      landing.visible = false
      if (guide.visible) {
        const path = guidePositions.array as Float32Array
        predictPath(toy.id, hand, throwSpeed(toy.id, aim.power, aim.turn), path, 0.072)
        // Stop the dots where the path meets the ground, and mark the spot.
        let shown = GUIDE_POINTS
        for (let index = 2; index < GUIDE_POINTS; index++) {
          const floor = terrain.heightAt(path[index * 3], path[index * 3 + 2])
          if (path[index * 3 + 1] > floor) continue
          shown = index
          landing.position.set(path[index * 3], floor + 0.12, path[index * 3 + 2])
          landing.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.08)
          landing.visible = true
          break
        }
        guideGeometry.setDrawRange(0, shown)
        guidePositions.needsUpdate = true
      }

      for (let index = 0; index < crates.length; index++) {
        dummy.position.copy(crates[index].translation())
        dummy.quaternion.copy(crates[index].rotation())
        dummy.updateMatrix()
        crateMesh.setMatrixAt(index, dummy.matrix)
      }
      crateMesh.instanceMatrix.needsUpdate = true
      butterflies.update(delta, elapsed, dogPlace, dog.body.speed)
      hoop.update(delta, night)
      flag.update(delta, elapsed, night)

      updateLook(delta)
      scenery.update(delta, values.wind)
      scenery.uniforms.uTime.value = elapsed
      const { uniforms } = grass
      uniforms.uTime.value = elapsed
      uniforms.uCenter.value.set(camera.position.x, camera.position.z - 19)
      uniforms.uPushers.value[0].set(dogPlace.x, dogPlace.y, dogPlace.z, 0.62)
      uniforms.uPushers.value[1].set(dogPlace.x - Math.sin(dog.body.heading) * 0.6, dogPlace.y, dogPlace.z - Math.cos(dog.body.heading) * 0.6, 0.5)
      uniforms.uPushers.value[2].set(toyPlace.x, toyPlace.y, toyPlace.z, toyState === 'loose' ? 0.45 : 0.01)
      const pointScale = canvas.height * 1.4
      motes.position.set(camera.position.x, terrain.heightAt(camera.position.x, camera.position.z - 10), camera.position.z - 12)
      motes.material.uniforms.uTime.value = elapsed
      motes.material.uniforms.uNight.value = night
      motes.material.uniforms.uColor.value.copy(shades.flowerB).lerp(shades.sunColor, 0.45)
      motes.material.uniforms.uSize.value = pointScale
      weather.uniforms.uTime.value = elapsed
      weather.uniforms.uScale.value = pointScale
      weather.uniforms.uCenter.value.set(camera.position.x, camera.position.y + 2.5, camera.position.z - 12)
      bursts.uniforms.uTime.value = elapsed
      bursts.uniforms.uScale.value = pointScale
      stars.uniforms.uTime.value = elapsed
      stars.uniforms.uPixelRatio.value = canvas.height / Math.max(1, window.innerHeight)
      sky.uniforms.uTime.value = preferences.reducedMotion ? 0 : elapsed
      sky.mesh.position.copy(camera.position)
      stars.points.position.copy(camera.position)
      light.target.position.set(dogPlace.x * 0.7, dogPlace.y, Math.min(dogPlace.z, camera.position.z - 9))
      light.position.copy(light.target.position).addScaledVector(lightDirection, 36)
      lamp.position.set(camera.position.x - 0.5, camera.position.y + 2.2, camera.position.z - 4.5)
    },
    resize(width, height) {
      camera.aspect = width / height
      isNarrow = camera.aspect < 0.9
      camera.fov = isNarrow ? 58 : 48
      camera.updateProjectionMatrix()
    },
    dispose() {
      events.abort()
      clearTimeout(toastTimer)
      sounds.dispose()
      terrain.heightTexture.dispose()
      ground.dispose()
      sky.dispose()
      world.free()
      light.dispose()
      lamp.dispose()
      disposeTree(scene)
      scenery.dispose()
    },
  }
}
