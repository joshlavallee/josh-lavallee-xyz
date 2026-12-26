import {
  Color, DataTexture, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, RedFormat,
  Scene, ShaderMaterial, UnsignedByteType,
} from 'three'
import { disposeTree } from '../../core/dispose'
import type { ExperienceFactory } from '../../core/experience'
import { clamp, createRandom, damp } from '../../core/math'
import noise from '../../core/noise3d.glsl?raw'
import { preferences, read, write, type ColorMode } from '../../core/preferences'
import { create } from '../../ui/dom'
import './particlepeg.css'
import { PHOTOS, photoIndex } from './photos'
import { blurImage, contentBounds, inkWash, loadGreyImage, removeCornerMark, sampleGrid, type Bounds, type GreyImage } from './sampling'
import { strokeForce, strokeSteps, strokeWeight, Trail } from './trail'
import { ARRIVE_SECONDS, arriving, LEAVE_SECONDS, leaving, REST, type DotMotion } from './transition'

/** The picture is always this tall in the scene, so distances below read as shares of a 180-row picture. */
const PICTURE_HEIGHT = 180
const FIELD_OF_VIEW = 50
const VIEW_SLOPE = Math.tan((FIELD_OF_VIEW * Math.PI) / 360)
/** Depth counts for this much of a sideways distance, which keeps the pull towards the viewer gentle. */
const DEPTH_SCALE = 1 / (2 * VIEW_SLOPE * (300 / 180))
const TRAIL_ROWS = 108

const vertexShader = /* glsl */ `
attribute vec3 aDot;
attribute vec4 aRandom;
uniform sampler2D uTrail;
uniform vec2 uPicture;
uniform float uPitch;
uniform float uUnit;
uniform float uTime;
uniform float uSize;
uniform float uScatter;
uniform float uDepth;
uniform float uForce;
uniform float uPixelsPerUnit;
uniform float uDistance;
uniform float uLift;
uniform vec3 uLow;
uniform vec3 uMiddle;
uniform vec3 uHigh;
varying vec2 vUv;
varying vec3 vColor;
varying float vPixels;
${noise}
void main() {
  vec2 home = aDot.xy;
  float tone = aDot.z;
  // Every dot sits a little off its place on the grid, and at its own slowly drifting depth.
  vec3 displaced = vec3(home + (aRandom.xy - 0.5) * uScatter * uPitch, 0.0);
  float drift = aRandom.z + snoise(vec3(home * 0.1 / uPitch, uTime * 0.1));
  displaced.z += drift * aRandom.z * 2.0 * uDepth * uUnit * ${DEPTH_SCALE.toFixed(4)};

  // Where the pointer has been, dots fly out in their own direction and towards the viewer.
  float trail = texture2D(uTrail, home / uPicture + 0.5).r;
  float push = trail * uForce * drift * uUnit;
  float angle = aRandom.w * 6.2831853;
  displaced.xy += vec2(cos(angle), sin(angle)) * push;
  displaced.z += push * ${DEPTH_SCALE.toFixed(4)};

  // Brightness is size, and each dot breathes at its own pace.
  float breath = snoise(vec3(aRandom.xy * 37.0, uTime * 0.5)) + 2.0;
  float size = breath * max(tone, 0.2) * uSize * uPitch * 0.56;
  vec4 viewPosition = modelViewMatrix * vec4(displaced, 1.0);
  viewPosition.xy += position.xy * size;
  gl_Position = projectionMatrix * viewPosition;

  float shade = clamp(mix(tone, 0.5 + home.y / uPicture.y, uLift), 0.0, 1.0);
  vColor = shade < 0.5 ? mix(uLow, uMiddle, shade * 2.0) : mix(uMiddle, uHigh, shade * 2.0 - 1.0);
  vUv = uv;
  vPixels = size * uPixelsPerUnit * uDistance / max(-viewPosition.z, 1.0);
}`

const fragmentShader = /* glsl */ `
uniform float uOpacity;
uniform float uSoftness;
varying vec2 vUv;
varying vec3 vColor;
varying float vPixels;
void main() {
  float inside = 0.5 - length(vUv - 0.5);
  // The edge is never thinner than a screen pixel, so dots stay round and clean at any resolution.
  float feather = clamp(max(uSoftness, 1.4 / max(vPixels, 1.0)), 0.02, 0.5);
  float alpha = smoothstep(0.0, feather, inside);
  // A dot smaller than a pixel fades instead of flickering.
  alpha *= min(vPixels * 0.7, 1.0);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(vColor, alpha * uOpacity);
}`

/** How the three interface styles draw a dot: how soft its edge is and how much of its cell it fills. */
const LOOKS = {
  glass: { softness: 0.3, size: 1 },
  paper: { softness: 0.16, size: 0.9 },
  flat: { softness: 0.04, size: 0.78 },
}

interface Palette { low: string; middle: string; high: string }
/** Colours from the faintest dot to the strongest, on black and on white. `lift` lets the colours also run up the picture. */
const TINTS: Record<string, { label: string; lift: number; dark: Palette; light: Palette }> = {
  grey: {
    label: 'Grey', lift: 0,
    dark: { low: '#000000', middle: '#808080', high: '#ffffff' },
    light: { low: '#a4a6b2', middle: '#555764', high: '#0b0b12' },
  },
  dusk: {
    label: 'Dusk', lift: 0.7,
    dark: { low: '#7468ff', middle: '#ff7a5c', high: '#ffdf9a' },
    light: { low: '#b5502a', middle: '#7b1f4d', high: '#1b1740' },
  },
  aurora: {
    label: 'Aurora', lift: 0.45,
    dark: { low: '#a06bff', middle: '#2cf5b4', high: '#b8ffd9' },
    light: { low: '#0e8a69', middle: '#0b5c7c', high: '#2a1466' },
  },
}
const TINT_KEY = 'peg-dot-tint'

interface Prepared { image: GreyImage; bounds: Bounds; ink: GreyImage | null }
interface Framing { x: number; y: number; halfHeight: number }
type Phase = 'resting' | 'leaving' | 'arriving'

export const createParticlePeg: ExperienceFactory = async ({ renderer, canvas, tier, overlay, navigate }) => {
  const scene = new Scene()
  const background = new Color()
  scene.background = background
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 6000)
  const mostColumns = tier === 'high' ? 640 : 448

  const promises = new Map<number, Promise<Prepared>>()
  const ready = new Map<number, Prepared>()
  /** What the address and the caption say. */
  let index = photoIndex(new URLSearchParams(location.search).get('photo'))
  /** What the dots should show: the same, unless that photo could not be loaded. */
  let target = index
  const shown = { index: -1, mode: preferences.colorMode as ColorMode, columns: 0, count: 0 }
  let isDisposed = false
  let tint = TINTS[read(TINT_KEY) ?? ''] ? read(TINT_KEY)! : 'grey'
  const settings = { size: REST.size, scatter: REST.scatter, depth: REST.depth, trailSize: 0.15, trailForce: 20 }

  const load = (position: number) => {
    const cached = promises.get(position)
    if (cached) return cached
    const loading = loadGreyImage(`/photos/${PHOTOS[position].file}.webp`).then((loaded): Prepared => {
      const image = removeCornerMark(loaded)
      const prepared = { image, bounds: contentBounds(image), ink: null }
      ready.set(position, prepared)
      return prepared
    })
    promises.set(position, loading)
    loading.catch(() => promises.delete(position))
    return loading
  }
  const first = await load(index)
  const pictureWidth = (PICTURE_HEIGHT * first.image.width) / first.image.height

  const trail = new Trail(Math.round((TRAIL_ROWS * first.image.width) / first.image.height), TRAIL_ROWS)
  const trailTexture = new DataTexture(trail.values, trail.width, trail.height, RedFormat, UnsignedByteType)
  trailTexture.magFilter = trailTexture.minFilter = LinearFilter
  trailTexture.needsUpdate = true

  const quad = new PlaneGeometry(1, 1)
  const createGeometry = (capacity: number) => {
    const geometry = new InstancedBufferGeometry()
    geometry.setIndex(quad.getIndex())
    geometry.setAttribute('position', quad.getAttribute('position'))
    geometry.setAttribute('uv', quad.getAttribute('uv'))
    geometry.setAttribute('aDot', new InstancedBufferAttribute(new Float32Array(capacity * 3), 3))
    geometry.setAttribute('aRandom', new InstancedBufferAttribute(new Float32Array(capacity * 4), 4))
    geometry.instanceCount = 0
    return geometry
  }
  let capacity = 0
  const material = new ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false, depthTest: false,
    uniforms: {
      uTrail: { value: trailTexture }, uPicture: { value: [pictureWidth, PICTURE_HEIGHT] }, uPitch: { value: 1 }, uUnit: { value: 1 }, uTime: { value: 0 },
      uSize: { value: 0 }, uScatter: { value: REST.scatter }, uDepth: { value: REST.depth }, uForce: { value: 0 },
      uPixelsPerUnit: { value: 1 }, uDistance: { value: 1 }, uLift: { value: 0 },
      uLow: { value: new Color() }, uMiddle: { value: new Color() }, uHigh: { value: new Color() },
      uOpacity: { value: 1 }, uSoftness: { value: 0.3 },
    },
  })
  const dotMesh = new Mesh(createGeometry(0), material)
  dotMesh.frustumCulled = false
  scene.add(dotMesh)

  const title = create('h1')
  const counter = create('span')
  const dots = PHOTOS.map((entry, position) => create('button', { type: 'button', 'aria-label': entry.title, onclick: () => go(position) }))
  const photo = create('img', { alt: '' })
  const photoTitle = create('figcaption')
  const viewer = create('dialog', { class: 'photo-view', 'aria-label': 'Photo', onclick: () => viewer.close() },
    create('figure', {}, photo, photoTitle), create('button', { class: 'button', type: 'button' }, 'Close'))
  const caption = create('div', { class: 'caption' },
    create('div', {},
      create('div', { 'aria-live': 'polite' }, title),
      create('div', { class: 'peg-count' }, create('nav', { class: 'peg-dots', 'aria-label': 'Landmarks' }, ...dots), counter)),
    create('div', { class: 'caption-actions' },
      create('button', { class: 'button surface', type: 'button', onclick: () => step(-1) }, 'Previous'),
      create('button', { class: 'button surface', type: 'button', onclick: () => step(1) }, 'Next'),
      create('button', {
        class: 'button surface', type: 'button',
        onclick: () => {
          photo.src = `/photos/${PHOTOS[index].file}-full.webp`
          photo.alt = PHOTOS[index].title
          photoTitle.textContent = PHOTOS[index].title
          viewer.showModal()
        },
      }, 'View photo')))
  overlay.append(caption, viewer)

  const go = (position: number) => {
    if (position !== index) navigate(`/particlepeg?photo=${position}`)
  }
  const step = (amount: number) => go(photoIndex(index + amount))

  /** Updates the caption at once; the dots follow in `update` as soon as the photo is there. */
  const showPhoto = (position: number) => {
    index = target = position
    title.textContent = PHOTOS[position].title
    counter.textContent = `${position + 1} of ${PHOTOS.length}`
    dots.forEach((dot, dotPosition) => dot.setAttribute('aria-current', String(dotPosition === position)))
    if (!preferences.reducedMotion) title.animate([{ opacity: 0, translate: '0 0.4rem' }, { opacity: 1, translate: '0 0' }], { duration: 450, easing: 'ease-out' })
    load(position).then(() => {
      if (isDisposed || index !== position) return
      void load(photoIndex(position + 1)).catch(() => {})
      void load(photoIndex(position - 1)).catch(() => {})
    }, () => {
      if (isDisposed || index !== position) return
      // The dots keep the last picture that did load.
      if (shown.index >= 0) target = shown.index
      counter.textContent = 'This photo could not be loaded. Try the next one.'
    })
  }

  // The camera frames the landmark itself, not the whole photo, in the space the interface leaves free.
  const frame: Framing = { x: 0, y: 0, halfHeight: PICTURE_HEIGHT / 2 }
  const view: Framing = { x: 0, y: 0, halfHeight: 0 }
  let viewWidth = window.innerWidth
  let viewHeight = window.innerHeight
  const framingFor = ({ bounds }: Prepared): Framing => {
    const isNarrow = viewWidth <= 640
    // The landmark stays clear of the header and of the hint, however many lines the hint takes.
    const hintBottom = document.querySelector('.hint')?.getBoundingClientRect().bottom ?? 0
    const topInset = Math.max(hintBottom, isNarrow ? 112 : 58) + 22
    const bottomInset = Math.min(caption.offsetHeight + 28, viewHeight * 0.4)
    const contentWidth = (bounds.right - bounds.left) * pictureWidth
    const contentHeight = (bounds.bottom - bounds.top) * PICTURE_HEIGHT
    // On a phone a wide landmark may run a little past the sides, where there is only spatter.
    const unitsPerPixel = Math.max(contentWidth * (isNarrow ? 1.03 : 1.04) / viewWidth, contentHeight * 1.06 / (viewHeight - topInset - bottomInset), PICTURE_HEIGHT / (viewHeight * 1.6))
    return {
      x: ((bounds.left + bounds.right) / 2 - 0.5) * pictureWidth,
      y: (0.5 - (bounds.top + bounds.bottom) / 2) * PICTURE_HEIGHT - ((bottomInset - topInset) / 2) * unitsPerPixel,
      halfHeight: (unitsPerPixel * viewHeight) / 2,
    }
  }
  /** As many columns as the screen can show as separate dots, and no more than the photo holds. */
  const columnsFor = (framing: Framing) => {
    const pictureWidthOnScreen = (pictureWidth * viewHeight) / (framing.halfHeight * 2)
    // Dots closer together than this many screen pixels stop reading as dots. Phones pack their pixels tighter.
    const finestPitch = viewWidth <= 640 ? 2 : tier === 'high' ? 3.4 : 3
    return clamp(Math.round(pictureWidthOnScreen / finestPitch / 16) * 16, 128, mostColumns)
  }
  /** The part of the view that distances are measured against: its height, or less on an upright phone. */
  const viewSpan = () => Math.min(view.halfHeight * 2, (view.halfHeight * 2 * viewWidth * 9) / (viewHeight * 16))

  /** Puts the dots of one photo on the grid, for the current colour mode and screen. */
  const place = (position: number) => {
    const prepared = ready.get(position)!
    Object.assign(frame, framingFor(prepared))
    const mode = preferences.colorMode
    let source = prepared.image
    if (mode === 'light') {
      // On white the ink goes where the picture is dark: the shadows in the landmark and a wash around it.
      prepared.ink ??= inkWash(prepared.image, blurImage(prepared.image, 5), blurImage(prepared.image, 30))
      source = prepared.ink
    }
    const grid = sampleGrid(source, columnsFor(frame))
    if (grid.count > capacity) {
      capacity = Math.ceil(grid.count * 1.3)
      dotMesh.geometry.dispose()
      dotMesh.geometry = createGeometry(capacity)
    }
    const geometry = dotMesh.geometry as InstancedBufferGeometry
    const dotAttribute = geometry.getAttribute('aDot') as InstancedBufferAttribute
    const randomAttribute = geometry.getAttribute('aRandom') as InstancedBufferAttribute
    const random = createRandom(11)
    for (let dot = 0; dot < grid.count; dot++) {
      dotAttribute.setXYZ(dot,
        ((grid.dots[dot * 3] + 0.5) / grid.columns - 0.5) * pictureWidth,
        (0.5 - (grid.dots[dot * 3 + 1] + 0.5) / grid.rows) * PICTURE_HEIGHT,
        grid.dots[dot * 3 + 2])
      randomAttribute.setXYZW(dot, random(), random(), random(), random())
    }
    dotAttribute.needsUpdate = randomAttribute.needsUpdate = true
    geometry.instanceCount = grid.count
    material.uniforms.uPitch.value = pictureWidth / grid.columns
    Object.assign(shown, { index: position, mode, columns: grid.columns, count: grid.count })
    canvas.dataset.dots = String(grid.count)
    canvas.dataset.columns = String(grid.columns)
  }

  const applyLook = () => {
    const isLight = preferences.colorMode === 'light'
    const look = LOOKS[preferences.surfaceStyle]
    const palette = TINTS[tint][isLight ? 'light' : 'dark']
    const { uniforms } = material
    background.set(isLight ? '#ffffff' : '#000000')
    // The shader writes screen colours as they are, so these stay as written above.
    uniforms.uLow.value.set(palette.low).convertLinearToSRGB()
    uniforms.uMiddle.value.set(palette.middle).convertLinearToSRGB()
    uniforms.uHigh.value.set(palette.high).convertLinearToSRGB()
    uniforms.uLift.value = TINTS[tint].lift
    uniforms.uSoftness.value = look.softness
  }

  const events = new AbortController()
  let pressX = 0
  let pressY = 0
  let pressTime = 0
  let isPressing = false
  /** Where the pointer last was, in the scene. `null` after it left, so coming back does not count as a stroke. */
  let lastTouch: { x: number; y: number; time: number } | null = null
  const sceneX = (clientX: number) => view.x + ((clientX / viewWidth) * 2 - 1) * view.halfHeight * (viewWidth / viewHeight)
  const sceneY = (clientY: number) => view.y + (1 - (clientY / viewHeight) * 2) * view.halfHeight
  const stroke = (event: PointerEvent) => {
    const x = sceneX(event.clientX)
    const y = sceneY(event.clientY)
    const previous = lastTouch
    lastTouch = { x, y, time: event.timeStamp }
    if (!previous || preferences.reducedMotion || view.halfHeight === 0) return
    const span = viewSpan()
    const distance = Math.hypot(x - previous.x, y - previous.y) / span
    const seconds = clamp((event.timeStamp - previous.time) / 1000, 1 / 240, 0.25)
    const force = strokeForce(distance, seconds)
    if (force <= 0) return
    // Points are laid along the whole movement, closer together when the marks they leave are small.
    const spacing = Math.max(settings.trailSize * force * 0.3, 0.004)
    const steps = strokeSteps(distance, spacing)
    const weight = strokeWeight(distance, seconds, spacing, steps)
    const radius = (settings.trailSize * span) / PICTURE_HEIGHT
    for (let stepNumber = 1; stepNumber <= steps; stepNumber++) {
      const along = stepNumber / steps
      trail.add(
        (previous.x + (x - previous.x) * along) / pictureWidth + 0.5,
        (previous.y + (y - previous.y) * along) / PICTURE_HEIGHT + 0.5,
        radius, force, weight)
    }
  }
  canvas.addEventListener('pointermove', stroke, { signal: events.signal })
  canvas.addEventListener('pointerleave', () => { lastTouch = null }, { signal: events.signal })
  canvas.addEventListener('pointerdown', (event) => {
    pressX = event.clientX
    pressY = event.clientY
    pressTime = performance.now()
    isPressing = true
    // A finger starts a new stroke wherever it lands.
    if (event.pointerType !== 'mouse') lastTouch = { x: sceneX(event.clientX), y: sceneY(event.clientY), time: event.timeStamp }
  }, { signal: events.signal })
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') lastTouch = null
    if (!isPressing) return
    isPressing = false
    const movedX = event.clientX - pressX
    const isQuick = performance.now() - pressTime < 350
    if (Math.hypot(movedX, event.clientY - pressY) < 8) step(1)
    // A flick changes the picture; a slower drag is left to stir the dots.
    else if (event.pointerType === 'touch' && isQuick && Math.abs(movedX) > 60 && Math.abs(movedX) > Math.abs(event.clientY - pressY) * 1.5) step(movedX < 0 ? 1 : -1)
  }, { signal: events.signal })
  window.addEventListener('pointercancel', () => { isPressing = false; lastTouch = null }, { signal: events.signal })
  window.addEventListener('keydown', (event) => {
    if (viewer.open || event.metaKey || event.ctrlKey || event.altKey || (event.target as Element).closest?.('button, a, input, [popover]')) return
    if (event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ') step(1)
    else if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(PHOTOS.length - 1)
    else return
    event.preventDefault()
  }, { signal: events.signal })

  applyLook()
  showPhoto(index)
  canvas.style.cursor = 'pointer'

  // The first picture arrives the same way every later one does.
  let phase: Phase = 'leaving'
  let phaseSeconds = LEAVE_SECONDS
  let leftFrom: DotMotion = { ...REST, size: 0 }
  let motion: DotMotion = { ...REST, size: 0 }
  let time = 0
  return {
    scene, camera,
    controls: {
      title: 'Dot controls',
      items: [
        { kind: 'range', label: 'Dot size', min: 0.5, max: 3, step: 0.1, value: settings.size, onChange: (value) => { settings.size = value } },
        { kind: 'range', label: 'Scatter', min: 0, max: 8, step: 0.5, value: settings.scatter, onChange: (value) => { settings.scatter = value } },
        { kind: 'range', label: 'Depth', min: 0, max: 16, step: 1, value: settings.depth, onChange: (value) => { settings.depth = value } },
        { kind: 'range', label: 'Trail size', min: 0.05, max: 0.4, step: 0.01, value: settings.trailSize, onChange: (value) => { settings.trailSize = value } },
        { kind: 'range', label: 'Trail force', min: 0, max: 60, step: 1, value: settings.trailForce, onChange: (value) => { settings.trailForce = value } },
        {
          kind: 'choice', label: 'Tint', value: tint,
          options: Object.entries(TINTS).map(([value, entry]) => ({ value, label: entry.label, swatches: [entry.dark.low === '#000000' ? '#4d4d4d' : entry.dark.low, entry.dark.middle, entry.dark.high] })),
          onChange: (value) => { tint = value; write(TINT_KEY, value); applyLook() },
        },
      ],
    },
    update({ delta }) {
      const isCalm = preferences.reducedMotion
      const mode = preferences.colorMode
      const isReady = ready.has(target)
      const wantsChange = shown.index !== target || shown.mode !== mode
      let hasJumped = false
      if (isCalm) {
        // Visitors who asked for less motion get the new picture at once, without the flight.
        if (wantsChange && isReady) { place(target); hasJumped = true }
        phase = 'resting'
        motion = REST
        trail.clear()
      } else if (phase === 'resting') {
        motion = REST
        if (wantsChange && isReady) {
          phase = 'leaving'
          phaseSeconds = 0
          leftFrom = { ...REST }
        } else if (isReady && shown.columns !== columnsFor(framingFor(ready.get(target)!))) {
          // The window changed size enough for a finer or coarser grid.
          place(target)
        }
      } else if (phase === 'leaving') {
        phaseSeconds += delta
        motion = leaving(leftFrom, phaseSeconds)
        // However many pictures were asked for meanwhile, only the latest is put in place.
        if (phaseSeconds >= LEAVE_SECONDS && isReady) {
          if (wantsChange) { place(target); hasJumped = true }
          phase = 'arriving'
          phaseSeconds = 0
        }
      } else {
        phaseSeconds += delta
        motion = arriving(phaseSeconds)
        if (wantsChange && isReady) {
          phase = 'leaving'
          phaseSeconds = 0
          leftFrom = motion
        } else if (phaseSeconds >= ARRIVE_SECONDS) phase = 'resting'
      }

      // The view moves to a new landmark while its dots are still too small to see, and eases after a resize.
      if (hasJumped || view.halfHeight === 0) Object.assign(view, frame)
      else {
        view.x = damp(view.x, frame.x, 10, delta)
        view.y = damp(view.y, frame.y, 10, delta)
        view.halfHeight = damp(view.halfHeight, frame.halfHeight, 10, delta)
      }
      const distance = view.halfHeight / VIEW_SLOPE
      camera.aspect = viewWidth / viewHeight
      camera.position.set(view.x, view.y, distance)
      camera.updateProjectionMatrix()

      if (!isCalm) time += delta
      if (trail.update(delta)) trailTexture.needsUpdate = true
      const look = LOOKS[preferences.surfaceStyle]
      const { uniforms } = material
      uniforms.uTime.value = isCalm ? 0 : time
      uniforms.uSize.value = (motion.size * settings.size * look.size) / REST.size
      uniforms.uScatter.value = (motion.scatter * settings.scatter) / REST.scatter
      uniforms.uDepth.value = (motion.depth * settings.depth) / REST.depth
      uniforms.uForce.value = isCalm ? 0 : settings.trailForce
      uniforms.uUnit.value = viewSpan() / PICTURE_HEIGHT
      uniforms.uDistance.value = distance
      uniforms.uPixelsPerUnit.value = (viewHeight * renderer.getPixelRatio()) / (view.halfHeight * 2)
    },
    resize(width, height) {
      viewWidth = width
      viewHeight = height
      const prepared = ready.get(shown.index)
      if (prepared) Object.assign(frame, framingFor(prepared))
    },
    preferencesChanged() { applyLook() },
    addressChanged(search) {
      const requested = photoIndex(search.get('photo'))
      if (requested !== index) showPhoto(requested)
    },
    dispose() {
      isDisposed = true
      events.abort()
      canvas.style.cursor = ''
      delete canvas.dataset.dots
      delete canvas.dataset.columns
      trailTexture.dispose()
      quad.dispose()
      disposeTree(scene)
    },
  }
}
