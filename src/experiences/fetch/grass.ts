import { BufferAttribute, Color, DataTexture, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, Vector2, Vector4, type Texture } from 'three'
import { createRandom } from '../../core/math'
import type { Terrain } from './terrain'

const PATCH = 46
const SEGMENTS = 3

export interface GrassMaps {
  /** Alpha says where grass may grow: 1 for meadow, 0 for bare ground. */
  cover?: Texture
  /** Lamplight falling on the ground, added on top of the sun. */
  light?: Texture
  /** Thin the grass out blade by blade at the edge of bare ground, where by default every blade there is shortened. */
  crispCover?: boolean
}

function solidTexture(value: number) {
  const texture = new DataTexture(new Uint8Array(4).fill(value), 1, 1)
  texture.needsUpdate = true
  return texture
}

/**
 * One patch of grass that follows the camera. Blades wrap around as it moves, so the whole field
 * looks covered while only the visible part is drawn. Height, wind and bending happen on the GPU.
 */
export function createGrass(terrain: Terrain, count: number, maps: GrassMaps = {}) {
  const random = createRandom(3)
  const geometry = new InstancedBufferGeometry()
  const vertices: number[] = []
  const indices: number[] = []
  for (let level = 0; level < SEGMENTS; level++) vertices.push(-1, level / SEGMENTS, 0, 1, level / SEGMENTS, 0)
  vertices.push(0, 1, 0)
  for (let level = 0; level < SEGMENTS - 1; level++) {
    const first = level * 2
    indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2)
  }
  const last = (SEGMENTS - 1) * 2
  indices.push(last, last + 1, last + 2)
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(vertices.length).fill(1), 3))
  geometry.setIndex(indices)
  const places = new Float32Array(count * 4) // x, z, turn, variation
  for (let index = 0; index < count; index++) places.set([random() * PATCH, random() * PATCH, random() * Math.PI * 2, random()], index * 4)
  geometry.setAttribute('aPlace', new InstancedBufferAttribute(places, 4))
  geometry.instanceCount = count

  const uniforms = {
    uTime: { value: 0 }, uCenter: { value: new Vector2() }, uHeights: { value: terrain.heightTexture },
    uHeight: { value: 0.8 }, uWind: { value: 1 }, uFlowers: { value: 0.1 }, uGlow: { value: 0 },
    uBase: { value: new Color() }, uTip: { value: new Color() }, uFlowerA: { value: new Color() }, uFlowerB: { value: new Color() },
    uCover: { value: maps.cover ?? solidTexture(255) }, uLight: { value: maps.light ?? solidTexture(0) }, uLightStrength: { value: 0 },
    uPushers: { value: [new Vector4(), new Vector4(), new Vector4()] },
    // Extra life, all off unless a scene turns them up: patches of colour and height, light that travels with
    // the gusts, long seed heads in place of blooms, and how the two flower colours are shared out.
    uPatch: { value: 0 }, uSheen: { value: 0 }, uHead: { value: 0 }, uFlowerSplit: { value: 0.5 },
    // 1 thins the grass out at the edge of bare ground blade by blade; 0 shortens every blade there.
    uCrisp: { value: maps.crispCover ? 1 : 0 },
  }
  const material = new MeshLambertMaterial({ side: DoubleSide })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aPlace;
        uniform float uTime, uHeight, uWind, uFlowers, uPatch, uSheen, uHead, uFlowerSplit, uCrisp;
        uniform vec2 uCenter;
        uniform sampler2D uHeights, uCover;
        uniform vec4 uPushers[3];
        varying float vUp;
        varying float vKind;
        varying float vVariation;
        varying float vGust;
        varying float vPatch;
        varying vec2 vField;
        const float FIELD = ${terrain.size.toFixed(1)};
        const float PATCH = ${PATCH.toFixed(1)};
        float groundHeight(vec2 at) { return texture2D(uHeights, ((at / FIELD + 0.5) * ${terrain.cells.toFixed(1)} + 0.5) / ${(terrain.cells + 1).toFixed(1)}).r; }`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        vec2 root = mod(aPlace.xy - uCenter + PATCH * 0.5, PATCH) - PATCH * 0.5 + uCenter;
        float ground = groundHeight(root);
        vec3 slope = normalize(vec3(ground - groundHeight(root + vec2(0.6, 0.0)), 0.6, ground - groundHeight(root + vec2(0.0, 0.6))));
        vec2 side = vec2(cos(aPlace.z), sin(aPlace.z));
        vec3 objectNormal = normalize(slope + vec3(-side.y, 0.0, side.x) * position.x * 0.25);`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vUp = position.y;
        vVariation = aPlace.w;
        float kind = fract(aPlace.w * 57.31);
        vKind = kind < uFlowers * uFlowerSplit ? 1.0 : kind < uFlowers ? 2.0 : 0.0;
        vPatch = sin(root.x * 0.19 + sin(root.y * 0.13) * 2.0) * sin(root.y * 0.16 + sin(root.x * 0.11) * 2.0);
        float isFlower = step(0.5, vKind);
        float edge = 1.0 - smoothstep(PATCH * 0.40, PATCH * 0.5, max(abs(root.x - uCenter.x), abs(root.y - uCenter.y)));
        float covered = texture2D(uCover, root / FIELD + 0.5).a;
        float gate = mix(0.22, 0.78, fract(aPlace.w * 91.7));
        float grown = mix(smoothstep(0.3, 0.8, covered), smoothstep(gate, gate + 0.1, covered) * mix(0.75, 1.0, smoothstep(0.5, 1.0, covered)), uCrisp);
        float tall = uHeight * mix(0.22, 0.58, aPlace.w) * mix(1.0, 0.95, isFlower) * (1.0 + vPatch * uPatch * 0.3) * edge * grown;
        vField = root / FIELD + 0.5;
        float halfWidth = mix(0.028 * (1.0 - position.y * 0.75), 0.009 + mix(0.042, 0.03, uHead) * smoothstep(0.6 - uHead * 0.22, 0.72 - uHead * 0.2, position.y), isFlower);
        vec2 lean = vec2(-side.y, side.x) * mix(0.05, 0.34, fract(aPlace.w * 13.7));
        float gust = sin(root.x * 0.32 + root.y * 0.21 - uTime * 1.5) * 0.5 + sin(root.x * 0.11 - root.y * 0.17 - uTime * 0.8) * 0.5;
        // Fine ripples that run ahead of each gust.
        gust += uSheen * 0.45 * sin(root.x * 0.9 + root.y * 0.55 - uTime * 3.4 + sin(root.y * 0.4) * 1.5) * (0.5 + 0.5 * gust);
        vGust = gust;
        lean += vec2(0.8, 0.45) * (0.16 + 0.24 * gust) * uWind + side * sin(uTime * 3.1 + aPlace.w * 40.0) * 0.045 * uWind;
        float flatten = 0.0;
        for (int index = 0; index < 3; index++) {
          vec2 away = root - uPushers[index].xz;
          float gap = length(away);
          float near = (1.0 - smoothstep(0.0, uPushers[index].w, gap)) * (1.0 - smoothstep(0.2, 1.1, uPushers[index].y - ground));
          lean += away / max(gap, 0.01) * near * 1.5;
          flatten = max(flatten, near);
        }
        float bend = position.y * position.y;
        vec3 transformed = vec3(root.x, ground, root.y);
        transformed.xz += side * position.x * halfWidth + lean * bend * tall;
        transformed.y += position.y * tall * (1.0 - flatten * 0.5) / sqrt(1.0 + dot(lean, lean) * position.y);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform vec3 uBase, uTip, uFlowerA, uFlowerB;
        uniform float uGlow, uLightStrength, uPatch, uSheen, uHead;
        varying float vGust;
        varying float vPatch;
        uniform sampler2D uLight;
        varying vec2 vField;
        varying float vUp;
        varying float vKind;
        varying float vVariation;`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 petal = vKind > 1.5 ? uFlowerB : uFlowerA;
        float bloom = vKind > 0.5 ? smoothstep(0.55 - uHead * 0.22, 0.7 - uHead * 0.2, vUp) : 0.0;
        vec3 blade = mix(uBase, uTip, clamp(vUp * vUp * (1.0 + vPatch * uPatch * 0.45), 0.0, 1.0));
        diffuseColor.rgb = mix(blade, petal, bloom) * mix(0.82, 1.15, vVariation) * mix(0.55, 1.0, vUp);
        diffuseColor.rgb *= (1.0 + vPatch * uPatch * 0.16) * (1.0 + uSheen * vGust * vUp * 0.22);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += petal * bloom * uGlow + texture2D(uLight, vField).rgb * diffuseColor.rgb * uLightStrength;')
      // Both faces of a blade take the light of the ground they stand on.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
  }
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  return { mesh, uniforms }
}
