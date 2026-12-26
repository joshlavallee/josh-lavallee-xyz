import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Camera, Color, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh,
  RepeatWrapping, RGBAFormat, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, type IUniform, type WebGLRenderer,
} from 'three'
import { createRandom, mix } from '../../core/math'

/**
 * Tileable noise, painted once: red is height, green and blue its slope, alpha a second height.
 * The water uses it for ripples and foam, the sky for cloud and the rays of the aurora.
 */
export function createNoiseTexture(size = 128) {
  const random = createRandom(7)
  const octaves = [6, 12, 24, 48].map((period) => ({ period, values: Float32Array.from({ length: period * period }, random) }))
  const ease = (value: number) => value * value * (3 - 2 * value)
  const sample = (x: number, y: number) => {
    let total = 0
    let weight = 0.5
    for (const { period, values } of octaves) {
      const column = Math.floor(x * period)
      const row = Math.floor(y * period)
      const alongX = ease(x * period - column)
      const alongY = ease(y * period - row)
      const at = (cellX: number, cellY: number) => values[(cellY % period) * period + (cellX % period)]
      total += weight * mix(mix(at(column, row), at(column + 1, row), alongX), mix(at(column, row + 1), at(column + 1, row + 1), alongX), alongY)
      weight *= 0.5
    }
    return total / 0.9375
  }
  const heights = new Float32Array(size * size)
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) heights[row * size + column] = sample(column / size, row / size)
  const wrap = (cell: number) => (cell + size) % size
  const data = new Uint8Array(size * size * 4)
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const index = row * size + column
      const slopeX = heights[row * size + wrap(column + 1)] - heights[row * size + wrap(column - 1)]
      const slopeY = heights[wrap(row + 1) * size + column] - heights[wrap(row - 1) * size + column]
      data[index * 4] = heights[index] * 255
      data[index * 4 + 1] = Math.min(255, Math.max(0, (slopeX * 7 + 0.5) * 255))
      data[index * 4 + 2] = Math.min(255, Math.max(0, (slopeY * 7 + 0.5) * 255))
      data[index * 4 + 3] = heights[wrap(row + 47) * size + wrap(column + 83)] * 255
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/** Uniforms the sky and the water share, so the water always reflects the sky that is drawn. */
export function createSkyUniforms(noise: DataTexture) {
  return {
    uLow: { value: new Color() }, uMiddle: { value: new Color() }, uHigh: { value: new Color() },
    /** 0 is night, 1 is day. */
    uLight: { value: 0 },
    uTime: { value: 0 },
    /** Direction to the moon or the sun. */
    uOrb: { value: new Vector3(0.4, 0.2, -0.9).normalize() },
    /** A shooting star: where it starts (across, up), how far along it is (0 when there is none). */
    uMeteor: { value: new Vector4() },
    uNoise: { value: noise },
    /** The painted sky: see SkyPainter. */
    uSky: { value: null as WebGLRenderTarget['texture'] | null },
  } satisfies Record<string, IUniform>
}
export type SkyUniforms = ReturnType<typeof createSkyUniforms>

const PAINT_GLSL = /* glsl */ `
uniform vec3 uLow;
uniform vec3 uMiddle;
uniform vec3 uHigh;
uniform float uLight;
uniform float uTime;
uniform vec3 uOrb;
uniform sampler2D uNoise;
varying vec2 vPlace;

vec3 aurora(float across, float up) {
  vec3 glow = vec3(0.0);
  for (int layer = 0; layer < 3; layer++) {
    float seed = float(layer);
    float edge = 0.055 + seed * 0.075
      + 0.045 * sin(across * (2.3 + seed) + uTime * (0.11 + seed * 0.03) + seed * 1.7)
      + 0.02 * sin(across * 7.1 - uTime * 0.19 + seed * 4.0);
    float above = up - edge;
    float curtain = smoothstep(-0.012, 0.02, above) * exp(-max(above, 0.0) * (6.5 - seed * 1.2));
    float rays = texture2D(uNoise, vec2(across * (0.9 + seed * 0.35) + uTime * 0.004 * (seed - 1.0), seed * 0.31 + uTime * 0.006)).r;
    rays = 0.12 + 1.5 * smoothstep(0.34, 0.8, rays);
    vec3 tint = mix(mix(uLow, uMiddle, smoothstep(0.04, 0.3, above)), uHigh, smoothstep(0.2, 0.5, above) * 0.7);
    glow += tint * curtain * rays;
  }
  // Brightest ahead and to the right, away from the words on the left.
  return glow * (0.2 + 0.8 * smoothstep(-0.7, 0.2, across)) * (1.0 - smoothstep(0.3, 0.75, up)) * 0.34;
}

void main() {
  float across = vPlace.x * 2.0 - 1.0;
  float up = vPlace.y * vPlace.y;
  float level = sqrt(1.0 - up * up);
  vec3 direction = vec3(across * level, up, -sqrt(max(1.0 - across * across, 0.0)) * level);
  float rise = pow(up, 0.45);
  float toOrb = max(dot(direction, uOrb), 0.0);

  vec3 night = mix(vec3(0.010, 0.013, 0.034) + uMiddle * 0.045, vec3(0.002, 0.003, 0.010) + uLow * 0.006, rise);
  night += vec3(0.45, 0.55, 0.8) * (pow(toOrb, 28.0) * 0.07 + pow(toOrb, 4.0) * 0.012);
  night += aurora(across, up);

  // Dawn: a warm band on the horizon, lavender above it, blue overhead.
  float climb = sqrt(up);
  vec3 dayMiddle = mix(vec3(0.50, 0.48, 0.78), uMiddle, 0.22);
  vec3 day = climb < 0.4
    ? mix(mix(vec3(0.95, 0.60, 0.40), uHigh, 0.2), dayMiddle, climb / 0.4)
    : mix(dayMiddle, mix(vec3(0.07, 0.25, 0.70), uMiddle, 0.15), (climb - 0.4) / 0.6);
  day += vec3(1.0, 0.62, 0.32) * (pow(toOrb, 40.0) * 0.22 + pow(toOrb, 500.0) * 0.6);
  vec2 plane = direction.xz / (up + 0.2);
  float cloud = texture2D(uNoise, plane * vec2(0.035, 0.11) + uTime * 0.0016).r + texture2D(uNoise, plane * vec2(0.11, 0.3) - uTime * 0.002).a * 0.35;
  cloud = smoothstep(0.74, 1.04, cloud) * smoothstep(0.0, 0.14, up);
  vec3 cloudColour = mix(vec3(0.82, 0.8, 0.82), mix(vec3(0.9, 0.66, 0.5), uHigh, 0.25), pow(toOrb, 3.0));
  day = mix(day, cloudColour, cloud * 0.55);

  gl_FragColor = vec4(mix(night, day, uLight), 1.0);
}`

/**
 * Paints the sky's glow (gradient, aurora, cloud) into a small picture every frame. The sky and the
 * water then only look it up, which is what keeps a full screen of reflections cheap.
 */
export class SkyPainter {
  readonly target = new WebGLRenderTarget(512, 128, { type: HalfFloatType, depthBuffer: false })
  private readonly camera = new Camera()
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>

  constructor(uniforms: SkyUniforms) {
    uniforms.uSky.value = this.target.texture
    const { uLow, uMiddle, uHigh, uLight, uTime, uOrb, uNoise } = uniforms
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      uniforms: { uLow, uMiddle, uHigh, uLight, uTime, uOrb, uNoise },
      vertexShader: 'varying vec2 vPlace;\nvoid main() { vPlace = position.xy * 0.5 + 0.5; gl_Position = vec4(position, 1.0); }',
      fragmentShader: PAINT_GLSL,
      depthTest: false, depthWrite: false,
    }))
    this.mesh.frustumCulled = false
  }

  paint(renderer: WebGLRenderer) {
    renderer.setRenderTarget(this.target)
    renderer.render(this.mesh, this.camera)
    renderer.setRenderTarget(null)
  }

  dispose() {
    this.target.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

/** Looking up the painted sky, plus the sharp things that would blur in it. */
export const SKY_GLSL = /* glsl */ `
uniform sampler2D uSky;
uniform float uLight;
uniform float uTime;
uniform vec3 uOrb;
uniform vec4 uMeteor;

vec3 skyGlow(vec3 direction) {
  float across = direction.x / (length(direction.xz) + 1e-4);
  return texture2D(uSky, vec2(across * 0.5 + 0.5, sqrt(clamp(direction.y, 0.0, 1.0)))).rgb;
}

/** The crescent moon or the sun, seen directly. */
vec3 skyOrb(vec3 direction) {
  float toOrb = dot(direction, uOrb);
  float moon = smoothstep(0.99962, 0.99972, toOrb) * 2.4;
  float bite = smoothstep(0.99966, 0.99976, dot(direction, normalize(uOrb + vec3(-0.015, 0.011, 0.0))));
  float sun = smoothstep(0.9991, 0.9997, toOrb) * 4.0;
  // The halo that bloom used to add, worked out here instead of in a pass over the whole screen.
  float near = max(toOrb, 0.0);
  float moonHalo = pow(near, 1400.0) * 0.3 + pow(near, 260.0) * 0.14;
  float sunHalo = pow(near, 900.0) * 1.3 + pow(near, 220.0) * 0.3;
  return mix(vec3(1.0, 0.96, 0.86) * moon * (1.0 - bite * 0.97) + vec3(0.72, 0.8, 1.0) * moonHalo, vec3(1.0, 0.92, 0.78) * sun + vec3(1.0, 0.86, 0.68) * sunHalo, uLight);
}

/** In reflections the disc is wider and softer, which is what makes the glitter path. */
vec3 skyOrbMirrored(vec3 direction) {
  float toOrb = dot(direction, uOrb);
  return mix(vec3(1.0, 0.96, 0.86) * (smoothstep(0.9984, 0.9996, toOrb) * 1.8 + smoothstep(0.994, 0.9996, toOrb) * 0.22), vec3(1.0, 0.9, 0.72) * (smoothstep(0.9976, 0.9995, toOrb) * 2.4 + smoothstep(0.992, 0.9995, toOrb) * 0.3), uLight);
}

vec3 skyStars(vec3 direction) {
  float night = 1.0 - uLight;
  vec3 scaled = direction * 190.0;
  float seed = fract(sin(dot(floor(scaled), vec3(127.1, 311.7, 74.7))) * 43758.5453);
  float star = step(0.9962, seed) * smoothstep(0.42, 0.05, length(fract(scaled) - 0.5));
  float light = star * (0.5 + 0.5 * sin(uTime * 1.7 + seed * 900.0)) * smoothstep(0.02, 0.22, direction.y) * 1.6;
  if (uMeteor.z > 0.0) {
    vec2 trail = normalize(vec2(0.9, 0.42));
    vec2 offset = vec2(direction.x / (length(direction.xz) + 1e-4), direction.y) - (uMeteor.xy - trail * uMeteor.z * 0.55);
    float along = clamp(dot(offset, trail), 0.0, 0.16);
    light += smoothstep(0.003, 0.0, length(offset - trail * along)) * (1.0 - along / 0.16) * sin(uMeteor.z * 3.1416) * 2.5;
  }
  return vec3(light * night);
}`

/** A box around the camera that draws the sky behind everything. */
export function createSky(uniforms: SkyUniforms) {
  const material = new ShaderMaterial({
    uniforms,
    side: BackSide, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
}`,
    fragmentShader: /* glsl */ `
${SKY_GLSL}
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  // Below the horizon is the haze the far water fades into.
  vec3 colour = skyGlow(direction);
  colour += skyOrb(direction); // its halo reaches into the haze as well
  if (direction.y > 0.0) colour += skyStars(direction);
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
  const mesh = new Mesh(new BoxGeometry(2, 2, 2), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -10
  return mesh
}
