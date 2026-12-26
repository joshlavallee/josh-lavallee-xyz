import { CircleGeometry, Color, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, Vector4 } from 'three'
import type { Terrain } from '../fetch/terrain'
import { POND, POND_LEVEL, WATERFALL } from './layout'

export const WATER_LEVEL = POND_LEVEL - 0.28

/** Still water that mirrors the trees, with foam along the shore and rings that spread from anyone wading. */
export function createPond(terrain: Terrain) {
  const uniforms = UniformsUtils.merge([UniformsLib.fog, {
    uTime: { value: 0 }, uNight: { value: 0 }, uShallow: { value: new Color('#7fd0b0') }, uDeep: { value: new Color('#1b5d70') }, uSky: { value: new Color('#dcefc8') },
    uWaders: { value: [new Vector4(), new Vector4()] }, uSun: { value: new Vector3(0, 1, 0) }, uHeights: { value: null },
  }])
  uniforms.uHeights.value = terrain.heightTexture // merging copies textures, and this one must stay shared
  const mesh = new Mesh(new CircleGeometry(POND.radius + 0.6, 64).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms, transparent: true, fog: true, depthWrite: false,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorld;
      varying float vEdge;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vEdge = length(position.xz) / ${(POND.radius + 0.6).toFixed(2)};
        vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float uTime, uNight;
      uniform vec3 uShallow, uDeep, uSky, uSun;
      uniform vec4 uWaders[2];
      uniform sampler2D uHeights;
      varying vec3 vWorld;
      varying float vEdge;
      float waves(vec2 at) {
        float height = sin(at.x * 2.1 + uTime * 0.9) * 0.5 + sin(at.y * 2.7 - uTime * 0.7 + at.x) * 0.4 + sin((at.x + at.y) * 5.3 + uTime * 1.7) * 0.18;
        for (int index = 0; index < 2; index++) {
          float gap = length(at - uWaders[index].xy);
          height += sin(gap * 9.0 - uTime * 9.0) * exp(-gap * 1.4) * 2.2 * uWaders[index].z;
        }
        return height;
      }
      void main() {
        vec2 at = vWorld.xz;
        float here = waves(at);
        vec3 normal = normalize(vec3(here - waves(at + vec2(0.06, 0.0)), 1.1, here - waves(at + vec2(0.0, 0.06))));
        vec3 toCamera = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(dot(normal, toCamera), 0.0), 3.0);
        float bed = texture2D(uHeights, ((at / ${terrain.size.toFixed(1)} + 0.5) * ${terrain.cells.toFixed(1)} + 0.5) / ${(terrain.cells + 1).toFixed(1)}).r;
        float depth = vWorld.y - bed;
        float deep = smoothstep(0.0, 0.85, depth);
        vec3 color = mix(uShallow, uDeep, deep) * mix(1.0, 0.22, uNight);

        // The forest and the sky above it, mirrored and wobbling with the ripples.
        vec3 mirrored = reflect(-toCamera, normalize(mix(vec3(0.0, 1.0, 0.0), normal, 0.35)));
        float around = atan(mirrored.z, mirrored.x);
        float treeline = 0.42 + 0.1 * sin(around * 7.0) + 0.06 * sin(around * 19.0 + 1.0);
        vec3 forest = mix(vec3(0.07, 0.17, 0.07), vec3(0.14, 0.3, 0.1), smoothstep(0.0, treeline, mirrored.y)) * mix(1.0, 0.12, uNight);
        vec3 above = mix(uSky, mix(vec3(0.75, 0.9, 1.0), vec3(0.03, 0.06, 0.14), uNight), smoothstep(treeline, 1.0, mirrored.y));
        color = mix(color, mix(forest, above, smoothstep(treeline - 0.03, treeline + 0.03, mirrored.y)), 0.22 + fresnel * 0.6);

        float caustic = pow(0.5 + 0.5 * sin(at.x * 4.0 + here * 1.8), 6.0) * pow(0.5 + 0.5 * sin(at.y * 4.4 - here * 1.6), 4.0);
        color += uSky * caustic * 0.25 * (1.0 - deep * 0.6) * mix(1.0, 0.4, uNight);
        color += mix(vec3(1.0, 0.95, 0.8), vec3(0.7, 0.82, 1.0), uNight) * pow(max(dot(reflect(-toCamera, normal), uSun), 0.0), 90.0) * mix(1.6, 0.9, uNight);

        // Foam: a bright line lapping at the shore, and a fainter one drifting out from it.
        // Where the waterfall lands: churned white, with rings running out from it.
        float fromFall = length(at - vec2(${WATERFALL.x.toFixed(2)}, ${(WATERFALL.z + 2.2).toFixed(2)}));
        float splash = exp(-fromFall * fromFall * 0.3) * (0.65 + 0.35 * sin(fromFall * 6.0 - uTime * 5.0)) + exp(-fromFall * 0.7) * 0.5 * pow(0.5 + 0.5 * sin(fromFall * 4.0 - uTime * 3.0), 6.0);
        float lap = depth + sin(uTime * 1.1 + at.x * 1.7 + at.y * 1.3) * 0.02 + here * 0.012;
        float foam = (1.0 - smoothstep(0.03, 0.075, lap)) + 0.45 * (1.0 - smoothstep(0.0, 0.03, abs(lap - 0.16 - 0.05 * sin(uTime * 0.6 + around * 3.0))));
        foam *= 0.75 + 0.25 * sin(at.x * 9.0 + at.y * 7.0 + uTime);
        foam = clamp(foam + splash, 0.0, 1.0);
        color = mix(color, vec3(0.94, 0.98, 0.95) * mix(1.0, 0.32, uNight), foam * 0.8);

        float alpha = mix(0.5, 0.93, max(deep, fresnel));
        gl_FragColor = vec4(color, max(alpha, foam * 0.8) * (1.0 - smoothstep(0.93, 1.0, vEdge)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }))
  mesh.position.set(POND.x, WATER_LEVEL, POND.z)
  mesh.renderOrder = 1
  return { mesh, uniforms: mesh.material.uniforms }
}
