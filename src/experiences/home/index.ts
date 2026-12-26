import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3 } from 'three'
import { disposeTree } from '../../core/dispose'
import type { Control, ExperienceFactory } from '../../core/experience'
import { FixedStep } from '../../core/fixed-step'
import { clamp, damp, mix, smoothstep } from '../../core/math'
import { preferences } from '../../core/preferences'
import { ROUTES } from '../../routes'
import { create, mover } from '../../ui/dom'
import { createBuoys, type Buoy } from './buoys'
import { Mirror } from './mirror'
import { PALETTES, type PaletteId } from './palettes'
import { createNoiseTexture, createSky, createSkyUniforms, SkyPainter } from './sky'
import { createSurface, hitWaterPlane, LINE_STYLES, WaterEnergy, type LineStyle } from './surface'
import { swellHeight, WaterSurface } from './water'

const FEATURED = 'village'
const TAGLINES: Record<string, string> = {
  village: 'A village you can walk through. Every house is a chapter of Josh’s career.',
  fetch: 'Throw a ball for a dog',
  particlepeg: 'Winnipeg in particles',
  space: 'An astronaut adrift',
}
/** Where each object is moored (x, z), in the order island, ball, cube, planet, then the middle of the boat's round. */
const WIDE_HOMES = [[1.9, 0.5], [4.2, 1.2], [4.6, -3.2], [0.6, -4.0], [3.1, -1.6]] as const
const TALL_HOMES = [[-0.5, 3.9], [0.95, 4.5], [-1.25, 0.2], [1.1, 1.4], [0.4, 3.0]] as const

export const createHome: ExperienceFactory = async ({ renderer, canvas, pointer, tier, overlay, navigate }) => {
  const isHigh = tier === 'high'
  const scene = new Scene()
  const camera = new PerspectiveCamera(50, 1, 0.1, 200)
  const water = new WaterSurface(isHigh ? 128 : 96, 26)
  const energy = new WaterEnergy(water)
  const noise = createNoiseTexture()
  const skyUniforms = createSkyUniforms(noise)
  const mirror = new Mirror(isHigh ? 0.5 : 0.35)
  const painter = new SkyPainter(skyUniforms)
  const sky = createSky(skyUniforms)
  const surface = createSurface(water, energy, skyUniforms, mirror.target.texture, isHigh ? 220 : 180)
  const { destinations, boat, setPixels, dispose: disposeBuoys } = createBuoys(mirror, skyUniforms)
  const buoys = [...destinations, boat]
  const clock = new FixedStep(1 / 60)
  const settings = { speed: 1, height: 1, radius: 0.55, strength: 1, palette: 'aurora' as PaletteId, lines: 'contours' as LineStyle }

  const orbLight = new DirectionalLight()
  const fillLight = new DirectionalLight()
  fillLight.position.set(-4, 5, 7)
  const skyLight = new HemisphereLight()
  scene.add(sky, surface.mesh, orbLight, fillLight, skyLight, ...buoys.map((buoy) => buoy.group))
  const hiddenFromMirror = [sky, surface.mesh]

  // The words: the featured scene first, then the rest. These links are the accessible way in.
  const routes = ROUTES.filter((route) => route.id !== 'home')
  const linkFor = (routeId: string) => routes.find((route) => route.id === routeId)!
  const featuredLink = create('a', { href: linkFor(FEATURED).path, class: 'feature surface', 'data-route': FEATURED },
    create('span', { class: 'feature-kicker' }, 'Start here'),
    create('strong', {}, linkFor(FEATURED).label),
    create('span', { class: 'feature-text' }, TAGLINES[FEATURED]))
  const otherLinks = routes.filter((route) => route.id !== FEATURED)
    .map((route) => create('a', { href: route.path, class: 'button surface', 'data-route': route.id }, route.label))
  const links = [featuredLink, ...otherLinks]
  const labels = destinations.map((buoy) => create('span', { class: 'buoy-label', 'data-route': buoy.route },
    create('b', {}, linkFor(buoy.route!).label), create('small', {}, buoy.route === FEATURED ? 'Start here' : TAGLINES[buoy.route!])))
  const intro = create('section', { class: 'intro' },
    create('h1', {}, 'Josh Lavallee'),
    create('p', {}, 'Software developer in Winnipeg. ', create('span', { class: 'intro-aside' }, 'This is where he plays with real-time graphics. '), 'Stir the water, then open something floating on it.'),
    create('nav', { 'aria-label': 'Scenes' }, create('ul', {}, ...links.map((link) => create('li', {}, link)))))
  overlay.append(create('div', { class: 'buoy-labels', 'aria-hidden': 'true' }, ...labels), intro)

  const palette = { low: new Color(), middle: new Color(), high: new Color() }
  const moonlight = new Color('#a9bcff')
  const sunlight = new Color('#ffe0b0')
  const white = new Color('#ffffff')
  let light = preferences.colorMode === 'light' ? 1 : 0
  let orbAcross = 0.5
  let isTall = false
  const applyPalette = () => {
    const [low, middle, high] = PALETTES[settings.palette].colors
    skyUniforms.uLow.value.copy(palette.low.set(low))
    skyUniforms.uMiddle.value.copy(palette.middle.set(middle))
    skyUniforms.uHigh.value.copy(palette.high.set(high))
    applyLight()
  }
  /** Everything that changes between night and day. Runs every frame while one turns into the other. */
  const applyLight = () => {
    skyUniforms.uLight.value = light
    // The moon sets as the sun comes up in the same place, and the other way round.
    const height = mix(-0.07, (isTall ? 0.26 : 0.125) + light * 0.025, Math.abs(1 - 2 * light) ** 0.7)
    skyUniforms.uOrb.value.set(orbAcross, height, -Math.sqrt(1 - orbAcross * orbAcross)).normalize()
    orbLight.position.copy(skyUniforms.uOrb.value).multiplyScalar(10).setY(mix(4, 3, light))
    orbLight.color.lerpColors(moonlight, sunlight, light)
    orbLight.intensity = mix(2.2, 2.4, light)
    fillLight.color.lerpColors(palette.high, white, 0.75)
    fillLight.intensity = mix(1.5, 0.7, light)
    skyLight.color.lerpColors(palette.middle, white, mix(0.45, 0.85, light))
    skyLight.groundColor.lerpColors(palette.low, white, mix(0.1, 0.5, light))
    skyLight.intensity = mix(0.9, 0.95, light)
  }
  applyPalette()

  const raycaster = new Raycaster()
  const pointerPosition = new Vector2()
  const target = new Vector3()
  const previous = new Vector3()
  const middle = new Vector3()
  const cameraHome = new Vector3()
  const cameraAim = new Vector3()
  const lookingAt = new Vector3()
  const labelPlaces = new Float32Array(labels.length * 2)
  const labelWidths = new Float32Array(labels.length)
  const moveLabels = labels.map(mover)
  const labelHeights = new Float32Array(labels.length)
  const labelHidden = new Uint8Array(labels.length)
  /** Where the words are, in pixels: left, top, right, bottom. Labels keep out of it. */
  const wordsBox = new Float32Array(4)
  let isTracking = false
  let hasLaidOut = false
  let width = 1
  let height = 1
  let time = 0
  let hovered: Buoy | undefined
  let pressed: Buoy | undefined
  let focused: string | undefined
  let labelled: string | undefined
  let dive: { buoy: Buoy; address: string; progress: number } | undefined
  let beacon = 0
  let nextMeteor = 6

  const castPointer = () => {
    pointerPosition.set(pointer.x, pointer.y)
    raycaster.setFromCamera(pointerPosition, camera)
  }
  /** The nearest object under the pointer. Fingers get a more generous target. */
  const buoyUnderPointer = () => {
    castPointer()
    let nearest: Buoy | undefined
    let nearestDistance = Infinity
    for (const buoy of buoys) {
      middle.copy(buoy.group.position).y += buoy.shape.middle
      const distance = raycaster.ray.origin.distanceTo(middle)
      if (raycaster.ray.distanceToPoint(middle) < buoy.radius * (isHigh ? 1.35 : 1.7) && distance < nearestDistance) {
        nearest = buoy
        nearestDistance = distance
      }
    }
    return nearest
  }
  const heightAt = (x: number, z: number) => (swellHeight(x, z, time) + water.heightAt(x, z)) * settings.height
  const disturb = (x: number, z: number, radius: number, impulse: number) => water.disturb(x, z, radius, impulse)

  /** Glides in towards an object before its scene opens. */
  const open = (buoy: Buoy) => {
    if (dive) return
    const address = linkFor(buoy.route!).path
    if (preferences.reducedMotion) {
      navigate(address)
      return
    }
    dive = { buoy, address, progress: 0 }
    buoy.velocity.y += 2.6
    overlay.classList.add('is-leaving')
  }

  const events = new AbortController()
  const listening = { signal: events.signal }
  canvas.addEventListener('pointerdown', () => {
    pressed = buoyUnderPointer()
    if (pressed === boat) boat.velocity.y += 3.4 // a small hop
    else if (pressed) pressed.velocity.y -= 2.2
    else if (hitWaterPlane(raycaster.ray.origin, raycaster.ray.direction, target)) water.disturb(target.x, target.z, settings.radius * 1.5, -7 * settings.strength)
  }, listening)
  canvas.addEventListener('pointerup', () => {
    const released = buoyUnderPointer()
    if (released?.route && released === pressed) open(released)
    pressed = undefined
  }, listening)
  links.forEach((link) => {
    const buoy = destinations.find((candidate) => candidate.route === link.dataset.route)!
    const point = (isPointing: boolean) => () => { focused = isPointing ? buoy.route : undefined }
    link.addEventListener('pointerenter', point(true), listening)
    link.addEventListener('pointerleave', point(false), listening)
    link.addEventListener('focus', point(true), listening)
    link.addEventListener('blur', point(false), listening)
    // A plain click dives in first. Anything else (a new tab, say) is left to the browser.
    link.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || preferences.reducedMotion) return
      event.preventDefault()
      open(buoy)
    }, listening)
  })

  const stirWater = (delta: number) => {
    if (!pointer.isInside || dive) {
      isTracking = false
      return
    }
    castPointer()
    if (!hitWaterPlane(raycaster.ray.origin, raycaster.ray.direction, target)) {
      isTracking = false
      return
    }
    if (isTracking) {
      const distance = previous.distanceTo(target)
      const strength = clamp(distance / Math.max(delta, 1e-3) / 8, 0, 1.6) * settings.strength
      const steps = Math.min(8, Math.ceil(distance / 0.25))
      for (let step = 1; step <= steps; step++) {
        const along = step / steps
        water.disturb(previous.x + (target.x - previous.x) * along, previous.z + (target.z - previous.z) * along, settings.radius, (strength * 1.5) / steps)
      }
    }
    previous.copy(target)
    isTracking = true
  }

  /** Floating things nudge each other apart instead of passing through. */
  const separate = (delta: number) => {
    for (let first = 0; first < buoys.length; first++) {
      for (let second = first + 1; second < buoys.length; second++) {
        const one = buoys[first]
        const other = buoys[second]
        const offsetX = other.group.position.x - one.group.position.x
        const offsetZ = other.group.position.z - one.group.position.z
        const distance = Math.hypot(offsetX, offsetZ) + 1e-4
        const overlap = (one.radius + other.radius) * 1.15 - distance
        if (overlap <= 0 || Math.abs(other.group.position.y - one.group.position.y) > one.radius + other.radius) continue
        const push = (overlap * 14 * delta) / distance
        one.velocity.x -= offsetX * push
        one.velocity.z -= offsetZ * push
        other.velocity.x += offsetX * push
        other.velocity.z += offsetZ * push
      }
    }
  }

  const layOut = () => {
    const homes = isTall ? TALL_HOMES : WIDE_HOMES
    // On a window between a phone and a laptop the objects draw in towards the middle.
    const squeeze = isTall ? 1 : clamp(camera.aspect / 1.7, 0.62, 1.12)
    // On a small window the words take up more of it, so whatever is nearest them moves over.
    const crowding = isTall ? 0 : clamp((1300 - width) / 500, 0, 1)
    destinations.forEach((buoy, index) => buoy.moveHome((homes[index][0] + crowding * Math.max(0, 2.8 - homes[index][0]) * 0.5) * squeeze, homes[index][1], !hasLaidOut))
    if (!hasLaidOut) boat.moveHome(homes[4][0] * squeeze + 1.2, homes[4][1], true)
    hasLaidOut = true
    orbAcross = isTall ? 0.07 : clamp(0.44 * squeeze, 0.2, 0.5)
    if (isTall) {
      cameraHome.set(0, 3.7, 10.4)
      // The words sit above the objects here. The more of the screen they take, the further down the view tips.
      cameraAim.set(0, 1.5 + clamp(intro.getBoundingClientRect().bottom / height - 0.43, 0, 0.2) * 11, 0)
    } else {
      cameraHome.set(0, 3.2, 7.6)
      cameraAim.set(0, 1.8, 0)
    }
    camera.fov = isTall ? 60 : 50
    camera.updateProjectionMatrix()
    applyLight()
  }

  const placeLabels = () => {
    for (let index = 0; index < destinations.length; index++) {
      const buoy = destinations[index]
      middle.copy(buoy.group.position).y += buoy.shape.top * buoy.group.scale.y + 0.08
      middle.project(camera)
      // Kept on the screen, even when the object it names is half off it.
      const margin = labelWidths[index] / 2 + 8
      const x = Math.round(clamp((middle.x * 0.5 + 0.5) * width, margin, Math.max(margin, width - margin)))
      const y = Math.round((0.5 - middle.y * 0.5) * height)
      if (x === labelPlaces[index * 2] && y === labelPlaces[index * 2 + 1]) continue
      labelPlaces[index * 2] = x
      labelPlaces[index * 2 + 1] = y
      moveLabels[index](x, y)
    }
    // A label that would cover the words, or a label before it, steps aside: the links say the same thing.
    for (let index = 0; index < labels.length; index++) {
      const gap = labelHidden[index] ? 8 : 2 // a hidden one needs clear room to come back, so it does not flicker
      const halfWidth = labelWidths[index] / 2 + gap
      const x = labelPlaces[index * 2]
      const bottom = labelPlaces[index * 2 + 1] + gap
      const top = bottom - labelHeights[index] - 10 - gap * 2
      let isCovered = x + halfWidth > wordsBox[0] && x - halfWidth < wordsBox[2] && bottom > wordsBox[1] && top < wordsBox[3]
      for (let earlier = 0; earlier < index && !isCovered; earlier++) {
        if (labelHidden[earlier]) continue
        const earlierBottom = labelPlaces[earlier * 2 + 1]
        isCovered = Math.abs(x - labelPlaces[earlier * 2]) < halfWidth + labelWidths[earlier] / 2 && bottom > earlierBottom - labelHeights[earlier] - 10 && top < earlierBottom
      }
      if (isCovered === (labelHidden[index] === 1)) continue
      labelHidden[index] = isCovered ? 1 : 0
      labels[index].classList.toggle('is-hidden', isCovered)
    }
  }

  /** One step of the simulation: the water, then everything floating on it. */
  const simulate = (step: number) => {
    time += preferences.reducedMotion ? step * 0.35 : step
    water.step(step)
    // The paper boat's mooring wanders in a slow round, so it sails.
    const homes = isTall ? TALL_HOMES : WIDE_HOMES
    boat.home.set(homes[4][0] + Math.cos(time * 0.07) * (isTall ? 0.5 : 1.5), 0, homes[4][1] + Math.sin(time * 0.07) * 1.2)
    separate(step)
    for (const buoy of buoys) buoy.step(step, heightAt, disturb)
  }

  const controlItems = (): Control[] => [
    { kind: 'range', label: 'Speed', min: 0.1, max: 2.5, step: 0.1, value: settings.speed, onChange: (value) => { settings.speed = value } },
    { kind: 'range', label: 'Wave height', min: 0.2, max: 2, step: 0.1, value: settings.height, onChange: (value) => { settings.height = value } },
    { kind: 'range', label: 'Pointer size', min: 0.3, max: 1.5, step: 0.05, value: settings.radius, onChange: (value) => { settings.radius = value } },
    { kind: 'range', label: 'Pointer strength', min: 0.2, max: 2.5, step: 0.1, value: settings.strength, onChange: (value) => { settings.strength = value } },
    {
      kind: 'choice', label: 'Colours', value: settings.palette,
      options: Object.entries(PALETTES).map(([value, entry]) => ({ value, label: entry.label, swatches: [...entry.colors] })),
      onChange: (value) => { settings.palette = value as PaletteId; applyPalette() },
    },
    {
      kind: 'choice', label: 'Lines', value: settings.lines,
      options: [{ value: 'contours', label: 'Contours' }, { value: 'grid', label: 'Grid' }, { value: 'none', label: 'None' }],
      onChange: (value) => { settings.lines = value as LineStyle },
    },
  ]

  // Build every shader now, while the page is still covered, so that the first frames are smooth.
  width = innerWidth
  height = innerHeight
  camera.aspect = width / height
  isTall = camera.aspect < 0.9
  layOut()
  camera.position.copy(cameraHome)
  camera.lookAt(cameraAim)
  camera.updateMatrixWorld()
  painter.paint(renderer)
  mirror.render(renderer, scene, camera, hiddenFromMirror)
  await renderer.compileAsync(scene, camera)

  return {
    scene, camera,
    // Read after the address has been applied, so the panel shows the colours a link asked for.
    get controls() { return { title: 'Water controls', items: controlItems() } },
    update({ delta }) {
      const isCalm = preferences.reducedMotion
      stirWater(delta)
      clock.advance(delta * settings.speed, simulate)
      energy.update(delta)
      surface.heights.needsUpdate = true
      surface.glow.needsUpdate = true
      surface.uniforms.uScale.value = settings.height
      surface.uniforms.uLines.value = LINE_STYLES[settings.lines]
      skyUniforms.uTime.value = time

      // Night turns into day, and back, over a second or so.
      const targetLight = preferences.colorMode === 'light' ? 1 : 0
      if (light !== targetLight) {
        light = isCalm || Math.abs(light - targetLight) < 0.004 ? targetLight : damp(light, targetLight, 2.6, delta)
        applyLight()
      }

      // Shooting stars, now and then.
      const meteor = skyUniforms.uMeteor.value
      if (meteor.z > 0) meteor.z = meteor.z + delta / 0.8 >= 1 ? 0 : meteor.z + delta / 0.8
      else if (time > nextMeteor && !isCalm) {
        meteor.set(0.1 + Math.random() * 0.8, 0.13 + Math.random() * 0.08, 0.001, 0)
        nextMeteor = time + 9 + Math.random() * 14
      }

      // The camera leans a little with the pointer, and glides in when a scene is opening.
      if (dive) {
        dive.progress = Math.min(1, dive.progress + delta / 0.7)
        const eased = dive.progress * dive.progress
        middle.copy(dive.buoy.group.position).y += dive.buoy.shape.middle
        camera.position.lerpVectors(cameraHome, middle, eased * 0.82)
        lookingAt.lerpVectors(cameraAim, middle, smoothstep(0, 0.6, dive.progress))
        if (dive.progress === 1 && dive.address) {
          navigate(dive.address)
          dive.address = ''
        }
      } else {
        const lean = pointer.isInside && !isCalm && isHigh ? 1 : 0
        camera.position.x = damp(camera.position.x, cameraHome.x + pointer.x * 0.4 * lean, 2.5, delta)
        camera.position.y = damp(camera.position.y, cameraHome.y + pointer.y * 0.16 * lean, 2.5, delta)
        camera.position.z = cameraHome.z
        lookingAt.copy(cameraAim)
      }
      camera.lookAt(lookingAt)
      camera.updateMatrixWorld()

      const nextHovered = pointer.isInside && !dive ? buoyUnderPointer() : undefined
      if (nextHovered !== hovered) {
        hovered = nextHovered
        canvas.style.cursor = hovered?.route ? 'pointer' : ''
        for (const link of links) link.classList.toggle('is-hovered', link.dataset.route === hovered?.route)
      }
      const pointedAt = dive?.buoy.route ?? focused ?? hovered?.route
      if (pointedAt !== labelled) {
        labelled = pointedAt
        for (const label of labels) label.classList.toggle('is-active', label.dataset.route === pointedAt)
      }
      let lit: Buoy | undefined
      for (const buoy of buoys) {
        const isPointedAt = buoy.route !== undefined && buoy.route === pointedAt
        if (isPointedAt) lit = buoy
        buoy.animate(time, delta, isPointedAt)
      }

      // A ring of light around whatever is pointed at. Left alone, the island sends one out now and then.
      const ring = surface.uniforms.uBeacon.value
      beacon = damp(beacon, lit ? 1 : 0, 6, delta)
      if (lit || beacon > 0.02) {
        const around = lit ?? destinations[0]
        if (lit) ring.set(around.group.position.x, around.group.position.z, around.radius * 1.75 + Math.sin(time * 3) * 0.05, 0)
        ring.w = beacon * 0.3
      } else {
        const pulse = isCalm ? 0.4 : (time * 0.22) % 1
        ring.set(destinations[0].group.position.x, destinations[0].group.position.z, 1.0 + pulse * 1.5, (1 - pulse) * (1 - pulse) * 0.16)
      }

      for (let index = 0; index < buoys.length; index++) {
        const buoy = buoys[index]
        surface.uniforms.uBuoys.value[index].set(buoy.group.position.x, buoy.group.position.z, buoy.radius * 1.15, buoy.wetness)
      }
      placeLabels()
      setPixels(height * renderer.getPixelRatio() * 0.5)
      painter.paint(renderer)
      mirror.render(renderer, scene, camera, hiddenFromMirror)
      surface.uniforms.uMirrorMatrix.value.multiplyMatrices(mirror.camera.projectionMatrix, mirror.camera.matrixWorldInverse)
    },
    resize(newWidth, newHeight) {
      width = newWidth
      height = newHeight
      camera.aspect = width / height
      isTall = camera.aspect < 0.9
      layOut()
      if (!dive) camera.position.copy(cameraHome)
      mirror.resize(width, height)
      labelPlaces.fill(-1)
      labels.forEach((label, index) => {
        labelWidths[index] = label.offsetWidth
        labelHeights[index] = label.offsetHeight
      })
      const words = intro.getBoundingClientRect()
      wordsBox.set([words.left, words.top, words.right, words.bottom])
    },
    /** `?palette=ember` picks the colours, so a look can be linked to. */
    addressChanged(search) {
      const wanted = search.get('palette')
      if (!wanted || !(wanted in PALETTES) || wanted === settings.palette) return
      settings.palette = wanted as PaletteId
      applyPalette()
    },
    dispose() {
      events.abort()
      canvas.style.cursor = ''
      overlay.classList.remove('is-leaving')
      surface.heights.dispose()
      surface.glow.dispose()
      noise.dispose()
      mirror.dispose()
      painter.dispose()
      disposeBuoys()
      disposeTree(scene)
    },
  }
}
