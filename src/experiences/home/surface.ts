import { DataTexture, FloatType, LinearFilter, Matrix4, Mesh, NearestFilter, PlaneGeometry, RedFormat, ShaderMaterial, UnsignedByteType, Vector3, Vector4, type Texture } from 'three'
import { SKY_GLSL, type SkyUniforms } from './sky'
import { SWELL, type WaterSurface } from './water'

export const MAXIMUM_BUOYS = 6
export const LINE_STYLES = { contours: 1, grid: 2, none: 0 } as const
export type LineStyle = keyof typeof LINE_STYLES

const number = (value: number) => value.toFixed(3)
const swellHeightSource = SWELL.map((wave) =>
  `height += sin((place.x * ${number(wave.directionX)} + place.y * ${number(wave.directionZ)}) * ${number(wave.frequency)} + uTime * ${number(wave.speed)}) * ${number(wave.amplitude)};`,
).join('\n  ')
const swellSlopeSource = SWELL.map((wave) =>
  `slope += cos((place.x * ${number(wave.directionX)} + place.y * ${number(wave.directionZ)}) * ${number(wave.frequency)} + uTime * ${number(wave.speed)}) * vec2(${number(wave.directionX * wave.frequency * wave.amplitude)}, ${number(wave.directionZ * wave.frequency * wave.amplitude)});`,
).join('\n  ')

const vertexShader = /* glsl */ `
uniform highp sampler2D uHeights;
uniform sampler2D uEnergy;
uniform sampler2D uSky;
uniform float uCells;
uniform float uExtent;
uniform float uTime;
uniform float uScale;
uniform mat4 uMirrorMatrix;
uniform vec4 uBuoys[${MAXIMUM_BUOYS}];
varying vec3 vWorld;
varying vec2 vRippleSlope;
varying vec4 vMirror;
varying vec3 vHaze;
/** How stirred the water is, how much something floating shades it, and how close its waterline is. */
varying vec3 vChurn;

float cell(ivec2 at) { return texelFetch(uHeights, clamp(at, ivec2(0), ivec2(int(uCells) - 1)), 0).r; }

float rippleHeight(vec2 place) {
  vec2 grid = (place / uExtent + 0.5) * (uCells - 1.0);
  ivec2 corner = ivec2(floor(grid));
  vec2 blend = fract(grid);
  return mix(mix(cell(corner), cell(corner + ivec2(1, 0)), blend.x), mix(cell(corner + ivec2(0, 1)), cell(corner + ivec2(1, 1)), blend.x), blend.y);
}

void main() {
  vec2 place = (modelMatrix * vec4(position, 1.0)).xz;
  float height = 0.0;
  ${swellHeightSource}
  height *= uScale;
  vRippleSlope = vec2(0.0);
  vChurn = vec3(0.0);
  // The simulated ripples only exist near the middle. Further out there is just the swell.
  if (max(abs(place.x), abs(place.y)) < uExtent * 0.5) {
    float gap = uExtent / (uCells - 1.0);
    height += rippleHeight(place) * uScale;
    vRippleSlope = vec2(
      rippleHeight(place + vec2(gap, 0.0)) - rippleHeight(place - vec2(gap, 0.0)),
      rippleHeight(place + vec2(0.0, gap)) - rippleHeight(place - vec2(0.0, gap))) * (uScale / (2.0 * gap));
    vChurn.x = textureLod(uEnergy, place / uExtent + 0.5, 0.0).r;
    for (int index = 0; index < ${MAXIMUM_BUOYS}; index++) {
      vec4 buoy = uBuoys[index];
      float reach = distance(place, buoy.xy) / max(buoy.z, 1e-3);
      vChurn.y = max(vChurn.y, (1.0 - smoothstep(0.7, 2.1, reach)) * min(buoy.w, 1.0));
      vChurn.z = max(vChurn.z, (1.0 - smoothstep(0.96, 1.22, reach)) * min(buoy.w, 1.0));
    }
  }
  vWorld = vec3(place.x, height, place.y);
  vMirror = uMirrorMatrix * vec4(place.x, 0.0, place.y, 1.0);
  // The far water fades into the sky at the horizon behind it.
  vec2 away = place - cameraPosition.xz;
  vHaze = textureLod(uSky, vec2(away.x / (length(away) + 1e-4) * 0.5 + 0.5, 0.0), 0.0).rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`

const fragmentShader = /* glsl */ `
${SKY_GLSL}
uniform vec3 uLow;
uniform vec3 uMiddle;
uniform vec3 uHigh;
uniform sampler2D uNoise;
uniform sampler2D uMirror;
uniform float uScale;
uniform float uLines;
uniform vec4 uBeacon;
varying vec3 vWorld;
varying vec2 vRippleSlope;
varying vec4 vMirror;
varying vec3 vHaze;
varying vec3 vChurn;

float fineLine(float value) {
  float width = fwidth(value);
  return (1.0 - smoothstep(0.0, 1.4, abs(fract(value - 0.5) - 0.5) / max(width, 1e-4))) * (1.0 - smoothstep(0.2, 0.55, width));
}

void main() {
  vec2 place = vWorld.xz;
  vec3 view = vWorld - cameraPosition;
  float range = length(view);
  view /= range;

  vec2 slope = vec2(0.0);
  ${swellSlopeSource}
  slope = slope * uScale + vRippleSlope;
  // Small ripples the simulation is too coarse for, fading out before they would shimmer.
  vec4 rippleA = texture2D(uNoise, place * vec2(0.07, 0.11) + uTime * vec2(0.011, 0.017));
  vec4 rippleB = texture2D(uNoise, place * vec2(0.19, 0.27) - uTime * vec2(0.023, 0.009));
  slope += (rippleA.gb + rippleB.gb * 0.7 - 0.85) * (0.2 / (1.0 + range * 0.07));
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

  float facing = clamp(dot(-view, normal), 0.0, 1.0);
  float fresnel = mix(0.05, 1.0, pow(1.0 - facing, 3.0));
  // Reflections use a gentler tilt than the shading, or the sky breaks up into confetti.
  vec3 reflected = reflect(view, normalize(vec3(-slope.x * 0.42, 1.0, -slope.y * 0.42)));
  reflected.y = abs(reflected.y) + 0.015;
  reflected = normalize(reflected);
  vec3 mirrored = skyGlow(reflected) + skyOrbMirrored(reflected);

  // The floating objects, drawn upside down by a camera under the water.
  vec2 mirrorPlace = vMirror.xy / vMirror.w * 0.5 + 0.5 + normal.xz * vec2(0.05, 0.11);
  vec4 objects = texture2D(uMirror, mirrorPlace);
  vec2 inside = step(vec2(0.002), mirrorPlace) * step(mirrorPlace, vec2(0.998));
  mirrored = mix(mirrored, objects.rgb, objects.a * inside.x * inside.y * 0.8);

  float energy = vChurn.x;
  float steepness = clamp((1.0 - normal.y) * 3.0, 0.0, 1.0);
  float night = 1.0 - uLight;
  vec3 body = mix(vec3(0.003, 0.006, 0.014) + uLow * 0.01, mix(vec3(0.02, 0.17, 0.30), uLow * 0.4, 0.55) * 0.85, uLight);
  // Light coming through the thin tops of waves.
  body += mix(uLow * 0.06, mix(vec3(0.10, 0.50, 0.52), uLow, 0.5) * 0.45, uLight) * clamp(steepness + vWorld.y * 0.5, 0.0, 1.0);
  body *= 1.0 - vChurn.y * 0.45;
  mirrored *= 1.0 - vChurn.y * 0.3;
  vec3 colour = mix(body, mirrored, fresnel);

  // Stirred water glows at night, like the sea does where plankton bloom. By day it froths instead.
  float churn = clamp(energy + vChurn.z * mix(0.45, 0.62, uLight), 0.0, 1.0);
  float speckle = rippleB.a * 0.6 + rippleA.r * 0.4;
  float foam = smoothstep(0.45, 0.95, churn + (speckle - 0.5) * 1.5) * churn;
  float sparkle = speckle * speckle * speckle * 5.0;
  vec3 glow = mix(uLow, uHigh, smoothstep(0.55, 1.0, energy)) * (energy * energy * (0.12 + sparkle) + foam * 0.4 * (0.4 + sparkle));
  colour += glow * night;
  colour = mix(colour, vec3(0.84, 0.88, 0.9), foam * 0.85 * uLight);

  float line = 0.0;
  if (uLines > 1.5) {
    line = max(fineLine(place.x / 0.32), fineLine(place.y / 0.32));
  } else if (uLines > 0.5) {
    line = fineLine(vWorld.y / (0.1 * uScale)) * 0.7;
  }
  line *= 1.0 - smoothstep(5.0, 22.0, range);
  colour += mix(uMiddle, uHigh, clamp(vWorld.y * 1.4 + 0.5, 0.0, 1.0)) * (0.16 + steepness * 0.8) * line * night;
  colour = mix(colour, mix(vec3(1.0), uHigh, 0.2), line * 0.2 * uLight);

  // A ring of light opens around whatever the pointer is on.
  float beacon = distance(place, uBeacon.xy);
  float ring = (1.0 - smoothstep(0.0, 0.07, abs(beacon - uBeacon.z))) + 0.35 * (1.0 - smoothstep(0.0, uBeacon.z, beacon));
  colour += mix(mix(uLow, uHigh, 0.5), vec3(1.0), 0.35 + 0.4 * uLight) * ring * uBeacon.w;

  gl_FragColor = vec4(mix(colour, vHaze, smoothstep(16.0, 58.0, range)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** How lively the water is, per cell: the brightness of the glow and the foam. Eased, so it lingers. */
export class WaterEnergy {
  readonly values: Uint8Array<ArrayBuffer>
  private readonly levels: Float32Array
  constructor(private readonly water: WaterSurface) {
    this.values = new Uint8Array(water.cells * water.cells)
    this.levels = new Float32Array(water.cells * water.cells)
  }

  update(delta: number) {
    const { velocities } = this.water
    const { levels, values } = this
    const fade = Math.exp(-1.9 * delta)
    for (let index = 0; index < levels.length; index++) {
      const level = Math.max(levels[index] * fade, Math.min(1, Math.abs(velocities[index]) * 0.42 - 0.05))
      levels[index] = level
      values[index] = level * 255
    }
  }
}

export function createSurface(water: WaterSurface, energy: WaterEnergy, sky: SkyUniforms, mirror: Texture, segments: number) {
  const heights = new DataTexture(water.heights, water.cells, water.cells, RedFormat, FloatType)
  heights.minFilter = heights.magFilter = NearestFilter
  heights.needsUpdate = true
  const glow = new DataTexture(energy.values, water.cells, water.cells, RedFormat, UnsignedByteType)
  glow.minFilter = glow.magFilter = LinearFilter
  glow.unpackAlignment = 1
  glow.needsUpdate = true

  const uniforms = {
    ...sky,
    uHeights: { value: heights }, uEnergy: { value: glow }, uMirror: { value: mirror }, uMirrorMatrix: { value: new Matrix4() },
    uCells: { value: water.cells }, uExtent: { value: water.extent }, uScale: { value: 1 }, uLines: { value: 1 },
    /** Each floating object: x, z, radius at the waterline, and how much of it is in the water. */
    uBuoys: { value: Array.from({ length: MAXIMUM_BUOYS }, () => new Vector4(0, 0, 1, 0)) },
    /** The ring of light: x, z, radius, brightness. */
    uBeacon: { value: new Vector4() },
  }
  const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms })

  // Fine in the middle, where the ripples are, and stretched towards a far edge that reaches the horizon.
  const geometry = new PlaneGeometry(2, 2, segments, segments).rotateX(-Math.PI / 2)
  const positions = geometry.getAttribute('position')
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index)
    const z = positions.getZ(index)
    positions.setXYZ(index, x * (0.24 + 0.76 * x * x) * 64, 0, z * (0.24 + 0.76 * z * z) * 64)
  }
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  return { mesh, heights, glow, uniforms }
}

/** Where a ray meets the resting water plane, or null when it points at the sky. */
export function hitWaterPlane(origin: Vector3, direction: Vector3, target: Vector3) {
  if (direction.y >= -0.02) return null
  return target.copy(origin).addScaledVector(direction, -origin.y / direction.y)
}
