import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three'
import { createRandom } from '../../core/math'

/** Real point stars: far cheaper than computing a sky for every pixel, and sharp at any size. */
export function createStars(count: number) {
  const random = createRandom(42)
  const positions = new Float32Array(count * 3)
  const details = new Float32Array(count * 3) // size, twinkle phase, warmth
  for (let index = 0; index < count; index++) {
    const y = random() * 2 - 1
    const angle = random() * Math.PI * 2
    const ring = Math.sqrt(1 - y * y)
    positions.set([Math.cos(angle) * ring * 60, y * 60, Math.sin(angle) * ring * 60], index * 3)
    details.set([0.8 + random() ** 9 * 2.6, random() * 6.28, random()], index * 3)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aDetail', new BufferAttribute(details, 3))
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uRed: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aDetail;
      uniform float uTime, uPixelRatio, uRed;
      varying vec3 vColor;
      void main() {
        float twinkle = 0.8 + 0.2 * sin(uTime * (0.5 + aDetail.z) + aDetail.y);
        vec3 tint = mix(vec3(0.65, 0.8, 1.0), vec3(1.0, 0.78, 0.55), aDetail.z);
        vColor = mix(tint, vec3(1.0, 0.35, 0.2), uRed * 0.8) * twinkle * min(aDetail.x, 1.6) * 0.6;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aDetail.x * 1.5 * uPixelRatio;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float glow = 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vColor * glow, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  return { points: new Points(geometry, material), uniforms: material.uniforms }
}
