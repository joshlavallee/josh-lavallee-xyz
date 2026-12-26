import { ACESFilmicToneMapping, PCFShadowMap, WebGLRenderer } from 'three'
import type { Experience } from './experience'
import { PointerState } from './pointer'
import { AdaptiveResolution, detectTier } from './quality'

/** One renderer and one loop for the whole site. Experiences come and go; this stays. */
export class Engine {
  readonly renderer: WebGLRenderer
  readonly pointer: PointerState
  readonly tier = detectTier()
  private readonly resolution: AdaptiveResolution
  private experience: Experience | null = null
  private lastTime = 0
  private elapsed = 0
  private width = 0
  private height = 0

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV // checking makes every shader wait its turn
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.pointer = new PointerState(canvas)
    this.resolution = new AdaptiveResolution({
      minimum: 0.6,
      maximum: Math.min(devicePixelRatio, this.tier === 'high' ? 2 : 1.5),
    })
    this.measure()
    window.addEventListener('resize', this.measure)
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()))
  }

  start() {
    this.lastTime = performance.now()
    this.renderer.setAnimationLoop(this.tick)
  }
  stop() { this.renderer.setAnimationLoop(null) }

  show(experience: Experience) {
    this.clear()
    this.experience = experience
    this.resolution.startScene()
    experience.resize(this.width, this.height)
  }

  clear() {
    this.experience?.dispose()
    this.experience = null
    this.renderer.setRenderTarget(null)
    this.renderer.renderLists.dispose()
  }

  preferencesChanged() { this.experience?.preferencesChanged?.() }
  addressChanged(search: URLSearchParams) { this.experience?.addressChanged?.(search) }

  get stats() {
    const { info } = this.renderer
    return { pixelRatio: this.resolution.pixelRatio, triangles: info.render.triangles, calls: info.render.calls, geometries: info.memory.geometries, textures: info.memory.textures }
  }

  private measure = () => {
    this.width = window.innerWidth
    this.height = window.innerHeight
    this.applySize()
    this.experience?.resize(this.width, this.height)
  }

  private applySize() {
    this.renderer.setPixelRatio(this.resolution.pixelRatio)
    this.renderer.setSize(this.width, this.height, false)
  }

  private tick = (time: number) => {
    const rawDelta = (time - this.lastTime) / 1000
    this.lastTime = time
    if (!this.experience || rawDelta <= 0) return
    const delta = Math.min(rawDelta, 0.1)
    this.elapsed += delta
    this.pointer.update(delta)
    this.experience.update({ delta, elapsed: this.elapsed })
    this.renderer.render(this.experience.scene, this.experience.camera)
    if (this.resolution.sample(rawDelta)) this.applySize()
  }
}
