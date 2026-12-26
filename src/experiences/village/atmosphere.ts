import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Mesh, Points, RepeatWrapping, ShaderMaterial, Vector3 } from 'three'
import { createRandom } from '../../core/math'

type GroundAt = (x: number, z: number) => number

/** Where sunlight finds a gap in the canopy: x, z, width and length. */
const SHAFTS: readonly (readonly [number, number, number, number])[] = [
  [-6, -40, 2.8, 34], [4.5, -41, 2, 32], [10, -35, 3.2, 34], [-11, -44, 2.2, 30], [2, -13, 2.4, 28], [-3.5, -17.5, 1.6, 26],
  [-13, -28, 2.6, 30], [-4, 7, 2, 24], [6, 17, 1.8, 24], [-3, 40, 2, 24], [5, 30, 1.7, 24], [-21, 15, 2.4, 26], [-25, 30, 2, 24],
  [21, 27, 2.2, 24], [-25, -17, 2, 26], [37, 11, 2, 24], [-38, 2, 2.2, 26], [-14, -4, 1.8, 24],
]

/** Shafts of light slanting down through the leaves. Each is one card that turns about its own length to face the camera. */
export function createBeams(groundAt: GroundAt, towardsLight: Vector3) {
  const positions: number[] = []
  const corners: number[] = []
  const shapes: number[] = []
  const indices: number[] = []
  SHAFTS.forEach(([x, z, width, length], shaft) => {
    for (const [side, along] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      positions.push(x, groundAt(x, z) - 0.3, z)
      corners.push(side, along)
      shapes.push(width, length, shaft * 1.7)
    }
    indices.push(shaft * 4, shaft * 4 + 1, shaft * 4 + 2, shaft * 4, shaft * 4 + 2, shaft * 4 + 3)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('aCorner', new BufferAttribute(new Float32Array(corners), 2))
  geometry.setAttribute('aShape', new BufferAttribute(new Float32Array(shapes), 3))
  geometry.setIndex(indices)
  const mesh = new Mesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    uniforms: { uColor: { value: new Color('#fff1b8') }, uStrength: { value: 0.1 }, uTime: { value: 0 }, uCalm: { value: 0 }, uAxis: { value: towardsLight.clone() } },
    vertexShader: /* glsl */ `
      attribute vec2 aCorner;
      attribute vec3 aShape;
      uniform vec3 uAxis;
      uniform float uCalm;
      varying vec2 vCard;
      varying float vNear;
      varying float vPhase;
      void main() {
        vec3 spine = position + uAxis * aCorner.y * aShape.y;
        vec3 across = normalize(cross(uAxis, cameraPosition - spine));
        vec4 seen = viewMatrix * vec4(spine + across * aCorner.x * aShape.x * mix(1.0, 0.7, aCorner.y), 1.0);
        vCard = aCorner;
        vPhase = aShape.z;
        vNear = smoothstep(1.5, 9.0, -seen.z);
        gl_Position = projectionMatrix * seen;
        // Behind the title, on the left of a wide screen, the shafts all but fade out so the words read easily.
        vNear *= 1.0 - uCalm * 0.85 * (1.0 - smoothstep(-0.35, 0.3, gl_Position.x / gl_Position.w));
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength, uTime;
      varying vec2 vCard;
      varying float vNear;
      varying float vPhase;
      void main() {
        float across = 1.0 - abs(vCard.x);
        // A few brighter streaks inside each shaft, slowly shifting as the leaves above move.
        float streaks = 0.62 + 0.38 * sin(vCard.x * 7.0 + vPhase + sin(uTime * 0.23 + vPhase) * 1.4) * sin(vCard.x * 17.0 - vPhase * 2.0 + uTime * 0.17);
        float glow = across * across * (3.0 - 2.0 * across) * streaks;
        glow *= smoothstep(0.0, 0.05, vCard.y) * (1.0 - smoothstep(0.25, 1.0, vCard.y));
        glow *= 0.8 + 0.2 * sin(uTime * 0.4 + vPhase * 3.0);
        gl_FragColor = vec4(uColor * glow * uStrength * vNear, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  return mesh
}

const FALL_HEIGHT = 15

/** A patch of mist: where it hangs, how wide it is and how far it climbs before it thins away. */
export interface Mist { x: number; y: number; z: number; size: number; rise: number }

/**
 * Leaves spinning down from the canopy and smoke curling from the chimneys: every one a single
 * point moved by the GPU, so the whole lot is one draw call and no work each frame.
 */
export function createDrifters(groundAt: GroundAt, chimneys: readonly Vector3[], leafCount: number, mists: readonly Mist[]) {
  const random = createRandom(88)
  const puffs = 7
  const count = leafCount + chimneys.length * puffs + mists.length
  const positions = new Float32Array(count * 3)
  const seeds = new Float32Array(count * 4) // phase, pace, size, kind (0 leaf, 1 smoke, 2 or more mist: the fraction is how far it rises)
  for (let leaf = 0; leaf < leafCount; leaf++) {
    const angle = random() * Math.PI * 2
    const reach = Math.sqrt(random()) * 54
    const x = Math.cos(angle) * reach
    const z = Math.sin(angle) * reach
    positions.set([x, groundAt(x, z), z], leaf * 3)
    seeds.set([random(), 0.05 + random() * 0.045, 0.2 + random() * 0.14, 0], leaf * 4)
  }
  chimneys.forEach((chimney, chimneyIndex) => {
    for (let puff = 0; puff < puffs; puff++) {
      const index = leafCount + chimneyIndex * puffs + puff
      positions.set([chimney.x, chimney.y, chimney.z], index * 3)
      seeds.set([(puff + random() * 0.4) / puffs, 0.085 + random() * 0.02, 1, 1], index * 4)
    }
  })
  mists.forEach((mist, mistIndex) => {
    const index = leafCount + chimneys.length * puffs + mistIndex
    positions.set([mist.x, mist.y, mist.z], index * 3)
    seeds.set([random(), 0.03 + random() * 0.03, mist.size, 2 + Math.min(mist.rise / 4, 0.9)], index * 4)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 4))
  const drifters = new Points(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uSize: { value: 800 }, uLeaves: { value: 1 }, uSmoke: { value: new Color('#e3e6e4') }, uSmokeNight: { value: new Color('#3d4f6b') } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uSize, uNight, uLeaves;
      varying float vKind;
      varying float vFade;
      varying float vSpin;
      varying vec3 vTint;
      void main() {
        float life = fract(uTime * aSeed.y + aSeed.x);
        vKind = aSeed.w;
        vec3 place = position;
        float size = aSeed.z;
        if (vKind < 0.5) {
          float seed = aSeed.x * 61.0;
          place.y += (1.0 - life) * ${FALL_HEIGHT.toFixed(1)};
          place.xz += vec2(sin(uTime * 0.9 + seed) + life * 3.0, cos(uTime * 0.7 + seed * 1.7)) * 0.9;
          vSpin = uTime * (1.2 + aSeed.x * 2.0) + seed;
          vFade = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.93, 1.0, life)) * uLeaves;
          size *= 0.65 + 0.35 * abs(sin(vSpin * 1.3)); // a tumbling leaf shows its edge now and then
          vTint = mix(vec3(0.62, 0.72, 0.2), vec3(0.93, 0.6, 0.16), fract(seed * 0.37)) * mix(1.0, 0.3, uNight);
        } else if (vKind > 1.5) {
          // Mist: a soft cloud that swells, wanders a little and thins away.
          float seed = aSeed.x * 53.0;
          float rise = fract(vKind) * 4.0;
          place += vec3(sin(seed + uTime * 0.11) * 0.25 * size, life * rise, cos(seed * 1.7 + uTime * 0.09) * 0.25 * size);
          size *= 0.7 + 0.5 * life;
          vSpin = 0.0;
          vFade = sin(life * 3.14159) * (rise > 1.0 ? 0.3 : 0.16);
          vTint = vec3(1.0);
        } else {
          float seed = aSeed.x * 37.0;
          place += vec3(sin(seed + life * 4.0) * 0.35 * life + life * life * 2.2, life * 4.6, cos(seed * 1.3 + life * 3.0) * 0.35 * life + life * life * 0.9);
          size = mix(0.5, 2.5, life);
          vSpin = 0.0;
          vFade = smoothstep(0.0, 0.12, life) * (1.0 - life) * 0.5;
          vTint = vec3(1.0);
        }
        vec4 seen = modelViewMatrix * vec4(place, 1.0);
        gl_Position = projectionMatrix * seen;
        // Nothing drifts right past the lens: close leaves fade away rather than fill the view.
        if (vKind < 0.5) vFade *= smoothstep(2.5, 6.0, -seen.z);
        if (vKind > 1.5) vFade *= smoothstep(3.0, 9.0, -seen.z);
        gl_PointSize = min(uSize * size / max(-seen.z, 0.5), 480.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      uniform vec3 uSmoke, uSmokeNight;
      varying float vKind;
      varying float vFade;
      varying float vSpin;
      varying vec3 vTint;
      void main() {
        vec2 at = gl_PointCoord - 0.5;
        if (vKind < 0.5) {
          vec2 turned = vec2(at.x * cos(vSpin) - at.y * sin(vSpin), at.x * sin(vSpin) + at.y * cos(vSpin));
          float leaf = length(turned * vec2(2.1, 4.6));
          if (leaf > 1.0 || vFade < 0.01) discard;
          gl_FragColor = vec4(vTint * (0.8 + 0.3 * smoothstep(0.0, 0.2, turned.y + 0.1)), vFade);
        } else {
          float puff = 1.0 - smoothstep(vKind > 1.5 ? 0.0 : 0.1, 0.5, length(at));
          gl_FragColor = vec4(mix(vKind > 1.5 ? vec3(0.95, 0.98, 0.96) : uSmoke, uSmokeNight, uNight), puff * vFade);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  drifters.frustumCulled = false
  drifters.renderOrder = 2
  return drifters
}

/** Paints two rows of far-off trunks and crowns: the pale row is the further one. */
function paintTreeline() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 512
  const context = canvas.getContext('2d')!
  const random = createRandom(12)
  const { width, height } = canvas
  for (const [row, trees, tone] of [[0, 30, 150], [1, 17, 70]] as const) {
    context.fillStyle = `rgb(${tone},${tone},${tone})`
    for (let tree = 0; tree < trees; tree++) {
      const middle = ((tree + random() * 0.7) / trees) * width
      const girth = (row ? 30 : 15) * (0.6 + random() * 0.9)
      // Drawn twice, a whole sheet apart, so the picture joins up where it wraps round.
      for (const x of [middle, middle - width]) {
        context.beginPath()
        context.moveTo(x - girth * 1.9, height)
        context.quadraticCurveTo(x - girth * 0.5, height * 0.82, x - girth * 0.42, 0)
        context.lineTo(x + girth * 0.42, 0)
        context.quadraticCurveTo(x + girth * 0.5, height * 0.82, x + girth * 1.9, height)
        context.fill()
      }
      // Boughs and hanging crowns across the top.
      const crowns = 7 + Math.floor(random() * 5)
      for (let crown = 0; crown < crowns; crown++) {
        const offset = (random() - 0.5) * width * 0.11
        const drop = random() * random() * height * (row ? 0.42 : 0.55)
        const radius = 24 + random() * 46
        for (const x of [middle, middle - width]) {
          context.beginPath()
          context.ellipse(x + offset, drop, radius * 1.4, radius, 0, 0, Math.PI * 2)
          context.fill()
        }
      }
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  return texture
}

/** The forest going on beyond the village: a painted ring of trunks that melts into the haze. */
export function createBackdrop() {
  const uniforms = { uTreeline: { value: paintTreeline() }, uHaze: { value: new Color() }, uDeep: { value: new Color() } }
  const mesh = new Mesh(new CylinderGeometry(98, 98, 84, 64, 1, true).translate(0, 34, 0).scale(1, 1.4, 1), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, uniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uTreeline;
      uniform vec3 uHaze, uDeep;
      varying vec2 vUv;
      void main() {
        vec4 trees = texture2D(uTreeline, vec2(vUv.x * 3.0, vUv.y));
        float depth = (1.0 - trees.r) * mix(0.35, 1.0, smoothstep(0.0, 0.7, vUv.y)); // mist gathers near the ground
        gl_FragColor = vec4(mix(uHaze, uDeep, depth * 0.55), trees.a * smoothstep(0.0, 0.12, vUv.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = -1.5
  return { mesh, uniforms }
}
