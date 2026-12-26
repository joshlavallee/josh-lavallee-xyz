import { BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector3 } from 'three'
import { createRandom } from '../../core/math'

const BOX = [30, 11, 30] as const

/**
 * Whatever the air carries in a biome: seeds, chaff, spores, petals or embers. One set of points that
 * wraps round the camera, so it is everywhere while only a boxful is drawn.
 */
export function createWeather(count: number) {
  const random = createRandom(88)
  const places = new Float32Array(count * 3).map((_, index) => random() * BOX[index % 3])
  const seeds = new Float32Array(count).map(() => random())
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(places, 3))
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1))
  const uniforms = {
    uTime: { value: 0 }, uCenter: { value: new Vector3() }, uDrift: { value: new Vector3() }, uSway: { value: 0.5 }, uSize: { value: 0.05 },
    uAmount: { value: 0.5 }, uGlow: { value: 0 }, uPetal: { value: 0 }, uScale: { value: 800 }, uLight: { value: 1 },
    uColorA: { value: new Color() }, uColorB: { value: new Color() },
  }
  const points = new Points(geometry, new ShaderMaterial({
    // Premultiplied, so one material can go from matte flecks to pure light.
    transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uSway, uSize, uAmount, uScale, uPetal;
      uniform vec3 uCenter, uDrift;
      varying float vSeed;
      varying float vFade;
      varying float vSpin;
      const vec3 BOX = vec3(${BOX.map((side) => side.toFixed(1)).join(', ')});
      void main() {
        vSeed = aSeed;
        vec3 place = position + uDrift * uTime * (0.6 + aSeed * 0.8);
        place.x += sin(uTime * (0.5 + aSeed) + aSeed * 40.0) * uSway;
        place.z += cos(uTime * (0.4 + aSeed * 0.7) + aSeed * 70.0) * uSway;
        place.y += sin(uTime * (0.7 + aSeed * 0.5) + aSeed * 90.0) * uSway * 0.4;
        place = mod(place - uCenter + BOX * 0.5, BOX) - BOX * 0.5 + uCenter;
        vec3 edge = 1.0 - smoothstep(BOX * 0.36, BOX * 0.5, abs(place - uCenter));
        vec4 viewPosition = modelViewMatrix * vec4(place, 1.0);
        vFade = edge.x * edge.y * edge.z * smoothstep(1.5, 4.5, -viewPosition.z) * step(aSeed, uAmount);
        vSpin = uTime * (1.5 + aSeed * 3.0) + aSeed * 60.0;
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = min(uSize * (0.6 + aSeed * 0.8) * mix(1.0, 1.5, uPetal) * uScale / max(-viewPosition.z, 0.5), uScale * 0.03);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uGlow, uPetal, uLight;
      uniform vec3 uColorA, uColorB;
      varying float vSeed;
      varying float vFade;
      varying float vSpin;
      void main() {
        vec2 offset = gl_PointCoord - 0.5;
        // A petal is a thin oval that turns and flips as it falls.
        vec2 turned = vec2(offset.x * cos(vSpin) - offset.y * sin(vSpin), offset.x * sin(vSpin) + offset.y * cos(vSpin));
        turned.y /= mix(1.0, 0.25 + 0.75 * abs(sin(vSpin * 0.7)), uPetal);
        float reach = length(mix(offset, turned * vec2(1.0, 0.62), uPetal));
        float shape = mix(1.0 - smoothstep(0.0, 0.5, reach), 1.0 - smoothstep(0.3, 0.42, reach), max(uPetal, 1.0 - uGlow));
        float alpha = shape * vFade * mix(0.8, 1.0, uGlow);
        vec3 color = mix(uColorA, uColorB, fract(vSeed * 7.3)) * mix(uLight, 1.15, uGlow);
        gl_FragColor = vec4(color * alpha, alpha * (1.0 - uGlow));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  points.frustumCulled = false
  return { points, uniforms }
}
