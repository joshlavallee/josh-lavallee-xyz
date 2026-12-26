import { Color, PerspectiveCamera, SRGBColorSpace, WebGLRenderTarget, type Material, type Object3D, type Scene, type WebGLRenderer } from 'three'

const clearColour = new Color()

/**
 * Real reflections: the floating objects are drawn again by a camera mirrored under the water,
 * and the water looks that picture up. Only the objects are drawn, so it costs very little.
 */
export class Mirror {
  readonly target = new WebGLRenderTarget(16, 16, { colorSpace: SRGBColorSpace })
  readonly camera = new PerspectiveCamera()
  /** Shared by every reflected material: 1 while the mirror is being drawn. */
  private readonly pass = { value: 0 }

  constructor(private readonly resolution: number) {}

  resize(width: number, height: number) {
    this.target.setSize(Math.max(16, Math.round(width * this.resolution)), Math.max(16, Math.round(height * this.resolution)))
  }

  /** Makes a material leave out whatever is under the water when it is drawn into the mirror. */
  clip<Kind extends Material>(material: Kind): Kind {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMirrorPass = this.pass
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vMirrorHeight;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMirrorHeight = (modelMatrix * vec4(transformed, 1.0)).y;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uMirrorPass;\nvarying float vMirrorHeight;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uMirrorPass > 0.5 && vMirrorHeight < 0.0) discard;')
    }
    return material
  }
  get passUniform() { return this.pass }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, hidden: readonly Object3D[]) {
    const mirror = this.camera
    // Reflecting a camera in the plane y = 0 flips its height and two parts of its turn.
    mirror.position.set(camera.position.x, -camera.position.y, camera.position.z)
    mirror.quaternion.set(-camera.quaternion.x, camera.quaternion.y, -camera.quaternion.z, camera.quaternion.w)
    mirror.projectionMatrix.copy(camera.projectionMatrix)
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
    mirror.updateMatrixWorld()

    const clearAlpha = renderer.getClearAlpha()
    renderer.getClearColor(clearColour)
    for (const object of hidden) object.visible = false
    this.pass.value = 1
    renderer.setRenderTarget(this.target)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    renderer.render(scene, mirror)
    renderer.setRenderTarget(null)
    renderer.setClearColor(clearColour, clearAlpha)
    this.pass.value = 0
    for (const object of hidden) object.visible = true
  }

  dispose() { this.target.dispose() }
}
