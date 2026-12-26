import { Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, Raycaster, RingGeometry, Scene, SphereGeometry, Vector2, Vector3 } from 'three'
import { disposeTree } from '../../core/dispose'
import type { ExperienceFactory } from '../../core/experience'
import { FixedStep } from '../../core/fixed-step'
import { clamp, damp, wrapAngle } from '../../core/math'
import { loadModel } from '../../core/models'
import { preferences, read, write } from '../../core/preferences'
import { create } from '../../ui/dom'
import { createButterflies } from '../fetch/butterflies'
import { steerAround } from '../fetch/dog-brain'
import { createGrass } from '../fetch/grass'
import { createSky } from '../fetch/scenery'
import { createMotes } from '../shared/motes'
import { createTennisBallTexture } from '../shared/tennis-ball'
import { createStars } from '../space/stars'
import { FollowCamera } from './camera'
import { loadJosh, loadPlaceModels, loadWinnie, type Gesture } from './characters'
import { BALL_RADIUS, Companion, createBall, rollBall } from './companion'
import { createDialogue } from './dialogue'
import { createGround, paintLamplight } from './ground'
import { VillageInput, type Command } from './input'
import { createJournal } from './journal'
import { bridgeAt, BRIDGES, deckHeight, HOUSES, isOverPond, PLACES, START } from './layout'
import { createMinimap } from './minimap'
import { createPond, WATER_LEVEL } from './pond'
import { SIGNS, SKILLS, type Sign } from './profile'
import { Quest, TuneListener } from './quest'
import { RouteFinder } from './route'
import { createScenery } from './scenery'
import { ShapeBuilder } from './shapes'
import { signMiddle, signTop } from './sign-sizes'
import { createSigns } from './signs'
import { Sounds } from './sounds'
import { createAcorns, createFirefly, createHalos } from './sparkle'
import { floorAt, walk, type Walker } from './walker'
import './village.css'

const WIND_UP = 0.18
const PET_DISTANCE = 0.9
const SUN = new Vector3(0.45, 0.8, 0.4).normalize()
const MOON = new Vector3(0.4, 0.75, 0.52).normalize()
const LOOKS = {
  day: { haze: new Color('#c5d99a'), light: new Color('#fff1d2'), sky: new Color('#f0f5e6'), bounce: new Color('#a39c78') },
  night: { haze: new Color('#12283a'), light: new Color('#9fc0ff'), sky: new Color('#6f95cf'), bounce: new Color('#1d3326') },
}
const READ_DISTANCE = 2.2

export const createVillage: ExperienceFactory = async ({ canvas, tier, overlay }) => {
  const [joshView, winnieView, placeModels, butterflyModel] = await Promise.all([loadJosh(), loadWinnie(), loadPlaceModels(), loadModel('Butterfly', 1)])
  const isHigh = tier === 'high'
  const scene = new Scene()
  // Thin enough to see the far side of the village from the lookout, layer behind layer.
  const fog = new Fog('#ffffff', 22, 165)
  scene.fog = fog

  // --- World ---------------------------------------------------------------
  const { terrain, paint } = createGround()
  const landAt = (x: number, z: number) => terrain.heightAt(x, z)
  const shapes = new ShapeBuilder()
  const scenery = createScenery(landAt, isHigh, shapes, placeModels, SUN)
  const { solids } = scenery
  const routes = new RouteFinder(landAt, solids)
  const signs = await createSigns(shapes, landAt, HOUSES.filter((house) => !placeModels.has(house.place)), isHigh)
  const village = new Mesh(shapes.build(), scenery.material)
  village.receiveShadow = true
  // Slower devices get their shadows from the plain stand-ins that scenery adds.
  village.castShadow = isHigh
  const lamplight = paintLamplight(scenery.lamps)
  terrain.mesh.material.emissiveMap = lamplight
  terrain.mesh.material.emissive.set('#8a8a8a')
  scenery.paintLand(terrain.mesh.material)
  const grass = createGrass(terrain, isHigh ? 66000 : 7400, { cover: paint, light: lamplight })
  grass.uniforms.uBase.value.set('#2f5a1c')
  grass.uniforms.uTip.value.set('#a3cc4e')
  grass.uniforms.uFlowerA.value.set('#f4d35e')
  grass.uniforms.uFlowerB.value.set('#e7e2ff')
  grass.uniforms.uHeight.value = 0.62
  grass.uniforms.uFlowers.value = 0.045
  const pond = createPond(terrain)
  const sky = createSky()
  const stars = createStars(isHigh ? 2000 : 900)
  stars.points.scale.setScalar(1.7)
  stars.points.renderOrder = -1
  sky.uniforms.uSun.value.copy(SUN)
  sky.uniforms.uMoon.value.copy(MOON)
  sky.uniforms.uHazeDay.value.copy(LOOKS.day.haze)
  sky.uniforms.uHazeNight.value.copy(LOOKS.night.haze)
  const motes = createMotes(isHigh ? 260 : 100, 30)
  const butterflies = createButterflies(butterflyModel.model, 8, terrain)
  butterflies.mesh.material.emissiveIntensity = 0.12
  const light = new DirectionalLight('#ffffff', 3)
  light.castShadow = true
  light.shadow.mapSize.setScalar(isHigh ? 2048 : 1024)
  light.shadow.camera.left = light.shadow.camera.bottom = -19
  light.shadow.camera.right = light.shadow.camera.top = 19
  light.shadow.camera.far = 80
  light.shadow.bias = -0.0002
  light.shadow.normalBias = 0.02
  const ambient = new HemisphereLight('#ffffff', '#ffffff', 1.5)
  // At night a soft lantern glow keeps Josh and Winnie readable, from just behind the camera's shoulder.
  const lantern = new PointLight('#ffc98a', 0, 9, 1.3)
  const walkable = (x: number, z: number) => floorAt(x, 50, z, landAt, solids)
  const acorns = createAcorns(walkable)
  const firefly = createFirefly()
  const halos = createHalos(scenery.lamps)
  scene.add(terrain.mesh, village, ...scenery.objects, signs.faces, signs.markers, grass.mesh, pond.mesh, sky.mesh, stars.points, motes, butterflies.mesh, light, light.target, ambient, lantern, acorns.group, firefly.group, halos)

  // --- Josh, Winnie and the ball ---------------------------------------------
  const josh: Walker = { x: START.x, y: landAt(START.x, START.z), z: START.z, heading: START.heading, speed: 0, fall: 0, isGrounded: true }
  const companion = new Companion({ x: START.x + 1.2, z: START.z - 0.6 })
  let winnieY = landAt(companion.body.x, companion.body.z)
  const ball = createBall()
  const ballMesh = new Mesh(new SphereGeometry(BALL_RADIUS, 18, 14), new MeshStandardMaterial({ map: createTennisBallTexture(), roughness: 0.9 }))
  ballMesh.castShadow = true
  const target = new Mesh(new RingGeometry(0.22, 0.3, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#fff3b8', transparent: true, depthWrite: false }))
  target.visible = false
  scene.add(joshView.object, winnieView.object, ballMesh, target)
  firefly.snap(josh)

  // --- Progress and interface --------------------------------------------------
  const quest = new Quest({ read, write })
  const tunes = new TuneListener()
  const sounds = new Sounds()
  const view = new FollowCamera()
  let mode: 'title' | 'play' = 'title'
  let gesture: Gesture = 'none'
  let gestureTime = 0
  let raised: { index: number; place: Vector3 } | null = null
  let isFluting = false
  let destination: { x: number; z: number; sign: Sign | null; stuckFor: number; /** Places to pass on the way. */ way: { x: number; z: number }[] } | null = null
  let nearby: { kind: 'sign'; sign: Sign } | { kind: 'winnie' } | null = null
  let jumpQueued = 0
  let currentPlace = ''

  const signCount = create('dd')
  const skillCount = create('dd')
  const scoreboard = create('dl', { class: 'surface scoreboard' }, create('dt', {}, 'Signs'), signCount, create('dt', {}, 'Skills'), skillCount)
  const banner = create('div', { class: 'village-banner', role: 'status' })
  const promptKey = create('kbd', {}, 'E')
  const promptText = create('span')
  const prompt = create('button', { class: 'village-prompt', type: 'button', hidden: true, onclick: () => { act(); prompt.blur() } }, promptKey, promptText)
  const showScore = () => {
    signCount.textContent = `${quest.read.size} / ${SIGNS.length}`
    skillCount.textContent = `${quest.found.size} / ${SKILLS.length}`
  }
  showScore()
  let bannerTimer = 0
  const announce = (heading: string, detail: string, seconds = 3.2) => {
    banner.replaceChildren(create('strong', {}, heading), create('span', {}, detail))
    banner.classList.add('is-visible')
    clearTimeout(bannerTimer)
    bannerTimer = window.setTimeout(() => banner.classList.remove('is-visible'), seconds * 1000)
  }
  const perform = (next: Gesture, seconds: number) => { gesture = next; gestureTime = seconds }

  const dialogue = createDialogue(() => sounds.next(), () => { sounds.close(); gesture = 'none' })
  const openSign = (sign: Sign) => {
    destination = null
    josh.speed = 0
    if (isFluting) toggleFlute()
    perform('read', Infinity)
    dialogue.open(sign)
    sounds.open()
    if (quest.mark('read', sign.id)) {
      showScore()
      if (quest.read.size === SIGNS.length) announce('Every sign read', 'You know Josh about as well as Winnie does.', 5)
    }
  }
  let petView: { x: number; z: number; facing: number } | null = null
  const pet = () => {
    josh.heading = Math.atan2(companion.body.x - josh.x, companion.body.z - josh.z)
    josh.speed = 0
    perform('pet', 2.4)
    // Watch from the side, whichever is nearer to where the camera already is.
    const side = Math.sin(view.yaw - josh.heading) >= 0 ? 1 : -1
    petView = { x: josh.x + Math.sin(josh.heading) * PET_DISTANCE, z: josh.z + Math.cos(josh.heading) * PET_DISTANCE, facing: josh.heading + (side * Math.PI) / 2 - Math.PI - 0.5 }
    sounds.happy()
  }
  const act = () => {
    if (mode === 'title') return
    if (dialogue.sign) dialogue.next()
    else if (nearby?.kind === 'sign') openSign(nearby.sign)
    else if (nearby?.kind === 'winnie') pet()
  }

  const zoomies = () => {
    companion.startZoomies(7)
    sounds.bark()
    announce('Zoomies!', 'There is no stopping her now.')
  }
  const fluteBar = create('div', { class: 'surface village-flute', role: 'group', 'aria-label': 'Flute', hidden: true },
    ...[1, 2, 3, 4, 5].map((note) => create('button', { class: 'button', type: 'button', onclick: () => playNote(note) }, String(note))),
    create('button', { class: 'button', type: 'button', onclick: () => toggleFlute() }, 'Put away'))
  const toggleFlute = () => {
    isFluting = !isFluting
    fluteBar.hidden = !isFluting
    gesture = isFluting ? 'flute' : 'none'
    gestureTime = Infinity
    destination = null
  }
  const playNote = (note: number) => {
    if (!isFluting) toggleFlute()
    sounds.flute(note)
    const tune = tunes.play(note)
    if (tune === 'zoomies') zoomies()
    if (tune === 'dusk') {
      const isDay = preferences.colorMode === 'light'
      preferences.setColorMode(isDay ? 'dark' : 'light')
      announce(isDay ? 'Dusk falls' : 'Dawn breaks', isDay ? 'The lanterns light themselves.' : 'Good morning, Winnie.')
    }
  }
  /** Seconds until the ball leaves the hand, while the arm winds up. */
  let windUp = 0
  const throwBall = () => {
    if (ball.state !== 'held' || windUp > 0 || dialogue.sign || raised) return
    josh.heading = Math.abs(josh.speed) > 0.5 ? josh.heading : view.yaw
    windUp = WIND_UP
    perform('throw', WIND_UP + 0.42)
  }
  const releaseBall = () => {
    const { heading } = josh
    const reach = 9.5 + josh.speed * 0.6
    Object.assign(ball, { x: joshView.grip.x, y: josh.y + 1.55, z: joshView.grip.z, velocityX: Math.sin(heading) * reach, velocityY: 5.2, velocityZ: Math.cos(heading) * reach, state: 'loose', looseTime: 0 })
    sounds.throwBall()
    if (Math.random() < 0.5) sounds.bark()
  }

  /** Puts everyone in front of a sign or a place, ready to look at it. */
  const warp = (x: number, z: number, heading: number) => {
    Object.assign(josh, { x, z, y: floorAt(x, 50, z, landAt, solids), heading, speed: 0, fall: 0, isGrounded: true })
    companion.warp({ x: x + Math.cos(heading) * 1.1, z: z - Math.sin(heading) * 1.1 })
    ball.state = 'held'
    windUp = 0
    destination = null
    view.snap(heading)
    firefly.snap(josh)
  }
  const visitSign = (signId: string) => {
    const sign = SIGNS.find((candidate) => candidate.id === signId)
    if (!sign) return
    begin()
    warp(sign.x + Math.sin(sign.facing) * 1.7, sign.z + Math.cos(sign.facing) * 1.7, wrapAngle(sign.facing + Math.PI))
  }

  const journal = createJournal({ visit: visitSign, onClose: () => sounds.close() })
  const openJournal = () => {
    input.rest()
    sounds.open()
    journal.open(quest.read.size, SKILLS.filter((skill) => quest.found.has(skill.id)).map((skill) => skill.name))
  }
  const journalButton = create('button', { class: 'surface square village-journal-button', type: 'button', 'aria-label': 'Journal: read everything as text', onclick: openJournal })
  journalButton.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-2-1.6-5-2-9-2v14c4 0 7 .4 9 2 2-1.6 5-2 9-2V4c-4 0-7 .4-9 2zm0 0v14"/></svg>'

  const begin = () => {
    if (mode === 'play') return
    mode = 'play'
    title.remove()
    hud.hidden = false
    ;(document.activeElement as HTMLElement | null)?.blur()
    view.snap(josh.heading)
  }
  const title = create('section', { class: 'village-title' },
    create('h1', {}, 'Winnie’s Woods'),
    create('p', {}, 'A small forest village about the life and work of Josh Lavallee. Wander about, read the signs, and throw the ball for Winnie.'),
    create('div', { class: 'village-actions' },
      create('button', { class: 'button village-start', type: 'button', onclick: begin }, 'Step inside'),
      create('button', { class: 'button surface', type: 'button', onclick: () => openJournal() }, 'Read it as text')),
    create('dl', { class: 'village-keys' }, ...[['WASD', 'Move'], ['Drag', 'Look'], ['E', 'Read or pet'], ['F', 'Throw ball'], ['Space', 'Jump'], ['Q', 'Flute'], ['J', 'Journal']].map(([key, meaning]) => create('div', {}, create('dt', {}, create('kbd', {}, key)), create('dd', {}, meaning)))),
    create('p', { class: 'village-touch-help' }, 'Drag on the left to walk and on the right to look around, or tap where you want to go.'))

  const minimap = createMinimap(paint)
  const events = new AbortController()
  const { signal } = events
  const command = (name: Command) => {
    if (journal.isOpen) return
    if (mode === 'title') {
      if (name === 'act' || name === 'jump') begin()
      if (name === 'journal') openJournal()
      return
    }
    if (name === 'act') act()
    else if (name === 'close') { if (dialogue.sign) dialogue.close(); else if (isFluting) toggleFlute(); else destination = null }
    else if (name === 'jump') { if (dialogue.sign) dialogue.next(); else jumpQueued = 0.12 }
    else if (dialogue.sign) return
    else if (name === 'throw') throwBall()
    else if (name === 'flute') toggleFlute()
    else if (name === 'journal') openJournal()
    else playNote(Number(name.slice(5)))
  }

  const raycaster = new Raycaster()
  const pointer = new Vector2()
  const center = new Vector3()
  const tap = (clientX: number, clientY: number) => {
    if (mode === 'title') return
    if (dialogue.sign) { dialogue.next(); return }
    pointer.set((clientX / window.innerWidth) * 2 - 1, 1 - (clientY / window.innerHeight) * 2)
    raycaster.setFromCamera(pointer, view.camera)
    center.set(companion.body.x, winnieY + 0.5, companion.body.z)
    if (raycaster.ray.distanceToPoint(center) < 0.5 && Math.hypot(companion.body.x - josh.x, companion.body.z - josh.z) < 2) { pet(); return }
    const [ground] = raycaster.intersectObject(terrain.mesh)
    const groundDistance = ground ? ground.distance + 1.5 : 60
    let sign: Sign | null = null
    let closest = 1
    for (const candidate of SIGNS) {
      center.set(candidate.x, landAt(candidate.x, candidate.z) + signMiddle(candidate.id), candidate.z)
      const distance = raycaster.ray.origin.distanceTo(center)
      // Far signs are small on screen, so they forgive a wider miss.
      const miss = raycaster.ray.distanceToPoint(center) / (0.8 + distance * 0.018)
      if (distance < groundDistance && miss < closest) { closest = miss; sign = candidate }
    }
    if (isFluting) toggleFlute()
    let goal = sign ? { x: sign.x + Math.sin(sign.facing) * 1.5, z: sign.z + Math.cos(sign.facing) * 1.5 } : ground ? { x: ground.point.x, z: ground.point.z } : null
    if (!sign) for (const bridge of BRIDGES) for (let along = 0.02; along < 1; along += 0.05) {
      center.set(bridge.from[0] + (bridge.to[0] - bridge.from[0]) * along, deckHeight(bridge, along), bridge.from[1] + (bridge.to[1] - bridge.from[1]) * along)
      if (raycaster.ray.distanceToPoint(center) < 0.7 && raycaster.ray.origin.distanceTo(center) < groundDistance) goal = { x: center.x, z: center.z }
    }
    const way = goal && routes.find(josh, goal)
    destination = goal && way ? { ...goal, sign, stuckFor: 0, way } : null
  }
  const input = new VillageInput(canvas, signal, command, tap)
  const touchButton = (label: string, name: Command) => create('button', { class: 'surface', type: 'button', onclick: (event) => { command(name); (event.currentTarget as HTMLElement).blur() } }, label)
  const hud = create('div', { hidden: true }, scoreboard, minimap.canvas, prompt, create('div', { class: 'village-touch' }, touchButton('Throw', 'throw'), touchButton('Jump', 'jump')), fluteBar)
  overlay.append(input.touchStick, hud, journalButton, banner, dialogue.box, title, journal.dialog)

  // --- Simulation --------------------------------------------------------------
  const clock = new FixedStep(1 / 60)
  let stepDistance = 0
  const steering = { x: 0, z: 0, isRunning: true, jump: false }

  const readSteering = (step: number) => {
    steering.x = steering.z = 0
    steering.isRunning = input.isRunning
    if (mode === 'title' || dialogue.sign || journal.isOpen || raised || (gesture === 'pet' && gestureTime > 0.5)) return
    const { x, y } = input.stick
    if (Math.hypot(x, y) > 0.05) {
      if (isFluting) toggleFlute()
      destination = null
      steering.x = Math.sin(view.yaw) * y - Math.cos(view.yaw) * x
      steering.z = Math.cos(view.yaw) * y + Math.sin(view.yaw) * x
      return
    }
    if (!destination) return
    const { way } = destination
    while (way.length > 1 && Math.hypot(way[0].x - josh.x, way[0].z - josh.z) < 0.9) way.shift()
    const awayX = way[0].x - josh.x
    const awayZ = way[0].z - josh.z
    const next = Math.hypot(awayX, awayZ)
    const distance = way.length > 1 ? next + 2 : next
    destination.stuckFor = josh.speed < 0.5 ? destination.stuckFor + step : 0
    const { sign } = destination
    if (distance < 0.3 || destination.stuckFor > 0.9) {
      destination = null
      if (sign && Math.hypot(sign.x - josh.x, sign.z - josh.z) < READ_DISTANCE + 0.4) openSign(sign)
      return
    }
    const around = steerAround(josh, { x: awayX / next, z: awayZ / next }, next, solids.filter((solid) => solid.top === undefined || josh.y < solid.top - 0.15))
    const pace = clamp(distance / 1.6, 0.45, 1) / Math.max(1, Math.hypot(around.x, around.z))
    steering.x = around.x * pace
    steering.z = around.z * pace
    steering.isRunning = distance > 3
  }

  const isOnBridge = () => { const deck = bridgeAt(josh.x, josh.z); return deck !== null && josh.y > deck.height - 0.4 }

  const simulate = (step: number) => {
    readSteering(step)
    jumpQueued = Math.max(0, jumpQueued - step)
    steering.jump = jumpQueued > 0
    const wasGrounded = josh.isGrounded
    const isWading = josh.y < WATER_LEVEL - 0.12 && isOverPond(josh.x, josh.z)
    if (isWading) { steering.x *= 0.55; steering.z *= 0.55 }
    walk(josh, steering, landAt, solids, step)
    if (steering.jump && wasGrounded && !josh.isGrounded) { jumpQueued = 0; sounds.jump() }

    stepDistance += josh.isGrounded ? josh.speed * step : 0
    if (stepDistance > (josh.speed > 4 ? 1.38 : 0.86)) { stepDistance = 0; sounds.step(josh.speed > 4, isWading) }

    if (windUp > 0) {
      windUp -= step
      if (windUp <= 0) releaseBall()
    }
    rollBall(ball, (x, z) => floorAt(x, ball.y, z, landAt, solids), solids.filter((solid) => solid.top === undefined || ball.y < solid.top), step)
    if (ball.state === 'loose') {
      if (ball.y < WATER_LEVEL && isOverPond(ball.x, ball.z)) { ball.y = WATER_LEVEL; ball.velocityY = 0 } // floats
      if (ball.looseTime > 14 || Math.hypot(ball.x, ball.z) > 66) ball.state = 'held'
    }
    const { body } = companion
    const event = companion.update({ ...josh, isOnBridge: isOnBridge() }, ball, Math.max(0, ball.y - winnieY), solids, step)
    if (gesture === 'pet' && petView) {
      // Winnie shuffles in until her head is under the hand.
      body.x = damp(body.x, petView.x, 9, step)
      body.z = damp(body.z, petView.z, 9, step)
      body.heading += wrapAngle(josh.heading + Math.PI - body.heading) * (1 - Math.exp(-9 * step))
    }
    if (event === 'returned') { sounds.happy(); announce('Good girl!', 'Winnie dropped the ball at your feet.', 2) }
    if (Math.hypot(body.x - josh.x, body.z - josh.z) > 24 && ball.state === 'held') companion.warp({ x: josh.x - Math.sin(josh.heading) * 3, z: josh.z - Math.cos(josh.heading) * 3 })
    const footing = floorAt(body.x, winnieY + 0.12, body.z, landAt, solids)
    const floor = isOverPond(body.x, body.z) ? Math.max(footing, WATER_LEVEL - 0.42) : footing
    winnieY = damp(winnieY, floor, 16, step)

    // Skills are picked up by touch.
    if (mode === 'play' && !raised) {
      const index = acorns.places.findIndex((place, candidate) => !quest.found.has(SKILLS[candidate].id) && Math.hypot(place.x - josh.x, place.z - josh.z) < 0.85 && Math.abs(place.y - josh.y - 0.7) < 1.1)
      if (index >= 0) {
        quest.mark('found', SKILLS[index].id)
        showScore()
        raised = { index, place: new Vector3() }
        if (!destination?.sign) destination = null // still on the way to a sign
        josh.speed = 0
        if (isFluting) toggleFlute()
        perform('cheer', 1.7)
        if (quest.hasEverySkill) {
          sounds.finale()
          announce(`${SKILLS[index].name}! That’s every skill`, 'Winnie is beside herself.', 6)
          companion.startZoomies(9)
        } else {
          sounds.found()
          announce(`You found ${SKILLS[index].name}!`, SKILLS[index].note)
        }
      }
    }
  }

  const findNearby = () => {
    nearby = null
    if (mode === 'title' || dialogue.sign || raised) return
    let closest = READ_DISTANCE
    for (const sign of SIGNS) {
      const awayX = josh.x - sign.x
      const awayZ = josh.z - sign.z
      const distance = Math.hypot(awayX, awayZ)
      const isInFront = awayX * Math.sin(sign.facing) + awayZ * Math.cos(sign.facing) > -0.1
      if (distance < closest && isInFront) { closest = distance; nearby = { kind: 'sign', sign } }
    }
    if (!nearby && ball.state === 'held' && gesture !== 'pet' && josh.speed < 0.6 && companion.stillFor > 0.4 && Math.hypot(companion.body.x - josh.x, companion.body.z - josh.z) < 1.9) nearby = { kind: 'winnie' }
  }

  // --- Look ----------------------------------------------------------------------
  let night = preferences.colorMode === 'dark' ? 1 : 0
  const lightDirection = new Vector3()
  const updateLook = (delta: number, elapsed: number) => {
    night = damp(night, preferences.colorMode === 'dark' ? 1 : 0, 2.2, delta)
    fog.color.lerpColors(LOOKS.day.haze, LOOKS.night.haze, night)
    ambient.color.lerpColors(LOOKS.day.sky, LOOKS.night.sky, night)
    ambient.groundColor.lerpColors(LOOKS.day.bounce, LOOKS.night.bounce, night)
    ambient.intensity = 2.5 - night * 1.05
    light.color.lerpColors(LOOKS.day.light, LOOKS.night.light, night)
    light.intensity = 0.1 + Math.abs(night - 0.5) * 2 * (night > 0.5 ? 1.35 : 2.7)
    lightDirection.copy(night > 0.5 ? MOON : SUN)
    sky.uniforms.uNight.value = night
    stars.points.visible = night > 0.5
    halos.material.uniforms.uStrength.value = night
    halos.material.uniforms.uTime.value = elapsed
    halos.material.uniforms.uSize.value = canvas.height
    halos.visible = night > 0.02
    terrain.mesh.material.emissiveIntensity = night * 1.5
    grass.uniforms.uLightStrength.value = night * 1.7
    grass.uniforms.uGlow.value = night * 0.35
    signs.faces.material.emissiveIntensity = 0.08 + night * 0.34
    pond.uniforms.uNight.value = night
    pond.uniforms.uSky.value.copy(fog.color)
    pond.uniforms.uSun.value.copy(lightDirection)
    const pace = preferences.reducedMotion ? 0.25 : 1
    grass.uniforms.uWind.value = 0.75 * pace
    scenery.update(elapsed, night, pace, canvas.height, fog.color, mode === 'title' && view.camera.aspect > 0.9 ? 1 : 0)
    lantern.intensity = mode === 'title' ? 0 : night * 7
    grass.uniforms.uTime.value = pond.uniforms.uTime.value = stars.uniforms.uTime.value = motes.material.uniforms.uTime.value = elapsed
  }

  const pointOfInterest = new Vector3()
  const findInterest = () => {
    if (dialogue.sign) return pointOfInterest.set(dialogue.sign.x, landAt(dialogue.sign.x, dialogue.sign.z) + signTop(dialogue.sign.id) + 0.15, dialogue.sign.z)
    let closest = 7
    let found = false
    for (const sign of SIGNS) {
      const distance = Math.hypot(sign.x - josh.x, sign.z - josh.z)
      if (distance >= closest || quest.read.has(sign.id)) continue
      closest = distance
      found = true
      pointOfInterest.set(sign.x, landAt(sign.x, sign.z) + signTop(sign.id) + 0.15, sign.z)
    }
    return found ? pointOfInterest : null
  }
  const lookTowards = (from: { x: number; z: number; heading: number }, x: number, z: number, limit: number) => {
    const angle = wrapAngle(Math.atan2(x - from.x, z - from.z) - from.heading)
    return Math.abs(angle) > limit * 1.6 ? 0 : clamp(angle, -limit, limit)
  }
  let mapTimer = 0
  updateLook(10, 0)
  view.drift(0, preferences.reducedMotion)

  return {
    scene, camera: view.camera,
    controls: {
      title: 'Village controls',
      items: [
        { kind: 'choice', label: 'Sound effects', value: sounds.isOn ? 'on' : 'off', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }], onChange: (value) => sounds.setOn(value === 'on') },
        { kind: 'choice', label: 'Time of day', value: preferences.colorMode, options: [{ value: 'light', label: 'Day' }, { value: 'dark', label: 'Night' }], onChange: (value) => preferences.setColorMode(value === 'dark' ? 'dark' : 'light') },
        { kind: 'action', label: 'Play the flute', onPress: () => { begin(); if (!dialogue.sign && !isFluting) toggleFlute() } },
        { kind: 'action', label: 'Back to the gate', onPress: () => { begin(); dialogue.close(); warp(START.x, START.z, START.heading) } },
        { kind: 'action', label: 'Start over', onPress: () => { quest.reset(); showScore(); begin(); dialogue.close(); warp(START.x, START.z, START.heading) } },
      ],
    },
    addressChanged(search) {
      const wanted = search.get('at')
      const place = PLACES.find((candidate) => candidate.id === wanted)
      const house = HOUSES.find((candidate) => candidate.place === wanted)
      if (SIGNS.some((sign) => sign.id === wanted)) visitSign(wanted!)
      else if (house) { begin(); warp(house.x + Math.sin(house.facing) * 6.5, house.z + Math.cos(house.facing) * 6.5, wrapAngle(house.facing + Math.PI)) }
      else if (place) { begin(); warp(place.x, place.z + (place.id === 'tree' ? 6.6 : 0), place.id === 'lookout' ? -0.6 : Math.PI) }
    },
    update({ delta, elapsed }) {
      input.update(delta)
      clock.advance(delta, simulate)
      gestureTime -= delta
      if (gestureTime <= 0 && gesture !== 'none') { gesture = 'none'; raised = null }
      dialogue.update(delta)
      const { body } = companion

      if (dialogue.sign) {
        const goal = Math.atan2(dialogue.sign.x - josh.x, dialogue.sign.z - josh.z)
        josh.heading = wrapAngle(josh.heading + wrapAngle(goal - josh.heading) * (1 - Math.exp(-9 * delta)))
      }
      joshView.object.position.set(josh.x, josh.y, josh.z)
      joshView.object.rotation.y = josh.heading
      const interest = findInterest()
      joshView.update(delta, { speed: josh.speed, isAirborne: !josh.isGrounded && josh.fall !== 0, gesture, elapsed, look: interest ? lookTowards(josh, interest.x, interest.z, 1) : lookTowards(josh, body.x, body.z, 0.7) })
      raised?.place.set(josh.x, josh.y + 1.95, josh.z)

      winnieView.object.position.set(body.x, winnieY + body.lift, body.z)
      winnieView.object.rotation.y = body.heading
      const winnieGesture: Gesture = ball.state === 'carried' ? 'read' : gesture === 'pet' ? 'pet' : companion.stillFor > 1.6 ? 'sit' : 'none'
      winnieView.update(delta, { speed: body.speed, isAirborne: body.lift > 0.02, gesture: winnieGesture, elapsed, look: ball.state === 'loose' ? lookTowards(body, ball.x, ball.z, 1) : lookTowards(body, josh.x, josh.z, 0.9) })

      ballMesh.visible = ball.state !== 'held' || (gesture === 'throw' && gestureTime > 0.36)
      if (ball.state === 'carried') ballMesh.position.copy(winnieView.grip)
      else if (ball.state === 'loose') {
        ballMesh.position.set(ball.x, ball.y, ball.z)
        ballMesh.rotation.x += Math.hypot(ball.velocityX, ball.velocityZ) * delta * 4
      }

      findNearby()
      const isPrompting = nearby !== null
      if (prompt.hidden === isPrompting) prompt.hidden = !isPrompting
      if (nearby) {
        const label = nearby.kind === 'sign' ? `Read “${nearby.sign.title}”` : 'Pet Winnie'
        if (promptText.textContent !== label) promptText.textContent = label
      }
      if (mode === 'play' && !dialogue.sign && !raised) {
        const place = PLACES.find((candidate) => Math.hypot(candidate.x - josh.x, candidate.z - josh.z) < candidate.reach)
        if (place && place.id !== currentPlace) announce(place.name, place.caption)
        if (place) currentPlace = place.id
      }

      const turn = input.takeTurn()
      if (mode === 'title') view.drift(elapsed, preferences.reducedMotion)
      else view.update(josh, dialogue.sign ?? (gesture === 'pet' ? petView : null), turn, input.sinceTurn, landAt, solids, delta)
      const { position } = view.camera

      updateLook(delta, elapsed)
      firefly.update(delta, elapsed, josh, interest, night)
      acorns.update(elapsed, quest.found, raised)
      signs.update(elapsed, quest.read)
      butterflies.update(delta, elapsed, joshView.object.position, josh.speed)
      target.visible = destination !== null
      if (destination) {
        target.position.set(destination.x, walkable(destination.x, destination.z) + 0.06, destination.z)
        target.scale.setScalar(1 + Math.sin(elapsed * 6) * 0.12)
      }

      const focusX = mode === 'title' ? -19 : josh.x
      const focusZ = mode === 'title' ? 9 : josh.z
      grass.uniforms.uCenter.value.set(mode === 'title' ? -22 : position.x + Math.sin(view.yaw) * 17, mode === 'title' ? 10 : position.z + Math.cos(view.yaw) * 17)
      grass.uniforms.uPushers.value[0].set(josh.x, josh.y, josh.z, 0.55)
      grass.uniforms.uPushers.value[1].set(body.x, winnieY + body.lift, body.z, 0.6)
      grass.uniforms.uPushers.value[2].set(ballMesh.position.x, ballMesh.position.y, ballMesh.position.z, ball.state === 'loose' ? 0.3 : 0.01)
      pond.uniforms.uWaders.value[0].set(josh.x, josh.z, josh.y < WATER_LEVEL && isOverPond(josh.x, josh.z) ? 0.12 + clamp(josh.speed / 4, 0, 0.5) : 0, 0)
      pond.uniforms.uWaders.value[1].set(body.x, body.z, winnieY < WATER_LEVEL && isOverPond(body.x, body.z) ? 0.1 + clamp(body.speed / 5, 0, 0.5) : 0, 0)
      motes.position.set(focusX, landAt(focusX, focusZ), focusZ)
      motes.material.uniforms.uNight.value = night
      motes.material.uniforms.uColor.value.set('#fff2b0').lerp(LOOKS.day.haze, night * 0.6)
      motes.material.uniforms.uSize.value = canvas.height * 1.4
      stars.uniforms.uPixelRatio.value = canvas.height / Math.max(1, window.innerHeight)
      sky.mesh.position.copy(position)
      stars.points.position.copy(position)
      // Moving in whole steps keeps shadow edges from crawling as Josh walks.
      const ahead = mode === 'title' ? 0 : 6
      light.target.position.set(Math.round(focusX + Math.sin(view.yaw) * ahead), landAt(focusX, focusZ), Math.round(focusZ + Math.cos(view.yaw) * ahead))
      light.position.copy(light.target.position).addScaledVector(lightDirection, 42)
      lantern.position.set(josh.x + (position.x - josh.x) * 0.4, josh.y + 2.3, josh.z + (position.z - josh.z) * 0.4)

      mapTimer -= delta
      if (mapTimer <= 0 && mode === 'play') {
        mapTimer = 0.08
        minimap.draw(josh, body, quest.read)
      }
    },
    resize(width, height) { view.resize(width, height) },
    dispose() {
      events.abort()
      clearTimeout(bannerTimer)
      sounds.dispose()
      if (journal.isOpen) journal.dialog.close()
      for (const texture of [terrain.heightTexture, paint, lamplight]) texture.dispose()
      light.dispose()
      scenery.dispose()
      acorns.dispose()
      firefly.dispose()
      disposeTree(scene)
    },
  }
}
