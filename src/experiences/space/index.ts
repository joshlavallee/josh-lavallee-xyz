import { Color, DoubleSide, MeshStandardMaterial, PerspectiveCamera, Plane, Quaternion, Raycaster, Scene, Vector2, Vector3 } from 'three'
import { disposeTree } from '../../core/dispose'
import type { ExperienceFactory } from '../../core/experience'
import { FixedStep } from '../../core/fixed-step'
import { clamp, damp, smoothstep } from '../../core/math'
import { preferences } from '../../core/preferences'
import { createAtmosphere } from './atmosphere'
import { DriftingBody, type Solid } from './drift'
import { FLECK, GAS, SPARK, createDebris, createLamps, createSpecks } from './effects'
import { BODY_SPHERES, PACK_CENTRE, TETHER_CLIP, createExplorer } from './explorer'
import { keepOutDistance, keepOutNormal, shipDistance, shipNormal } from './hull-shape'
import { addRimLight, type RimLight } from './rim'
import { createReflections } from './reflections'
import { createShip } from './ship'
import { createSwarm } from './swarm'
import { ROPE_GIVE, Rope, createTetherMesh, holdOnLine, payOut } from './tether'

const THRUST_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], a: [-1, 0], d: [1, 0], w: [0, 1], s: [0, -1],
}
/** Where the camera rests. The planet is composed around this view. */
const CAMERA_REST = new Vector3(0, 0, 9)
/** Where the astronaut floats on a tall screen and on a wide one: left of the mast, just above the hull. */
const HOME_TALL = new Vector3(-1.12, 0.32, -1.4)
const HOME_WIDE = new Vector3(-2.45, 0.1, 0.2)
/** The tether's full length on a tall screen and on a wide one: long enough to be thrown about, short enough to stay near the frame. */
/** Speed given by Push off, per metre to its target: tuned so the astronaut just reaches it before drifting back. */
const PUSH_SPEED = 1.25
const TETHER_TALL = 4.8
const TETHER_WIDE = 7.5
/** Mixed into the planet's hue so its light on metal is a little yellowed and never a pure primary. */
const PALE = new Color(0.72, 0.72, 0.72)
const FIRE = new Color('#ff6a14')
const FIRE_INFRARED = new Color('#ff8a78')
// In infrared the ship is lit red all over: dark maroon metal with a coral sheen and coral edges.
const SHEEN_INFRARED = new Color('#ff6a58')
const EDGE_INFRARED = new Color('#ff8f7a').multiplyScalar(1.5)
const HEAT_INFRARED = new Color(0.07, 0.006, 0.005)
const AMBIENT_INFRARED = new Color(0.35, 0.02, 0.02)
const LIGHTS_INFRARED = new Color(2, 0.16, 0.2)
const DIM = new Color(0.05, 0.054, 0.047)
const DIM_INFRARED = new Color(0.09, 0.008, 0.007)
const WHITE = new Color(1, 1, 1)
const BLACK = new Color(0, 0, 0)
/** How bright the planet is to the hull's plates, against the tone curve. */
const REFLECTION_STRENGTH = 0.2
const HULL: Solid = { distance: shipDistance, normal: shipNormal }
/** What the astronaut bumps into: the hull, and a floor that keeps them from sliding out of sight beneath it. */
const KEEP_OUT: Solid = { distance: keepOutDistance, normal: keepOutNormal }

export const createSpace: ExperienceFactory = async ({ renderer, canvas, pointer, tier }) => {
  const isHigh = tier === 'high'
  const scene = new Scene()
  scene.background = new Color('#000000')
  const camera = new PerspectiveCamera(45, 1, 0.1, 400)
  camera.position.copy(CAMERA_REST)
  const planetView = camera.clone()
  planetView.lookAt(0, 0, -40)
  planetView.updateMatrixWorld()

  const atmosphere = createAtmosphere({ renderer, tier })
  // The planet is the only light, and there are no lamps: polished plates mirror a small sky tinted
  // like it, and every dark surface takes a thin edge of its colour where it is seen side-on.
  const fire = FIRE.clone()
  const glow = new Color()
  const dim = DIM.clone()
  const rim: RimLight = { glow, fire, ambient: new Color(1, 1, 1), heat: new Color(0, 0, 0) }
  const reflections = createReflections(renderer)
  reflections.draw(atmosphere.glow, fire, REFLECTION_STRENGTH, dim)
  const ship = createShip({ isDetailed: isHigh, reflections: reflections.texture, rim })
  const explorer = createExplorer(reflections.texture, rim)
  const lamps = createLamps(ship.lamps)
  ship.group.add(lamps.points)
  const specks = createSpecks(384)
  const swarm = createSwarm(isHigh)
  const debris = createDebris(isHigh ? 34 : 16, ship.frameMaterial)
  const rope = new Rope(isHigh ? 30 : 20)
  const tetherMaterial = new MeshStandardMaterial({ color: '#2b3032', flatShading: true, roughness: 0.55, metalness: 0.4, side: DoubleSide, envMap: reflections.texture, envMapIntensity: 0.6 })
  addRimLight(tetherMaterial, rim, 0.3)
  const tether = createTetherMesh(rope, tetherMaterial)

  scene.add(atmosphere.group, ship.group, explorer.group, tether.mesh, specks.points, debris.mesh, swarm.mesh)

  const body = new DriftingBody(0.22)
  const home = HOME_WIDE.clone()
  const restTurn = new Quaternion().setFromAxisAngle(new Vector3(-0.25, 0.75, 0.6).normalize(), 0.24)
  body.orientation.copy(restTurn)
  body.spin.set(0.02, 0.05, 0.03)

  const raycaster = new Raycaster()
  const pointerPosition = new Vector2()
  const dragPlane = new Plane()
  const dragPoint = new Vector3()
  const grabOffset = new Vector3()
  const facing = new Vector3()
  const force = new Vector3()
  const torque = new Vector3()
  const clip = new Vector3()
  const scratch = new Vector3()
  const aim = new Vector3()
  const shove = new Vector3()
  const lastVelocity = new Vector3()
  const turn = new Quaternion()
  const drape = new Vector3(0, -0.5, 0)
  const thrust = new Vector2()
  const pressedKeys = new Set<string>()
  const clock = new FixedStep(1 / 120, 6)
  let isHeld = false
  let isPlaced = false
  let isInfrared = false
  let infrared = 0
  let lineOut = 2
  let tetherLength = TETHER_WIDE
  let reelTime = 0
  let puffWait = 0
  let knockWait = 0
  let hardestKnock = 0
  let redrawWait = 0
  let arrival = 0
  let time = 0
  let swayX = 0
  let swayY = 0

  const castPointer = () => {
    pointerPosition.set(pointer.x, pointer.y)
    raycaster.setFromCamera(pointerPosition, camera)
  }
  /** True when the pointer is over the astronaut. Generous, so a thumb can catch a moving figure. */
  const isOverExplorer = () => {
    const { ray } = raycaster
    const reach = tier === 'low' ? 0.62 : 0.42
    for (const height of [0.7, 0.3, -0.1, -0.5, -0.85]) {
      scratch.set(0, height, 0).applyQuaternion(body.orientation).add(body.position)
      if (ray.distanceToPoint(scratch) < reach) return true
    }
    return false
  }

  const events = new AbortController()
  canvas.addEventListener('pointerdown', () => {
    castPointer()
    isHeld = isOverExplorer()
    if (!isHeld) return
    dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(facing).negate(), body.position)
    // Hold the figure where it was caught, so it does not jump to centre itself under the pointer.
    if (raycaster.ray.intersectPlane(dragPlane, dragPoint)) grabOffset.copy(body.position).sub(dragPoint)
    else grabOffset.set(0, 0, 0)
    reelTime = 0
    canvas.style.cursor = 'grabbing'
  }, { signal: events.signal })
  const letGo = () => {
    isHeld = false
    canvas.style.cursor = ''
  }
  window.addEventListener('pointerup', letGo, { signal: events.signal })
  window.addEventListener('pointercancel', letGo, { signal: events.signal })
  // Arrow keys or WASD fire the astronaut's thrusters.
  window.addEventListener('keydown', (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    if (!THRUST_KEYS[key] || event.metaKey || event.ctrlKey || event.altKey || (event.target as Element).closest?.('button, a, input, [popover]')) return
    pressedKeys.add(key)
    event.preventDefault()
  }, { signal: events.signal })
  window.addEventListener('keyup', (event) => pressedKeys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key), { signal: events.signal })
  window.addEventListener('blur', () => pressedKeys.clear(), { signal: events.signal })

  const simulate = (step: number) => {
    const { position, velocity, spin, orientation } = body
    if (isHeld && raycaster.ray.intersectPlane(dragPlane, dragPoint)) {
      // A stiff, nearly critically damped spring: the figure follows the hand and keeps its speed when released.
      dragPoint.add(grabOffset)
      force.set((dragPoint.x - position.x) * 70 - velocity.x * 13, (dragPoint.y - position.y) * 70 - velocity.y * 13, (dragPoint.z - position.z) * 70 - velocity.z * 13)
      force.clampLength(0, 90)
    } else {
      // Left alone, they drift slowly back to their place. Reeling in does the same, firmly.
      const pull = reelTime > 0 ? 2.6 : 0.6
      const drag = reelTime > 0 ? 2.2 : 0.75
      force.set((home.x - position.x) * pull - velocity.x * drag, (home.y - position.y) * pull - velocity.y * drag, (home.z - position.z) * pull * 1.6 - velocity.z * drag * 1.5)
      force.x += thrust.x * 2.6
      force.y += thrust.y * 2.6
    }
    // Ease back to facing the planet, upright: the pose the scene is composed around.
    turn.copy(orientation).invert().premultiply(restTurn)
    if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w)
    torque.set(turn.x, turn.y, turn.z).multiplyScalar(2 * body.inertia * (isHeld ? 1 : 2.2)).addScaledVector(spin, -body.inertia * (isHeld ? 2 : 1.3))
    // Being pulled along by the hand swings the legs out behind.
    if (isHeld) torque.addScaledVector(scratch.set(velocity.y, 0, -velocity.x).multiplyScalar(0.02), 1)
    body.step(step, force, torque)

    clip.copy(TETHER_CLIP).applyQuaternion(orientation).add(position)
    // Line already lying round the hull counts: the reel must have at least that much out.
    lineOut = Math.min(Math.max(payOut(lineOut, clip.distanceTo(ship.cleat), tetherLength, step), rope.length / ROPE_GIVE), tetherLength)
    body.restrain(ship.cleat, TETHER_CLIP, tetherLength)
    hardestKnock = Math.max(hardestKnock, body.bump(BODY_SPHERES, KEEP_OUT, 0.45))
    clip.copy(TETHER_CLIP).applyQuaternion(orientation).add(position)
    rope.step(ship.cleat, clip, Math.max(lineOut, clip.distanceTo(ship.cleat)), step, drape, HULL)
    holdOnLine(body, rope, TETHER_CLIP, tetherLength)
  }

  // Only the planet's hue is taken from it; how bright it looks on the hull is decided here, so the
  // ship keeps its exposure whatever the planet is doing.
  const applyColours = () => {
    glow.copy(atmosphere.glow).multiplyScalar(1 / Math.max(atmosphere.glow.r, atmosphere.glow.g, atmosphere.glow.b, 1e-3))
    ship.edgeColor.copy(glow).lerp(PALE, 0.08)
    glow.lerp(PALE, 0.22)
    // Every lerp below does nothing at all while infrared is off, so the visible view is untouched.
    glow.lerp(SHEEN_INFRARED, infrared)
    ship.edgeColor.lerp(EDGE_INFRARED, infrared)
    ship.lightColor.lerpColors(WHITE, LIGHTS_INFRARED, infrared)
    lamps.uniforms.uTint.value.copy(ship.lightColor)
    explorer.lights.copy(ship.lightColor)
    rim.ambient.lerpColors(WHITE, AMBIENT_INFRARED, infrared)
    rim.heat.lerpColors(BLACK, HEAT_INFRARED, infrared)
    dim.lerpColors(DIM, DIM_INFRARED, infrared)
    fire.lerpColors(FIRE, FIRE_INFRARED, infrared)
    specks.uniforms.uGlow.value.set(glow.r, glow.g, glow.b)
  }
  const redrawReflections = () => {
    const texture = reflections.draw(glow, fire, REFLECTION_STRENGTH, dim)
    ship.setReflections(texture)
    explorer.suit.envMap = explorer.glass.envMap = tetherMaterial.envMap = texture
  }

  // For the scripts that check this scene while it is being worked on: where the astronaut is and what has happened.
  if (import.meta.env.DEV) {
    Object.assign(window, {
      spaceDebug: () => {
        scratch.copy(body.position).project(camera)
        const clearance = Math.min(...BODY_SPHERES.map((sphere) => {
          const centre = sphere.offset.clone().applyQuaternion(body.orientation).add(body.position)
          return shipDistance(centre.x, centre.y, centre.z) - sphere.radius
        }))
        const round = (value: number) => Math.round(value * 100) / 100
        return {
          position: body.position.toArray().map(round), speed: round(body.velocity.length()), spin: round(body.spin.length()),
          screen: [Math.round((scratch.x + 1) * 0.5 * canvas.clientWidth), Math.round((1 - scratch.y) * 0.5 * canvas.clientHeight)],
          span: round(clip.distanceTo(ship.cleat)), lineOut: round(lineOut), ropeLength: round(rope.length), clearance: round(clearance), isHeld,
        }
      },
    })
  }

  atmosphere.setCalm(preferences.reducedMotion)
  await atmosphere.prepare()
  applyColours()
  redrawReflections()

  return {
    scene, camera,
    controls: {
      title: 'Space controls',
      items: [
        { kind: 'choice', label: 'Spectrum', value: 'visible', options: [{ value: 'visible', label: 'Visible' }, { value: 'infrared', label: 'Infrared' }], onChange: (value) => { isInfrared = value === 'infrared' } },
        {
          kind: 'action', label: 'Push off',
          onPress: () => {
            // A kick up and away from the hull, aimed at a spot that is still inside the frame.
            reelTime = 0
            const depth = camera.position.z - body.position.z
            const halfHeight = depth * Math.tan((camera.fov * Math.PI) / 360)
            const side = Math.random() < 0.5 ? -1 : 1
            scratch.set(side * (0.25 + Math.random() * 0.4) * halfHeight * camera.aspect, (0.2 + Math.random() * 0.4) * halfHeight, body.position.z).sub(body.position)
            // The drift home resists the kick, so it needs a little more speed than the distance alone.
            body.velocity.addScaledVector(scratch, PUSH_SPEED)
            body.spin.add(scratch.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2.4))
          },
        },
        { kind: 'action', label: 'Reel in', onPress: () => { reelTime = 3.5 } },
      ],
    },
    update({ delta }) {
      const isStill = preferences.reducedMotion
      const calm = isStill ? 0.25 : 1
      time += delta
      reelTime = Math.max(reelTime - delta, 0)
      thrust.set(0, 0)
      for (const key of pressedKeys) thrust.set(thrust.x + THRUST_KEYS[key][0], thrust.y + THRUST_KEYS[key][1])
      thrust.clampLength(0, 1)
      castPointer()

      lastVelocity.copy(body.velocity)
      hardestKnock = 0
      clock.advance(delta, simulate)
      explorer.group.position.copy(body.position)
      explorer.group.quaternion.copy(body.orientation)
      // How hard the body was pushed this frame, in its own frame: loose limbs trail the other way.
      shove.copy(body.velocity).sub(lastVelocity).divideScalar(Math.max(delta, 1e-3) * 14).applyQuaternion(turn.copy(body.orientation).invert())
      explorer.pose(time, delta, shove, calm)
      tether.update()
      ship.update(time, isStill)
      debris.update(time * calm)

      // Thrusters puff from the pack when steered, when reeling in, or when working back from a long throw.
      aim.set(home.x - body.position.x, home.y - body.position.y, 0)
      const isSteering = thrust.lengthSq() > 0
      if (isSteering) aim.set(thrust.x, thrust.y, 0)
      puffWait -= delta
      if (puffWait <= 0 && !isHeld && (isSteering || aim.length() > (reelTime > 0 ? 0.5 : 1.6))) {
        puffWait = isSteering ? 0.04 : 0.1
        aim.normalize().negate()
        scratch.copy(PACK_CENTRE).applyQuaternion(body.orientation).add(body.position).addScaledVector(aim, 0.3)
        specks.emit(GAS, scratch, aim, 2.4, 0.4, 3)
      }
      // A knock against the hull throws a few flecks, and a hard one some sparks.
      knockWait -= delta
      if (hardestKnock > 0.5 && knockWait <= 0) {
        knockWait = 0.25
        scratch.set(0, -0.7, 0).applyQuaternion(body.orientation).add(body.position)
        shipNormal(aim, scratch.x, scratch.y, scratch.z)
        scratch.addScaledVector(aim, -0.25)
        specks.emit(FLECK, scratch, aim, 0.3 + hardestKnock * 0.3, 0.9, Math.min(4 + hardestKnock * 5, 16))
        if (hardestKnock > 2.2) specks.emit(SPARK, scratch, aim, 0.8 + hardestKnock * 0.4, 0.9, Math.min(hardestKnock * 4, 14))
      }

      // Colours follow the planet. The reflected sky is redrawn only while its colour is moving.
      infrared = damp(infrared, isInfrared ? 1 : 0, 2.4, delta)
      if (Math.abs(infrared - (isInfrared ? 1 : 0)) < 0.002) infrared = isInfrared ? 1 : 0
      atmosphere.setInfrared(infrared)
      atmosphere.setCalm(isStill)
      applyColours()
      redrawWait -= 1
      const staleness = reflections.staleness(glow)
      if (staleness > 0.004 && (redrawWait <= 0 || staleness > 0.5)) {
        redrawReflections()
        redrawWait = 10
      }

      // The opening: the camera starts low over the hull and rises into place. After that it sways
      // very slightly, on its own and with the pointer, so the ship slides a little against the planet.
      arrival = isStill ? 1 : Math.min(arrival + delta / 6, 1)
      const settle = 1 - smoothstep(0, 1, arrival)
      const sway = isStill ? 0 : 1
      const leanX = (pointer.isInside ? pointer.x * 0.2 : Math.sin(time * 0.11) * 0.12) * sway
      const leanY = (pointer.isInside ? pointer.y * 0.12 : Math.sin(time * 0.083 + 2) * 0.08) * sway
      swayX = damp(swayX, leanX, 1.8, delta)
      swayY = damp(swayY, leanY, 1.8, delta)
      camera.position.set(CAMERA_REST.x + swayX + settle * 0.35, CAMERA_REST.y + swayY - settle * 0.62, CAMERA_REST.z + settle * 1.1)
      camera.lookAt(swayX * 0.45, swayY * 0.45 - settle * 1.6, -40)
      camera.updateMatrixWorld()

      // The planet has a view of its own that never moves. It is far too big and far away to shift when
      // the camera does: only the ship and what floats near it may.
      if (planetView.aspect !== camera.aspect) {
        planetView.aspect = camera.aspect
        planetView.updateProjectionMatrix()
      }
      atmosphere.update(delta, planetView)

      const pixelRatio = renderer.getPixelRatio()
      swarm.update(delta, infrared, isInfrared, isStill, body.position)
      swarm.fit(canvas.clientWidth, canvas.clientHeight, pixelRatio, camera)
      specks.uniforms.uTime.value = time
      specks.uniforms.uPixelRatio.value = pixelRatio * (canvas.clientHeight / 800)
      lamps.uniforms.uTime.value = time
      lamps.uniforms.uSteady.value = isStill ? 1 : 0
      lamps.uniforms.uScale.value = (canvas.clientHeight * pixelRatio) / (2 * Math.tan((camera.fov * Math.PI) / 360))
      if (!isHeld) canvas.style.cursor = pointer.isInside && isOverExplorer() ? 'grab' : ''
    },
    resize(width, height) {
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      atmosphere.resize(width, height)
      // A tall screen is narrow, so the astronaut floats closer to the mast there.
      const wide = clamp((camera.aspect - 0.56) / 0.9, 0, 1)
      home.lerpVectors(HOME_TALL, HOME_WIDE, wide)
      tetherLength = TETHER_TALL + (TETHER_WIDE - TETHER_TALL) * wide
      if (isPlaced) return
      isPlaced = true
      body.position.copy(home)
    },
    preferencesChanged() { atmosphere.setCalm(preferences.reducedMotion) },
    dispose() {
      events.abort()
      canvas.style.cursor = ''
      if (import.meta.env.DEV) Reflect.deleteProperty(window, 'spaceDebug')
      scene.remove(atmosphere.group)
      atmosphere.dispose()
      reflections.dispose()
      disposeTree(scene)
    },
  }
}
