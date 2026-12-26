import {
  BufferAttribute, BufferGeometry, Color, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera,
  RepeatWrapping, Scene, ShaderMaterial, UnsignedByteType, Vector2, Vector4, WebGLRenderTarget,
  type Object3D, type PerspectiveCamera, type WebGLRenderer,
} from 'three'
import { clamp, damp } from '../../core/math'
import type { QualityTier } from '../../core/quality'
import { FIRE_ZONES, VIEW_HEIGHT, Winds, chooseLayout, layoutIsStale, screenToPatch, type Layout } from './atmosphere-flow'
import {
  divergenceFragment, dyeFragment, flowFragment, passVertex, pressureFragment, projectFragment, skyFragment, skyVertex, softFragment, sourceFragment, windFragment,
} from './atmosphere-shaders'

export interface Atmosphere {
  /** Add to the scene: fills the window with the planet's clouds, behind everything else. */
  group: Object3D
  /** Stirs the gas into shape before it is first shown. */
  prepare(): Promise<void>
  /** Call once a frame, before the scene is drawn. Only the camera's field of view is used: the planet does not follow it. */
  update(delta: number, camera: PerspectiveCamera): void
  resize(width: number, height: number): void
  setInfrared(amount: number): void
  setCalm(isCalm: boolean): void
  /** Average light the planet throws, for lighting whatever floats in front of it. */
  readonly glow: Color
  dispose(): void
}

/** The gas moves on a steady beat of its own, so it looks the same at any frame rate. */
const STEP = 1 / 6
/** A world this size turns slowly: hardly moving at a glance, plainly changed a quarter of a minute on. */
const PACE = 0.6
const CALM_PACE = 0.12
/** Seconds for the wind to be drawn back towards its stirring: long enough that the swirls live lives of their own. */
const RELAX = 7
/** How hard small whirls are tightened against the smearing of the grid. */
const CONFINE = 0.3
const PRESSURE_ROUNDS = 20
const DRAFT_PRESSURE_ROUNDS = 6
/** Seconds of weather per draft step while the opening is made: long strides, since nobody watches them. */
const DRAFT_STRIDE = 0.4
/** Seconds for each layer to settle towards its source: main cloud, threads, fire, deep gas. */
const SETTLE = [30, 30, 14, 16]
const SHARPEN = new Vector4(0, 0, 0, 0)
/** Where the burning country lies, as fractions of the window from its top left, with reach (in window widths or heights, whichever is shorter) and strength. */
const FIRE_PLACES = [[0.1, 0.36, 0.3, 1], [0.96, 0.05, 0.1, 0.25], [0.0, 0.9, 0.1, 0.2]] as const
const GREEN_GLOW = new Color('#8dff2a')
const EMBER_GLOW = new Color('#c8332a')

export function createAtmosphere({ renderer, tier }: { renderer: WebGLRenderer; tier: QualityTier }): Atmosphere {
  const group = new Group()
  const glow = GREEN_GLOW.clone()
  const canRenderFloats = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
  const textureType = canRenderFloats ? HalfFloatType : UnsignedByteType

  const triangle = new BufferGeometry()
  triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const passScene = new Scene()
  const passCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const passMesh = new Mesh(triangle)
  passMesh.frustumCulled = false
  passScene.add(passMesh)

  const canvasSize = renderer.getSize(new Vector2())
  let aspect = canvasSize.y > 0 ? canvasSize.x / canvasSize.y : 16 / 9
  let layout: Layout = chooseLayout(aspect, tier)
  let winds = new Winds(layout)
  let windTarget: WebGLRenderTarget
  let divergenceTarget: WebGLRenderTarget
  let flowTargets: [WebGLRenderTarget, WebGLRenderTarget]
  let pressureTargets: [WebGLRenderTarget, WebGLRenderTarget]
  let sourceTarget: WebGLRenderTarget
  let softTarget: WebGLRenderTarget
  let dyeTargets: [WebGLRenderTarget, WebGLRenderTarget]
  let isWarm = false
  let pending = 0
  let pace = 1
  let isCalm = false
  let infrared = 0
  let isBeatReady = false

  const domain = new Vector2()
  const fireZones = Array.from({ length: FIRE_ZONES }, () => new Vector4())
  const flowUniforms = {
    uDomain: { value: domain },
    uFeature: { value: 1 },
    uTime: { value: 0 },
    uVortices: { value: winds.vortexData },
    uDrifts: { value: winds.driftData },
    uFireZones: { value: fireZones },
  }
  const windMaterial = new ShaderMaterial({ vertexShader: passVertex, fragmentShader: windFragment, uniforms: flowUniforms, depthTest: false, depthWrite: false })
  const sourceMaterial = new ShaderMaterial({ vertexShader: passVertex, fragmentShader: sourceFragment, uniforms: flowUniforms, depthTest: false, depthWrite: false })
  const solveUniforms = {
    uFlow: { value: null as WebGLRenderTarget['texture'] | null },
    uStirring: { value: null as WebGLRenderTarget['texture'] | null },
    uPressure: { value: null as WebGLRenderTarget['texture'] | null },
    uDivergence: { value: null as WebGLRenderTarget['texture'] | null },
    uDomain: { value: domain },
    uGrid: { value: new Vector2() },
    uStep: { value: STEP },
    uRelax: { value: 0 },
    uConfine: { value: CONFINE },
  }
  const solveMaterial = (fragmentShader: string) => new ShaderMaterial({ vertexShader: passVertex, fragmentShader, uniforms: solveUniforms, depthTest: false, depthWrite: false })
  const flowMaterial = solveMaterial(flowFragment)
  const divergenceMaterial = solveMaterial(divergenceFragment)
  const pressureMaterial = solveMaterial(pressureFragment)
  const projectMaterial = solveMaterial(projectFragment)
  const dyeUniforms = {
    uDye: { value: null as WebGLRenderTarget['texture'] | null },
    uWind: { value: null as WebGLRenderTarget['texture'] | null },
    uSource: { value: null as WebGLRenderTarget['texture'] | null },
    uDomain: { value: domain },
    uSize: { value: new Vector2() },
    uStep: { value: STEP },
    uFresh: { value: 0 },
    uBlend: { value: new Vector4() },
    uSharpen: { value: SHARPEN },
    uFeature: { value: 1 },
  }
  const softUniforms = { uDye: { value: null as WebGLRenderTarget['texture'] | null }, uSize: dyeUniforms.uSize }
  const softMaterial = new ShaderMaterial({ vertexShader: passVertex, fragmentShader: softFragment, uniforms: softUniforms, depthTest: false, depthWrite: false })
  const dyeMaterial = new ShaderMaterial({ vertexShader: passVertex, fragmentShader: dyeFragment, uniforms: dyeUniforms, depthTest: false, depthWrite: false })

  const skyUniforms = {
    uDye: { value: null as WebGLRenderTarget['texture'] | null },
    uSoft: { value: null as WebGLRenderTarget['texture'] | null },
    uWind: { value: null as WebGLRenderTarget['texture'] | null },
    uDomain: { value: domain },
    uAhead: { value: 0 },
    uHalfView: { value: new Vector2() },
    uInfrared: { value: 0 },
    uFeature: { value: 1 },
  }
  const skyMaterial = new ShaderMaterial({
    vertexShader: skyVertex, fragmentShader: skyFragment, uniforms: skyUniforms,
    depthTest: true, depthWrite: false, toneMapped: false,
  })
  const sky = new Mesh(triangle, skyMaterial)
  sky.frustumCulled = false
  sky.renderOrder = 1000
  group.add(sky)

  function createTarget(width: number, height: number, hasMipmaps: boolean) {
    const target = new WebGLRenderTarget(width, height, {
      type: textureType, depthBuffer: false, stencilBuffer: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
      magFilter: LinearFilter, minFilter: hasMipmaps ? LinearMipmapLinearFilter : LinearFilter, generateMipmaps: hasMipmaps,
    })
    return target
  }

  function build() {
    const { dyeWidth, dyeHeight } = layout
    // The wind needs a few cells to every eddy. A narrow patch has few texels across, so it is cut less finely.
    const coarsening = dyeWidth < 1000 ? 2 : 4
    const gridWidth = dyeWidth / coarsening
    const gridHeight = dyeHeight / coarsening
    windTarget = createTarget(gridWidth, gridHeight, false)
    divergenceTarget = createTarget(gridWidth, gridHeight, false)
    flowTargets = [createTarget(gridWidth, gridHeight, false), createTarget(gridWidth, gridHeight, false)]
    pressureTargets = [createTarget(gridWidth, gridHeight, false), createTarget(gridWidth, gridHeight, false)]
    solveUniforms.uGrid.value.set(gridWidth, gridHeight)
    solveUniforms.uStirring.value = windTarget.texture
    sourceTarget = createTarget(dyeWidth / 2, dyeHeight / 2, false)
    softTarget = createTarget(dyeWidth / 8, dyeHeight / 8, true)
    skyUniforms.uSoft.value = softTarget.texture
    dyeTargets = [createTarget(dyeWidth, dyeHeight, true), createTarget(dyeWidth, dyeHeight, true)]
    winds = new Winds(layout)
    isBeatReady = false
    flowUniforms.uVortices.value = winds.vortexData
    flowUniforms.uDrifts.value = winds.driftData
    flowUniforms.uFeature.value = layout.featureScale
    dyeUniforms.uFeature.value = layout.featureScale
    skyUniforms.uFeature.value = layout.featureScale
    domain.set(layout.domainWidth, layout.domainHeight)
    dyeUniforms.uSize.value.set(dyeWidth, dyeHeight)
    dyeUniforms.uSource.value = sourceTarget.texture
    placeFire()
    isWarm = false
  }

  /** Fire is pinned to places in the window; the wind then carries it where it likes. */
  function placeFire() {
    FIRE_PLACES.forEach(([fromLeft, fromTop, reach, strength], index) => {
      const place = screenToPatch(fromLeft * 2 - 1, 1 - fromTop * 2, aspect, layout)
      fireZones[index].set(place.x * layout.domainWidth, place.y * layout.domainHeight, reach * VIEW_HEIGHT * Math.min(aspect, 1), strength)
    })
  }

  function disposeTargets() {
    windTarget.dispose()
    divergenceTarget.dispose()
    flowTargets[0].dispose()
    flowTargets[1].dispose()
    pressureTargets[0].dispose()
    pressureTargets[1].dispose()
    sourceTarget.dispose()
    softTarget.dispose()
    dyeTargets[0].dispose()
    dyeTargets[1].dispose()
  }

  function runPass(material: ShaderMaterial, target: WebGLRenderTarget) {
    passMesh.material = material
    renderer.setRenderTarget(target)
    renderer.render(passScene, passCamera)
  }

  type DyePair = [WebGLRenderTarget, WebGLRenderTarget]

  /** The first half of a beat: where the wind blows and what feeds the dye. */
  function readyBeat(seconds: number) {
    winds.step(seconds)
    flowUniforms.uTime.value = winds.time
    stirAndSolve(seconds, 1 - Math.exp(-seconds / RELAX))
  }

  // The draft of the opening weather is solved more roughly: it is stirred many times over before anyone sees it.
  let pressureRounds = PRESSURE_ROUNDS
  let sourceRepeats = 0
  let sourceHolds = 0

  /** The stirring and the dye's sources as they are now, then the wind moved on one step and made incompressible. */
  function stirAndSolve(seconds: number, relax: number) {
    runPass(windMaterial, windTarget)
    // The sources change over tens of seconds, so the draft need not redraw them at every stride.
    if (sourceHolds <= 0) runPass(sourceMaterial, sourceTarget)
    sourceHolds = sourceHolds <= 0 ? sourceRepeats : sourceHolds - 1
    solveUniforms.uStep.value = seconds
    solveUniforms.uRelax.value = relax
    solveUniforms.uFlow.value = flowTargets[0].texture
    runPass(flowMaterial, flowTargets[1])
    solveUniforms.uFlow.value = flowTargets[1].texture
    runPass(divergenceMaterial, divergenceTarget)
    solveUniforms.uDivergence.value = divergenceTarget.texture
    // Each round starts from the last beat's answer, which is already nearly right.
    for (let round = 0; round < pressureRounds; round++) {
      solveUniforms.uPressure.value = pressureTargets[0].texture
      runPass(pressureMaterial, pressureTargets[1])
      pressureTargets.reverse()
    }
    solveUniforms.uPressure.value = pressureTargets[0].texture
    runPass(projectMaterial, flowTargets[0])
    dyeUniforms.uWind.value = flowTargets[0].texture
    skyUniforms.uWind.value = flowTargets[0].texture
  }

  /** One beat of the weather. The caller looks after the renderer's own target. */
  function advance(seconds: number, pair: DyePair = dyeTargets, start: 'continue' | 'fresh' | 'copy' = 'continue') {
    if (start === 'continue') readyBeat(seconds)
    else stirAndSolve(seconds, start === 'fresh' ? 1 : 0)
    carryDye(seconds, pair, start)
  }

  /** The second half: the dye is carried along that wind. */
  function carryDye(seconds: number, pair: DyePair = dyeTargets, start: 'continue' | 'fresh' | 'copy' = 'continue') {
    dyeUniforms.uStep.value = seconds
    dyeUniforms.uFresh.value = start === 'fresh' ? 1 : start === 'copy' ? 2 : 0
    dyeUniforms.uSize.value.set(pair[1].width, pair[1].height)
    SETTLE.forEach((settleSeconds, index) => dyeUniforms.uBlend.value.setComponent(index, 1 - Math.exp(-seconds / settleSeconds)))
    if (start !== 'copy') dyeUniforms.uDye.value = pair[0].texture
    runPass(dyeMaterial, pair[1])
    pair.reverse()
    skyUniforms.uDye.value = dyeTargets[0].texture
  }

  /** Brings the blurred copy up to date. Only the picture needs it, so the warm-up skips it until the end. */
  function soften() {
    softUniforms.uDye.value = dyeTargets[0].texture
    runPass(softMaterial, softTarget)
  }

  /** Runs passes without disturbing whatever the renderer was drawing to. */
  function withOwnTargets(work: () => void) {
    const previousTarget = renderer.getRenderTarget()
    const previousAutoClear = renderer.autoClear
    renderer.autoClear = true
    work()
    renderer.autoClear = previousAutoClear
    renderer.setRenderTarget(previousTarget)
  }

  /** Resolves when the graphics card has caught up, without making the page wait on it. */
  function whenDrawn() {
    const context = renderer.getContext() as WebGL2RenderingContext
    const fence = typeof context.fenceSync === 'function' ? context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0) : null
    context.flush()
    return new Promise<void>((resolve) => {
      const started = performance.now()
      const check = () => {
        const isDone = !fence || context.isContextLost() || performance.now() - started > 400
          || context.clientWaitSync(fence, 0, 0) !== context.TIMEOUT_EXPIRED
        if (!isDone) return void setTimeout(check, 2)
        if (fence) context.deleteSync(fence)
        resolve()
      }
      setTimeout(check, 0)
    })
  }

  /**
   * The opening weather: three minutes of it, enough to be the settled state the page then holds, stirred in long strides on a half-size draft, then
   * copied up and finished at full size. Yields between batches so the page never has to wait.
   */
  function* warming() {
    const building = layout
    const draft: DyePair = [createTarget(layout.dyeWidth / 2, layout.dyeHeight / 2, false), createTarget(layout.dyeWidth / 2, layout.dyeHeight / 2, false)]
    try {
      withOwnTargets(() => advance(STEP, draft, 'fresh'))
      pressureRounds = DRAFT_PRESSURE_ROUNDS
      sourceRepeats = 3
      for (let batch = 0; batch < 30; batch++) {
        withOwnTargets(() => { for (let step = 0; step < 15; step++) advance(DRAFT_STRIDE, draft) })
        yield
        if (layout !== building) return // the window changed shape meanwhile; that patch warms itself
      }
      pressureRounds = PRESSURE_ROUNDS
      sourceRepeats = 0
      sourceHolds = 0
      dyeUniforms.uDye.value = draft[0].texture
      withOwnTargets(() => advance(STEP, dyeTargets, 'copy'))
      // The draft has the weather; this gives it the fine folds only the full size can hold.
      for (let batch = 0; batch < 10; batch++) {
        withOwnTargets(() => { for (let step = 0; step < 9; step++) advance(STEP) })
        yield
        if (layout !== building) return
      }
      withOwnTargets(soften)
      isWarm = true
    } finally {
      pressureRounds = PRESSURE_ROUNDS
      sourceRepeats = 0
      sourceHolds = 0
      draft[0].dispose()
      draft[1].dispose()
    }
  }

  function warmNow() {
    const stages = warming()
    while (!stages.next().done) { /* straight through */ }
  }

  async function prepare() {
    if (isWarm) return
    const stages = warming()
    while (!stages.next().done) await whenDrawn()
  }

  function update(delta: number, camera: PerspectiveCamera) {
    if (!isWarm) warmNow()
    pace = damp(pace, isCalm ? CALM_PACE : 1, 2, delta)
    pending = Math.min(pending + delta * pace * PACE, STEP * 2.5)
    // A beat is spread over two frames, so that no single frame carries all of its cost.
    if (!isBeatReady && pending >= STEP * 0.5) {
      withOwnTargets(() => readyBeat(STEP))
      isBeatReady = true
    } else if (isBeatReady && pending >= STEP) {
      withOwnTargets(() => {
        carryDye(STEP)
        soften()
      })
      pending -= STEP
      isBeatReady = false
    }

    skyUniforms.uAhead.value = pending
    skyUniforms.uInfrared.value = infrared
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360)
    skyUniforms.uHalfView.value.set(halfHeight * aspect, halfHeight)
    glow.copy(GREEN_GLOW).lerp(EMBER_GLOW, infrared)
  }

  function resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return
    aspect = width / height
    if (layoutIsStale(layout, aspect)) {
      disposeTargets()
      layout = chooseLayout(aspect, tier)
      build()
    } else {
      placeFire()
    }
  }

  build()

  return {
    group, glow, prepare, update, resize,
    setInfrared(amount) { infrared = clamp(amount, 0, 1) },
    setCalm(calm) { isCalm = calm },
    dispose() {
      disposeTargets()
      triangle.dispose()
      windMaterial.dispose()
      flowMaterial.dispose()
      divergenceMaterial.dispose()
      pressureMaterial.dispose()
      projectMaterial.dispose()
      sourceMaterial.dispose()
      dyeMaterial.dispose()
      softMaterial.dispose()
      skyMaterial.dispose()
    },
  }
}
