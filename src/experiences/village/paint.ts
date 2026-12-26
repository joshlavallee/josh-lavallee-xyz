import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, type Material } from 'three'
import { clamp, createRandom, smoothstep } from '../../core/math'

/** Which painted surface a shape takes. Stored on every vertex by ShapeBuilder. */
export const GRAIN = { brush: 0, bark: 1, scales: 2, wood: 3, plain: 4 } as const

/** Smooth noise from 0 to 1 that repeats exactly, so textures made from it tile without seams. */
export function createTiledNoise(seed: number) {
  const random = createRandom(seed)
  const SIDE = 64
  const lattice = Float32Array.from({ length: SIDE * SIDE }, () => random())
  const at = (column: number, row: number, periodX: number, periodY: number) => lattice[(((row % periodY) + periodY) % periodY) * SIDE + (((column % periodX) + periodX) % periodX)]
  /** `periodX` and `periodY` are whole numbers up to 64: the noise repeats after that many units. */
  return (x: number, y: number, periodX: number, periodY = periodX) => {
    const column = Math.floor(x)
    const row = Math.floor(y)
    const alongX = x - column
    const alongY = y - row
    const easedX = alongX * alongX * (3 - 2 * alongX)
    const easedY = alongY * alongY * (3 - 2 * alongY)
    const near = at(column, row, periodX, periodY) * (1 - easedX) + at(column + 1, row, periodX, periodY) * easedX
    const far = at(column, row + 1, periodX, periodY) * (1 - easedX) + at(column + 1, row + 1, periodX, periodY) * easedX
    return near * (1 - easedY) + far * easedY
  }
}

const TEXELS = 256

/**
 * One small repeating texture holding four hand-painted surfaces, one per channel:
 * red is bark, green is overlapping leaf scales, blue is loose brushwork and alpha is wood grain.
 */
function paintDetail() {
  const noise = createTiledNoise(41)
  const random = createRandom(42)
  const scaleTones = Float32Array.from({ length: 64 }, () => 0.72 + random() * 0.28)
  const texels = new Uint8Array(TEXELS * TEXELS * 4)
  for (let row = 0; row < TEXELS; row++) {
    for (let column = 0; column < TEXELS; column++) {
      const across = column / TEXELS
      const up = row / TEXELS

      // Bark: deep grooves that wander as they climb.
      const groove = across * 8 + (noise(across * 3, up * 2, 3, 2) - 0.5) * 1.5 + (noise(across * 8, up * 6, 8, 6) - 0.5) * 0.5
      const ridge = 1 - Math.abs((groove - Math.floor(groove)) - 0.5) * 2
      const split = smoothstep(0.42, 0.5, Math.abs(((up * 3 + noise(across * 6, up * 3, 6, 3) * 2) % 1) - 0.5)) * noise(across * 12, up * 4, 12, 4)
      const bark = clamp((0.18 + smoothstep(0, 0.55, ridge) * 0.82) * (0.72 + noise(across * 16, up * 5, 16, 5) * 0.5) - split * 0.5, 0, 1)

      // Leaf scales: rows of rounded tips, each lit at its edge and shaded where the row above overlaps.
      const band = up * 8
      const bandIndex = Math.floor(band)
      const along = across * 8 + (bandIndex % 2) * 0.5
      const side = along - Math.floor(along) - 0.5
      const rise = band - bandIndex
      const edge = side * side * 1.5 + (noise(across * 16, up * 16, 16) - 0.5) * 0.08
      const within = (rise - edge) / (1 - edge)
      const lower = scaleTones[((bandIndex + 7) % 8) * 8 + ((Math.floor(across * 8 + ((bandIndex + 1) % 2) * 0.5)) % 8)]
      const scale = within > 0
        ? (1 - within * 0.55) * scaleTones[bandIndex * 8 + (Math.floor(along) % 8)] * (1 - smoothstep(0.035, 0, Math.abs(side)) * 0.12) * smoothstep(0, 0.09, within + 0.03)
        : 0.3 * lower

      // Brushwork: soft uneven strokes.
      const brush = clamp(0.5 + (noise(across * 5, up * 5, 5) - 0.5) * 0.9 + (noise(across * 13, up * 11, 13, 11) - 0.5) * 0.55 + (noise(across * 34, up * 30, 34, 30) - 0.5) * 0.3, 0, 1)

      // Wood grain: long streaks with the odd darker line.
      const streak = noise(across * 44, up * 3, 44, 3) * 0.6 + noise(across * 20, up * 2, 20, 2) * 0.4
      const wood = clamp(0.35 + streak * 0.75 - smoothstep(0.78, 0.9, noise(across * 28, up * 2, 28, 2)) * 0.3, 0, 1)

      texels.set([bark * 255, clamp(scale, 0, 1) * 255, brush * 255, wood * 255], (row * TEXELS + column) * 4)
    }
  }
  const texture = new DataTexture(texels, TEXELS, TEXELS, RGBAFormat, UnsignedByteType)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

/**
 * Gives plain vertex-coloured shapes a painted surface. The texture is laid on from three sides in
 * world space, so nothing needs texture coordinates and neighbouring shapes line up.
 */
export function createDetail() {
  const texture = paintDetail()
  const uniforms = { uDetail: { value: texture } }
  /** `fixed` paints the whole material as one surface; without it each vertex says which. */
  const apply = <Painted extends Material>(material: Painted, fixed?: number, strength = 1): Painted => {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          ${fixed === undefined ? 'attribute float grain;' : `const float grain = ${fixed.toFixed(1)};`}
          varying float vGrain;
          varying vec3 vPaintPlace;
          varying vec3 vPaintNormal;`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          vec4 paintPlace = vec4(transformed, 1.0);
          vec3 paintNormal = objectNormal;
          #ifdef USE_INSTANCING
            paintPlace = instanceMatrix * paintPlace;
            paintNormal = mat3(instanceMatrix) * paintNormal;
          #endif
          vPaintPlace = (modelMatrix * paintPlace).xyz;
          vPaintNormal = mat3(modelMatrix) * paintNormal;
          vGrain = grain;`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          uniform sampler2D uDetail;
          varying float vGrain;
          varying vec3 vPaintPlace;
          varying vec3 vPaintNormal;`)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          if (vGrain < 3.5) {
            vec3 facing = abs(normalize(vPaintNormal));
            facing = facing * facing * facing * facing;
            if (vGrain > 0.5 && vGrain < 2.5) facing.y *= 0.06; // bark and scales run up and down, even on a slope
            facing /= facing.x + facing.y + facing.z;
            float density = vGrain < 0.5 ? 0.21 : vGrain < 1.5 ? 0.3 : vGrain < 2.5 ? 0.42 : 0.55;
            vec4 detail = texture2D(uDetail, vPaintPlace.zy * density) * facing.x + texture2D(uDetail, vPaintPlace.xz * density) * facing.y + texture2D(uDetail, vPaintPlace.xy * density) * facing.z;
            float tone = vGrain < 0.5 ? 0.72 + detail.b * 0.56 : vGrain < 1.5 ? 0.5 + detail.r * 0.85 : vGrain < 2.5 ? 0.5 + detail.g * 0.85 : 0.66 + detail.a * 0.6;
            diffuseColor.rgb *= mix(1.0, tone, ${strength.toFixed(2)});
          }`)
    }
    material.customProgramCacheKey = () => `painted ${fixed ?? 'each'} ${strength}`
    return material
  }
  /**
   * Paints the land: soft brushwork where it lies flat, and bare rock in bands wherever it is too
   * steep to climb. The rock is worked out for every pixel, so banks stay crisp however far the
   * ground's own picture is stretched over them.
   */
  const applyLand = <Painted extends Material>(material: Painted): Painted => {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPaintPlace;\nvarying vec3 vPaintNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaintPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPaintNormal = mat3(modelMatrix) * objectNormal;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uDetail;\nvarying vec3 vPaintPlace;\nvarying vec3 vPaintNormal;')
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          vec3 landNormal = normalize(vPaintNormal);
          vec3 facing = abs(landNormal);
          facing = facing * facing * facing * facing;
          facing /= facing.x + facing.y + facing.z;
          vec4 detail = texture2D(uDetail, vPaintPlace.zy * 0.21) * facing.x + texture2D(uDetail, vPaintPlace.xz * 0.21) * facing.y + texture2D(uDetail, vPaintPlace.xy * 0.21) * facing.z;
          diffuseColor.rgb *= mix(1.0, 0.72 + detail.b * 0.56, 0.55);
          // Rock: beds of stone and earth lying one on another, each a little different from the next.
          float steep = 1.0 - landNormal.y;
          float rock = smoothstep(0.2, 0.36, steep + (detail.b - 0.5) * 0.14);
          if (rock > 0.0) {
            float beds = vPaintPlace.y * 2.3 + sin(vPaintPlace.x * 0.33 + vPaintPlace.z * 0.27) * 1.1 + detail.b * 0.7;
            float bed = floor(beds);
            float within = fract(beds);
            float kind = fract(sin(bed * 12.9898) * 43758.5453);
            vec3 stone = mix(vec3(0.115, 0.078, 0.045), vec3(0.3, 0.27, 0.2), kind);
            stone = mix(stone, vec3(0.2, 0.19, 0.16), step(0.72, kind) * 0.6);
            // A dark seam under each bed, and a light edge on top of it.
            stone *= (0.62 + 0.38 * smoothstep(0.0, 0.14, within)) * (1.0 + 0.2 * smoothstep(0.8, 1.0, within)) * (0.75 + detail.r * 0.5);
            // Moss and grass creep down from the lip on the gentler parts.
            stone = mix(stone, diffuseColor.rgb * 0.8, (1.0 - smoothstep(0.3, 0.5, steep)) * 0.6);
            diffuseColor.rgb = mix(diffuseColor.rgb, stone, rock);
          }`)
    }
    material.customProgramCacheKey = () => 'painted land'
    return material
  }
  return { texture, apply, applyLand }
}
