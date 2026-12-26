import { BackSide, Color, IcosahedronGeometry, Mesh, PMREMGenerator, Scene, ShaderMaterial, type WebGLRenderTarget, type WebGLRenderer } from 'three'

/**
 * What the hull's polished plates reflect: a small made-up sky, tinted like the planet. Green fills
 * everything ahead and overhead, fire sits off to the right and the lower left, and it is dark behind
 * the viewer. Cheap to redraw, so it follows the planet when its colour changes.
 */
export function createReflections(renderer: WebGLRenderer) {
  const uniforms = { uGlow: { value: new Color() }, uFire: { value: new Color() }, uDim: { value: new Color() } }
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uGlow, uFire, uDim;
      varying vec3 vDirection;
      float blaze(vec3 direction, vec3 towards, float tightness) {
        return pow(max(dot(direction, normalize(towards)), 0.0), tightness);
      }
      void main() {
        vec3 direction = normalize(vDirection);
        float ahead = smoothstep(-0.45, 0.4, -direction.z);
        float overhead = smoothstep(0.97, 0.5, direction.y);
        float under = mix(0.3, 1.0, smoothstep(-0.7, 0.0, direction.y));
        // Bands and curls, so a row of plates does not all reflect the same flat green.
        vec2 across = vec2(atan(direction.x, -direction.z), direction.y) * 3.0;
        float swirl = sin(across.x * 2.3 + sin(across.y * 3.1 + across.x) * 1.7) * sin(across.y * 2.7 + sin(across.x * 2.2) * 1.9);
        // Seen along its length the hull mirrors only a narrow fan of sky low ahead, so the bright patch
        // sits there, off to the right: the upper right shoulder takes the sheen and the left flank
        // falls away into the dark.
        float face = 0.008 + 3.4 * blaze(direction, vec3(0.5, 0.16, -0.85), 8.0) + 0.5 * blaze(direction, vec3(0.6, 0.6, -0.5), 3.0);
        vec3 sky = uGlow * ahead * overhead * under * face * (0.5 + 0.5 * swirl) * (0.5 + 0.5 * swirl) * 1.6;
        float fire = blaze(direction, vec3(0.9, 0.08, -0.4), 5.0) + blaze(direction, vec3(-0.75, -0.4, -0.5), 6.0) * 0.8
          + blaze(direction, vec3(-0.6, 0.62, -0.5), 9.0) * 0.6 + blaze(direction, vec3(0.62, 0.6, -0.5), 9.0) * 0.6;
        // Fire is only a faint warmth in the reflections: the hull is lit green.
        // A trace of plain grey all round keeps metal in the dark grey, not green.
        vec3 dim = uDim * length(uGlow) * (0.4 + 0.6 * ahead);
        gl_FragColor = vec4(sky + dim + uFire * clamp(fire, 0.0, 1.0) * ahead * 0.07, 1.0);
      }`,
  })
  const sky = new Scene()
  sky.add(new Mesh(new IcosahedronGeometry(10, 3), material))
  const generator = new PMREMGenerator(renderer)
  const drawn = new Color(-1, -1, -1)
  let target: WebGLRenderTarget | null = null

  return {
    get texture() { return target!.texture },
    /** How far the planet's colour has moved since the sky was last drawn. */
    staleness(glow: Color) { return Math.abs(glow.r - drawn.r) + Math.abs(glow.g - drawn.g) + Math.abs(glow.b - drawn.b) },
    /** Redraws the sky in new colours. `strength` is how bright the planet is against the tone curve, and `dim` the faint light from everywhere else. */
    draw(glow: Color, fire: Color, strength: number, dim: Color) {
      drawn.copy(glow)
      uniforms.uGlow.value.copy(glow).multiplyScalar(strength)
      uniforms.uFire.value.copy(fire).multiplyScalar(strength)
      uniforms.uDim.value.copy(dim)
      const previous = target
      target = generator.fromScene(sky, 0, 0.1, 100)
      previous?.dispose()
      return target.texture
    },
    dispose() {
      target?.dispose()
      generator.dispose()
      material.dispose()
      ;(sky.children[0] as Mesh).geometry.dispose()
    },
  }
}
