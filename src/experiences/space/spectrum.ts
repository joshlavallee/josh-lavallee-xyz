import { Color, Mesh, PlaneGeometry, ShaderMaterial } from 'three'
import { clamp, smoothstep } from '../../core/math'

/** Seconds for the flash to reach full strength, and for it to be gone again. */
export const FLASH_PEAK = 0.05
export const FLASH_SECONDS = 0.4
/** Seconds for the view to turn from one spectrum to the other, once the flash has covered it. */
export const TURN_SECONDS = 0.07
const FLASH_STRENGTH = 0.85

/** How strong the flash is `age` seconds after the switch: a sharp rise, then a fall that is quick at first. */
export function flashAt(age: number) {
  if (age <= 0 || age >= FLASH_SECONDS) return 0
  if (age < FLASH_PEAK) return age / FLASH_PEAK
  return (1 - (age - FLASH_PEAK) / (FLASH_SECONDS - FLASH_PEAK)) ** 2
}

/**
 * Switches the scene between visible light and infrared: a flash like a camera's covers the view, and
 * the colours change behind it. With reduced motion there is no flash, only the short change of colour.
 */
export function createSpectrum() {
  const uniforms = { uTint: { value: new Color() }, uStrength: { value: 0 } }
  const material = new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uStrength;
      void main() {
        gl_FragColor = vec4(uTint, uStrength);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new Mesh(new PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1000
  mesh.visible = false
  // Pale tints: a flash of strong red is hard on some people's eyes.
  const warm = new Color('#ffe3dc')
  const green = new Color('#ecffdc')
  let isInfrared = false
  let age = FLASH_SECONDS
  let turned = 0

  return {
    mesh,
    get isInfrared() { return isInfrared },
    set(value: boolean) {
      if (value === isInfrared) return
      isInfrared = value
      // Switching again mid-flash changes the view without a second flash, so it can never strobe.
      if (age < FLASH_SECONDS) return
      age = 0
      uniforms.uTint.value.copy(value ? warm : green)
    },
    /** Moves the switch along and returns how far the view has turned to infrared, from 0 to 1. */
    update(delta: number, isStill: boolean) {
      age = Math.min(age + delta, FLASH_SECONDS)
      if (isStill || age >= FLASH_PEAK) turned = clamp(turned + (isInfrared ? delta : -delta) / TURN_SECONDS, 0, 1)
      const strength = isStill ? 0 : flashAt(age) * FLASH_STRENGTH
      uniforms.uStrength.value = strength
      mesh.visible = strength > 0
      return smoothstep(0, 1, turned)
    },
  }
}
