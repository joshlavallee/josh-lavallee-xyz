import { AdditiveBlending, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { clamp, createRandom, smoothstep } from '../../core/math'
import { toScene } from './hull-shape'

/** Where motes are born, far off in front of the planet, and where their journey ends, just behind the viewer. */
export const SWARM_FAR = -86
export const SWARM_NEAR = 9.6
const SWARM_SPAN = SWARM_NEAR - SWARM_FAR
/** Seconds for the swarm to bloom out of the planet when infrared is switched on. */
export const REVEAL_SECONDS = 2.2
/** How much of the journey the leading edge of the bloom is spread over. */
const REVEAL_EDGE = 0.2
const STREAMS = 7
/** Motes cover the far distance quickly and slow as they near the ship, so more of them are close enough to be seen as more than pinpricks. */
const APPROACH = 0.6
/** Motes no larger than this, in metres, are dust. */
export const DUST_SIZE = 0.005

export const swarmSize = (isHigh: boolean) => (isHigh ? 18000 : 9000)

/**
 * Lays out the swarm. Every mote gets a lane (where it sits across the view, in units of the view's
 * half-width and half-height), a place along its journey, a pace in metres a second, and traits: size
 * in metres, tint, a phase for its wandering, and heat. Most motes ride one of a few long, loose
 * streams, and some of those bunch into clumps along the way, so the field has bands and knots in it
 * and is never an even snowfall.
 */
export function scatterMotes(count: number, random: () => number) {
  const lanes = new Float32Array(count * 4)
  const traits = new Float32Array(count * 4)
  const bell = () => (random() + random() + random()) * (2 / 3) - 1
  const streams = Array.from({ length: STREAMS }, () => {
    const angle = (random() - 0.5) * 1.5
    return {
      x: (random() * 2 - 1) * 0.75, y: (random() * 2 - 1) * 0.75,
      alongX: Math.cos(angle), alongY: Math.sin(angle),
      length: 0.5 + random() * 0.7, width: 0.05 + random() * 0.09,
      knot: random(), share: 0.5 + random(),
    }
  })
  const totalShare = streams.reduce((sum, stream) => sum + stream.share, 0)
  for (let mote = 0; mote < count; mote++) {
    const at = mote * 4
    let phase = random()
    if (random() < 0.62) {
      let pick = random() * totalShare
      const stream = streams.find((candidate) => (pick -= candidate.share) <= 0) ?? streams[0]
      const along = bell() * stream.length
      const across = bell() * stream.width * (1 + Math.abs(along))
      lanes[at] = stream.x + stream.alongX * along - stream.alongY * across
      lanes[at + 1] = stream.y + stream.alongY * along + stream.alongX * across
      // Half of a stream's motes travel together in a knot.
      if (random() < 0.5) phase = (stream.knot + bell() * 0.07 + 1) % 1
    } else {
      lanes[at] = (random() * 2 - 1) * 1.15
      lanes[at + 1] = (random() * 2 - 1) * 1.15
    }
    lanes[at + 2] = phase
    lanes[at + 3] = 0.3 + random() * random() * 1.1
    // Half are dust, too fine ever to be more than a pinprick; of the rest a few are several times the size.
    traits[at] = random() < 0.5 ? DUST_SIZE * (0.6 + 0.4 * random()) : 0.008 + 0.05 * random() ** 3
    traits[at + 1] = random()
    traits[at + 2] = random()
    traits[at + 3] = random()
  }
  return { lanes, traits }
}

/** How far along its journey a mote is, from 0 at its birth far away to 1 behind the viewer. The shader does the same sum. */
export function moteJourney(phase: number, pace: number, time: number) {
  const journey = (phase + (time * pace) / SWARM_SPAN) % 1
  return journey < 0 ? journey + 1 : journey
}

/** How far away a mote is at a point in its journey: 1 at its birth, 0 behind the viewer. The shader does the same sum. */
export function moteDistance(journey: number) {
  return 1 - journey ** APPROACH
}

/**
 * How visible a mote is while the swarm is being revealed: the bloom starts at the planet and its
 * leading edge sweeps towards the viewer, so far motes show first. The shader does the same sum.
 */
export function revealAt(reveal: number, journey: number) {
  return smoothstep(0, REVEAL_EDGE, reveal * (1 + REVEAL_EDGE) - journey)
}

/** Steps the reveal: it grows while infrared is on and drops away faster when it is switched off. */
export function stepReveal(reveal: number, isOn: boolean, delta: number) {
  return clamp(reveal + (isOn ? delta / REVEAL_SECONDS : -delta / 0.9), 0, 1)
}

/**
 * The planet's particles, seen only in infrared: glowing motes that leave the planet and drift slowly
 * towards the ship and past the viewer. Nothing is simulated. Each mote's place is worked out in the
 * shader from the time and its own numbers, so the whole swarm is one draw call and costs the same
 * however long it has been running. Depth does the rest: far motes are pinpricks, near ones are large
 * soft discs, out of focus, and the ship and astronaut hide whatever passes behind them.
 */
export function createSwarm(isHigh: boolean) {
  const count = swarmSize(isHigh)
  const { lanes, traits } = scatterMotes(count, createRandom(4127))
  const geometry = new InstancedBufferGeometry()
  const quad = new PlaneGeometry(2, 2)
  geometry.setAttribute('position', quad.getAttribute('position'))
  geometry.setIndex(quad.getIndex())
  geometry.setAttribute('aLane', new InstancedBufferAttribute(lanes, 4))
  geometry.setAttribute('aTrait', new InstancedBufferAttribute(traits, 4))
  geometry.instanceCount = count
  const hullNear = toScene(new Vector3(), 0, 0, 0.5)
  const hullFar = toScene(new Vector3(), 0, 0, -22)
  const uniforms = {
    uTime: { value: 0 }, uReveal: { value: 0 }, uAmount: { value: 0 }, uScale: { value: 1000 }, uPixelRatio: { value: 1 },
    uMaxSize: { value: isHigh ? 40 : 26 }, uAspect: { value: 1.78 }, uViewport: { value: new Vector2(1440, 810) },
    uExplorer: { value: new Vector3() }, uHullNear: { value: hullNear }, uHullFar: { value: hullFar },
    uPin: { value: new Color('#ffe1dc') }, uCoral: { value: new Color('#ff6a55') }, uSalmon: { value: new Color('#ffb0a0') },
    uDisc: { value: new Color('#ff7466') }, uHot: { value: new Color('#fff1ec') },
  }
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, uniforms,
    defines: { FAR: SWARM_FAR.toFixed(1), NEAR: SWARM_NEAR.toFixed(1), SPAN: SWARM_SPAN.toFixed(1), REVEAL_EDGE: REVEAL_EDGE.toFixed(2), APPROACH: APPROACH.toFixed(2), DUST_SIZE: DUST_SIZE.toFixed(4) },
    vertexShader: /* glsl */ `
      attribute vec4 aLane, aTrait;
      uniform float uTime, uReveal, uAmount, uScale, uPixelRatio, uMaxSize, uAspect;
      uniform vec2 uViewport;
      uniform vec3 uExplorer, uHullNear, uHullFar, uPin, uCoral, uSalmon, uDisc, uHot;
      varying vec2 vCorner;
      varying vec3 vColor;
      varying float vBlur, vSeed;

      // Pushes a point out of a ball round a centre, bending its path smoothly round the outside.
      vec3 around(vec3 place, vec3 centre, float radius) {
        vec3 away = place - centre;
        float span = max(length(away), 1e-4);
        return centre + away * (sqrt(span * span + radius * radius) / span);
      }

      void main() {
        float journey = fract(aLane.z + uTime * aLane.w / SPAN);
        float distant = 1.0 - pow(journey, APPROACH);
        float turn = aTrait.z * 6.2832;
        // Lanes fan out with distance, so the swarm fills the view at every depth and closes in on the ship.
        float bloom = mix(0.5, 1.0, 1.0 - (1.0 - uReveal) * (1.0 - uReveal));
        vec2 nearSpread = vec2(3.6 * max(uAspect, 0.6) + 1.2, 4.6);
        vec2 farSpread = vec2(45.0 * max(uAspect, 0.5), 45.0);
        // Each mote wanders about its lane in long slow curls, and whole streams lean as they come.
        vec2 wander = vec2(sin(journey * 9.0 + turn + uTime * 0.05), cos(journey * 7.0 + turn * 1.7 - uTime * 0.04)) * 0.04
          + vec2(sin(journey * 23.0 + turn * 2.3), cos(journey * 19.0 + turn)) * 0.013
          + vec2(0.16, -0.07) * (distant - 0.5) * sin(aLane.y * 3.0 + 1.0);
        vec3 place = vec3((aLane.xy + wander) * mix(nearSpread, farSpread, distant) * bloom, mix(NEAR, FAR, distant));

        // Round the hull and the astronaut the stream parts and closes again.
        vec3 axis = uHullFar - uHullNear;
        float along = clamp(dot(place - uHullNear, axis) / dot(axis, axis), 0.0, 1.0);
        place = around(place, uHullNear + axis * along, mix(2.5, 0.9, along));
        place = around(place, uExplorer, 0.8);

        vec4 viewPlace = viewMatrix * vec4(place, 1.0);
        float depth = max(-viewPlace.z, 0.05);
        // Its true size, plus the blur of a lens focused on the ship: little far off, a great deal up close.
        float focus = 1.0 / depth - 1.0 / 13.0;
        float isHot = step(0.9, aTrait.w);
        float isDust = step(aTrait.x, DUST_SIZE);
        // Dust and white-hot motes stay small however close they come.
        float blurSize = uScale * 0.085 * (focus > 0.0 ? focus : -focus * 0.3) * mix(1.0, 0.1, isDust) * mix(1.0, 0.35, isHot);
        float trueSize = 2.0 * aTrait.x * uScale / depth + blurSize;
        float smallest = 1.7 * uPixelRatio;
        float size = clamp(trueSize, smallest, uMaxSize * uPixelRatio);
        float across = size / uPixelRatio;
        vBlur = smoothstep(4.0, 18.0, blurSize / uPixelRatio);

        vec3 color = mix(uPin, mix(uCoral, uSalmon, aTrait.y), smoothstep(1.8, 4.5, across));
        color = mix(color, mix(uDisc, uSalmon, aTrait.y * 0.6), smoothstep(9.0, 26.0, across));
        color = mix(color, uHot, isHot * 0.82);

        // Too small to draw at its true size, it dims instead. Large discs are translucent.
        float strength = clamp(trueSize / smallest, 0.6, 1.0) * 1.5;
        strength *= mix(1.0, 0.17 + 0.12 * aTrait.y, vBlur) * (1.0 + isHot * 0.6) * mix(1.0, 0.8, isDust);
        strength *= 0.8 + 0.2 * sin(uTime * (0.25 + aTrait.w * 0.5) + turn * 5.0);
        // No popping: in from nothing far away, out to nothing before the lens.
        strength *= smoothstep(0.0, 0.04, journey) * smoothstep(0.75, 1.9, depth);
        float front = uReveal * (1.0 + REVEAL_EDGE) - journey;
        strength *= smoothstep(0.0, REVEAL_EDGE, front) * (1.0 + 1.4 * (1.0 - smoothstep(0.0, REVEAL_EDGE * 2.0, front)) * (1.0 - uReveal));
        strength *= uAmount;
        vColor = color * strength;

        vCorner = position.xy;
        vSeed = aTrait.z * 6.2832;
        gl_Position = projectionMatrix * viewPlace;
        gl_Position.xy += position.xy * (size / uViewport) * gl_Position.w;
        if (strength < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vCorner;
      varying vec3 vColor;
      varying float vBlur, vSeed;
      void main() {
        // Out of focus, no two discs are quite alike: a little lopsided, and brighter on one side.
        float angle = atan(vCorner.y, vCorner.x);
        float lumpy = 1.0 + vBlur * (0.035 * sin(angle * 2.0 + vSeed) + 0.02 * sin(angle * 3.0 - vSeed * 2.0) + 0.04);
        float span = length(vCorner) * lumpy;
        float shade = 0.8 + 0.35 * dot(vCorner, vec2(cos(vSeed), sin(vSeed)));
        // A sharp mote is a bright core with a soft skirt; one out of focus is a flat disc with a faintly brighter rim.
        float point = pow(max(1.0 - span, 0.0), 1.6);
        float disc = (1.0 - smoothstep(0.55, 1.0, span)) * (0.8 + 0.25 * smoothstep(0.3, 0.65, span)) * shade;
        gl_FragColor = vec4(vColor * mix(point, disc, vBlur), 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  quad.dispose()
  let reveal = 0
  let time = 0

  return {
    mesh, count,
    /**
     * `amount` is how far the view has turned to infrared and `isOn` whether it is heading there.
     * With `isStill` the motes are all present at once and barely move.
     */
    update(delta: number, amount: number, isOn: boolean, isStill: boolean, explorer: Vector3) {
      time += delta * (isStill ? 0.03 : 1)
      reveal = isStill ? (isOn ? 1 : 0) : stepReveal(reveal, isOn, delta)
      mesh.visible = amount > 0.001
      uniforms.uTime.value = time
      uniforms.uReveal.value = reveal
      uniforms.uAmount.value = amount
      uniforms.uExplorer.value.copy(explorer)
    },
    /** Sizes are in screen pixels, so the swarm must know the window. Cheap enough to call every frame. */
    fit(width: number, height: number, pixelRatio: number, camera: PerspectiveCamera) {
      uniforms.uViewport.value.set(width * pixelRatio, height * pixelRatio)
      uniforms.uPixelRatio.value = pixelRatio * clamp(height / 810, 0.75, 1.6)
      uniforms.uScale.value = (height * pixelRatio) / (2 * Math.tan((camera.fov * Math.PI) / 360))
      uniforms.uAspect.value = width / height
    },
  }
}
