import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial } from 'three'
import { createRandom } from '../../core/math'

/** Pollen by day, fireflies by night. Move the points with the camera. */
export function createMotes(count: number, spread = 34) {
  const random = createRandom(55)
  const places = new Float32Array(count * 3).map((_, index) => (index % 3 === 1 ? random() * 2.6 + 0.2 : (random() - 0.5) * spread))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(places, 3))
  const motes = new Points(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uColor: { value: new Color() }, uSize: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uNight, uSize;
      varying float vGlow;
      void main() {
        float seed = fract(position.x * 3.7 + position.z * 1.3);
        vec3 place = position + vec3(sin(uTime * 0.5 + seed * 40.0), sin(uTime * 0.8 + seed * 70.0) * 0.4, cos(uTime * 0.4 + seed * 90.0));
        vGlow = mix(0.22, pow(0.5 + 0.5 * sin(uTime * (1.0 + seed) + seed * 50.0), 3.0), uNight);
        vec4 viewPosition = modelViewMatrix * vec4(place, 1.0);
        vGlow *= smoothstep(1.5, 4.5, -viewPosition.z);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = uSize * mix(0.03, 0.085, uNight) / max(-viewPosition.z, 0.5);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vGlow;
      void main() {
        float glow = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(uColor * glow * glow * vGlow, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  motes.frustumCulled = false
  return motes
}
