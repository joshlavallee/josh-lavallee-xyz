import { BackSide, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, RedFormat, RepeatWrapping, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector3 } from 'three'
import { createRandom } from '../../core/math'

const CLOUD_TEXELS = 256

/** Soft noise that repeats at its edges, baked once so clouds cost two texture reads a pixel. */
function createCloudTexture() {
  const random = createRandom(77)
  const texels = new Uint8Array(CLOUD_TEXELS * CLOUD_TEXELS)
  const sums = new Float32Array(CLOUD_TEXELS * CLOUD_TEXELS)
  let weight = 0.5
  for (const cells of [4, 8, 16, 32, 64]) {
    const lattice = Float32Array.from({ length: cells * cells }, () => random())
    const at = (column: number, row: number) => lattice[(row % cells) * cells + (column % cells)]
    for (let row = 0; row < CLOUD_TEXELS; row++) {
      for (let column = 0; column < CLOUD_TEXELS; column++) {
        const x = (column / CLOUD_TEXELS) * cells
        const y = (row / CLOUD_TEXELS) * cells
        const cellX = Math.floor(x)
        const cellY = Math.floor(y)
        const easeX = (x - cellX) * (x - cellX) * (3 - 2 * (x - cellX))
        const easeY = (y - cellY) * (y - cellY) * (3 - 2 * (y - cellY))
        const near = at(cellX, cellY) * (1 - easeX) + at(cellX + 1, cellY) * easeX
        const far = at(cellX, cellY + 1) * (1 - easeX) + at(cellX + 1, cellY + 1) * easeX
        sums[row * CLOUD_TEXELS + column] += (near * (1 - easeY) + far * easeY) * weight
      }
    }
    weight *= 0.5
  }
  for (let index = 0; index < sums.length; index++) texels[index] = Math.min(255, Math.max(0, (sums[index] / 0.97 - 0.5) * 1.7 + 0.5) * 255)
  const texture = new DataTexture(texels, CLOUD_TEXELS, CLOUD_TEXELS, RedFormat, UnsignedByteType)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/** A sky with weather in it: drifting clouds, a sun and moon with discs, northern lights and a glow for the volcano. */
export function createBiomeSky() {
  const clouds = createCloudTexture()
  const uniforms = {
    uNight: { value: 0 }, uTime: { value: 0 }, uCloud: { value: 0.4 }, uAurora: { value: 0 }, uEmber: { value: 0 },
    uHazeDay: { value: new Color() }, uHazeNight: { value: new Color() }, uZenithDay: { value: new Color() }, uZenithNight: { value: new Color() },
    uSunGlow: { value: new Color() }, uCloudDay: { value: new Color() }, uCloudNight: { value: new Color() }, uEmberColor: { value: new Color() },
    uSun: { value: new Vector3(0, 1, 0) }, uMoon: { value: new Vector3(0, 1, 0) }, uEmberAt: { value: new Vector3(0, 0.2, -1).normalize() },
    uClouds: { value: clouds },
  }
  const mesh = new Mesh(new SphereGeometry(200, 32, 20), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: 'varying vec3 vPlace; void main() { vPlace = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uNight, uTime, uCloud, uAurora, uEmber;
      uniform vec3 uHazeDay, uHazeNight, uZenithDay, uZenithNight, uSunGlow, uCloudDay, uCloudNight, uEmberColor, uSun, uMoon, uEmberAt;
      uniform sampler2D uClouds;
      varying vec3 vPlace;
      void main() {
        vec3 direction = normalize(vPlace);
        float up = max(direction.y, 0.0);
        float rise = smoothstep(-0.02, 0.42, direction.y);
        vec3 day = mix(uHazeDay, uZenithDay, pow(rise, 0.6));
        vec3 night = mix(uHazeNight, uZenithNight, pow(rise, 0.55));

        float sun = max(dot(direction, uSun), 0.0);
        day += uSunGlow * (pow(sun, 5.0) * 0.3 + pow(sun, 48.0) * 0.55);
        day += vec3(1.0, 0.95, 0.84) * smoothstep(0.99905, 0.99955, sun) * 5.0;

        float moon = max(dot(direction, uMoon), 0.0);
        night += vec3(0.3, 0.42, 0.72) * (pow(moon, 9.0) * 0.16 + pow(moon, 160.0) * 0.5);
        vec3 across = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
        vec2 face = vec2(dot(direction, across), dot(direction, cross(across, uMoon))) * 9.0;
        float seas = texture2D(uClouds, face + 0.37).r;
        night += vec3(0.92, 0.95, 1.0) * smoothstep(0.99755, 0.99795, moon) * mix(1.5, 0.95, smoothstep(0.45, 0.6, seas));

        float turn = atan(direction.x, -direction.z);
        // Slow waves in place of a stretched texture, whose texels would show as blocks at this size.
        float veil = 0.5 + 0.28 * sin(turn + uTime * 0.021) + 0.22 * sin(turn * 4.0 - uTime * 0.033 + 1.3);
        // Curtains: a wavy lower hem, bright rays that shimmer along it, fading upwards into violet.
        float hem = 0.09 + 0.06 * sin(turn * 3.0 + veil * 3.0 + uTime * 0.05) + veil * 0.08;
        float rays = 0.6 + 0.4 * (0.5 + 0.5 * sin(turn * 38.0 + veil * 9.0 + uTime * 0.5)) * (0.55 + 0.45 * sin(turn * 87.0 - uTime * 0.31 + up * 5.0));
        float sheet = smoothstep(0.18, 0.95, 0.5 + 0.3 * sin(turn * 2.0 - uTime * 0.017 + up * 2.2) + 0.2 * sin(turn * 5.0 + uTime * 0.026 - up * 3.5 + 2.1) + 0.12 * sin(turn * 11.0 - uTime * 0.04 + up * 6.0));
        float curtain = smoothstep(hem, hem + 0.06, up) * (1.0 - smoothstep(hem, hem + 0.34 + veil * 0.2, up));
        night += mix(vec3(0.08, 0.95, 0.5), vec3(0.5, 0.28, 1.0), smoothstep(hem + 0.05, hem + 0.3, up)) * rays * sheet * curtain * 0.9 * uAurora;

        vec3 color = mix(day, night, uNight);
        float ember = max(dot(direction, uEmberAt), 0.0);
        color += uEmberColor * (pow(ember, 30.0) * 0.8 + pow(ember, 5.0) * 0.16) * uEmber;

        vec2 plane = direction.xz / (direction.y + 0.28);
        float drift = uTime * 0.0035;
        float shape = texture2D(uClouds, plane * 0.3 + vec2(drift, drift * 0.4)).r;
        float detail = texture2D(uClouds, plane * 0.95 - vec2(drift * 1.6, 0.0)).r;
        float cover = uCloud * mix(1.0, 0.72, uNight);
        float density = smoothstep(1.0 - cover, 1.25 - cover, shape * 0.74 + detail * 0.26) * smoothstep(0.0, 0.07, direction.y);
        float lit = 0.62 + 0.38 * (1.0 - density) + 0.4 * pow(sun, 3.0);
        vec3 cloudDay = uCloudDay * lit + uSunGlow * pow(sun, 8.0) * 0.5;
        vec3 cloudNight = uCloudNight * (0.55 + 0.45 * (1.0 - density) + 0.9 * pow(moon, 6.0)) + uEmberColor * uEmber * pow(ember, 3.0) * 0.5;
        vec3 cloud = mix(cloudDay, cloudNight, uNight);
        cloud = mix(mix(uHazeDay, uHazeNight, uNight), cloud, 0.45 + 0.55 * smoothstep(0.0, 0.22, direction.y));
        gl_FragColor = vec4(mix(color, cloud, density * 0.92), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = -3
  return { mesh, uniforms, dispose: () => clouds.dispose() }
}
