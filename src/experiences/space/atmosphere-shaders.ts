import { DRIFT_MODES, FIRE_ZONES, MAX_VORTICES, VIEW } from './atmosphere-flow'

const decimal = (value: number) => value.toFixed(5)

/** A single triangle that covers the whole target. */
export const passVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const shared = /* glsl */ `
precision highp float;
#define MAX_VORTICES ${MAX_VORTICES}
#define FIRE_ZONES ${FIRE_ZONES}
#define DRIFT_MODES ${DRIFT_MODES}
#define TAU 6.2831853
uniform vec2 uDomain;
uniform float uFeature;
uniform float uTime;
varying vec2 vUv;
// The patch of cloud wraps round, so distances are measured the short way.
vec2 wrapOffset(vec2 offset) { return offset - uDomain * floor(offset / uDomain + 0.5); }
`

const noise = /* glsl */ `
float hash(vec3 cell) {
  cell = fract(cell * vec3(0.1031, 0.1030, 0.0973));
  cell += dot(cell, cell.yzx + 33.33);
  return fract((cell.x + cell.y) * cell.z);
}
// Smooth noise that repeats exactly across the patch.
float tileNoise(vec2 place, vec2 cells, float slice) {
  vec2 scaled = place * cells;
  vec2 corner = floor(scaled);
  vec2 blend = fract(scaled);
  blend = blend * blend * (3.0 - 2.0 * blend);
  vec2 here = mod(corner, cells);
  vec2 next = mod(corner + 1.0, cells);
  return mix(
    mix(hash(vec3(here, slice)), hash(vec3(next.x, here.y, slice)), blend.x),
    mix(hash(vec3(here.x, next.y, slice)), hash(vec3(next, slice)), blend.x), blend.y);
}
float driftingNoise(vec2 place, float frequency, float clock) {
  vec2 cells = max(vec2(1.0), floor(uDomain * frequency / uFeature + 0.5));
  float slice = floor(clock);
  float blend = fract(clock);
  blend = blend * blend * (3.0 - 2.0 * blend);
  return mix(tileNoise(place, cells, slice), tileNoise(place, cells, slice + 1.0), blend);
}

`

/** The stirring that drives the wind: broad eddies, the vortices among them and the streams that shear them. */
export const windFragment = /* glsl */ `${shared}
uniform vec4 uVortices[MAX_VORTICES];
uniform vec4 uDrifts[DRIFT_MODES];
${noise}
// One size of eddy: the curl of a slowly changing noise, so it neither gathers the gas nor thins it.
vec2 eddies(vec2 place, float frequency, float clock, float speed) {
  vec2 cells = max(vec2(1.0), floor(uDomain * frequency / uFeature + 0.5));
  vec2 nudge = 0.4 / cells;
  float east = driftingNoise(place + vec2(nudge.x, 0.0), frequency, clock);
  float west = driftingNoise(place - vec2(nudge.x, 0.0), frequency, clock);
  float north = driftingNoise(place + vec2(0.0, nudge.y), frequency, clock);
  float south = driftingNoise(place - vec2(0.0, nudge.y), frequency, clock);
  return vec2(north - south, west - east) * speed * uFeature / 0.8;
}
void main() {
  vec2 place = vUv * uDomain;
  vec2 wind = eddies(vUv, 1.8, uTime * 0.007 + 2.0, 0.014) + eddies(vUv, 4.5, uTime * 0.012 + 7.0, 0.012);
  for (int index = 0; index < MAX_VORTICES; index++) {
    vec4 vortex = uVortices[index];
    vec2 offset = wrapOffset(place - vortex.xy);
    float radiusSquared = vortex.z * vortex.z + 1e-9;
    float distanceSquared = dot(offset, offset);
    float turning = vortex.w * (exp(-distanceSquared / radiusSquared) + 0.1 * exp(-distanceSquared / (radiusSquared * 9.0)));
    wind += vec2(-offset.y, offset.x) * turning;
  }
  for (int index = 0; index < DRIFT_MODES; index++) {
    vec4 drift = uDrifts[index];
    float slope = cos(TAU * dot(drift.xy, vUv) + drift.z) * drift.w * TAU;
    wind += slope * vec2(drift.y / uDomain.y, -drift.x / uDomain.x);
  }
  // The smaller eddies are found a little way upstream, as if the larger flow had carried them:
  // that draws them out along it, so they ride round the big ones and are sheared between them
  // instead of sitting side by side.
  vec2 carried = vUv - wind * 1.5 / uDomain;
  // Some country is stirred finely and some hardly at all, so long silky ribbons lie beside curdled cloud.
  float restless = smoothstep(0.3, 0.72, driftingNoise(vUv + 0.41, 2.4, uTime * 0.005 + 40.0));
  wind += (eddies(carried, 10.0, uTime * 0.02 + 1.0, 0.0105) + eddies(carried, 22.0, uTime * 0.035, 0.0085)) * (0.25 + 1.2 * restless);
  gl_FragColor = vec4(wind, 0.0, 1.0);
}`

/**
 * One step of a real fluid. The wind carries itself along, is nudged back towards the stirring
 * above so it never runs down, and has its small whirls tightened against the smearing of the grid.
 * What comes out still gathers and thins the gas in places; the three passes below put that right.
 */
export const flowFragment = /* glsl */ `
precision highp float;
uniform sampler2D uFlow;
uniform sampler2D uStirring;
uniform vec2 uDomain;
uniform vec2 uGrid;
uniform float uStep;
uniform float uRelax;
uniform float uConfine;
varying vec2 vUv;
float spinAt(vec2 place) {
  vec2 texel = 1.0 / uGrid;
  vec2 cell = uDomain / uGrid;
  return (texture2D(uFlow, place + vec2(texel.x, 0.0)).y - texture2D(uFlow, place - vec2(texel.x, 0.0)).y) / (2.0 * cell.x)
    - (texture2D(uFlow, place + vec2(0.0, texel.y)).x - texture2D(uFlow, place - vec2(0.0, texel.y)).x) / (2.0 * cell.y);
}
void main() {
  vec2 texel = 1.0 / uGrid;
  vec2 here = texture2D(uFlow, vUv).xy;
  vec2 halfway = texture2D(uFlow, vUv - 0.5 * uStep * here / uDomain).xy;
  vec2 carried = texture2D(uFlow, vUv - uStep * halfway / uDomain).xy;
  float spin = spinAt(vUv);
  vec2 slope = vec2(
    abs(spinAt(vUv + vec2(texel.x, 0.0))) - abs(spinAt(vUv - vec2(texel.x, 0.0))),
    abs(spinAt(vUv + vec2(0.0, texel.y))) - abs(spinAt(vUv - vec2(0.0, texel.y))));
  vec2 inward = slope / (length(slope) + 1e-6);
  carried += uConfine * (uDomain.x / uGrid.x) * vec2(inward.y, -inward.x) * spin * uStep;
  gl_FragColor = vec4(mix(carried, texture2D(uStirring, vUv).xy, uRelax), 0.0, 1.0);
}`

/** How much the wind gathers or thins the gas at each place. */
export const divergenceFragment = /* glsl */ `
precision highp float;
uniform sampler2D uFlow;
uniform vec2 uDomain;
uniform vec2 uGrid;
varying vec2 vUv;
void main() {
  vec2 texel = 1.0 / uGrid;
  vec2 cell = uDomain / uGrid;
  float gathering = (texture2D(uFlow, vUv + vec2(texel.x, 0.0)).x - texture2D(uFlow, vUv - vec2(texel.x, 0.0)).x) / (2.0 * cell.x)
    + (texture2D(uFlow, vUv + vec2(0.0, texel.y)).y - texture2D(uFlow, vUv - vec2(0.0, texel.y)).y) / (2.0 * cell.y);
  gl_FragColor = vec4(gathering, 0.0, 0.0, 1.0);
}`

/** One round of working out the pressure that would undo it. Repeated, each round from the last. */
export const pressureFragment = /* glsl */ `
precision highp float;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uDomain;
uniform vec2 uGrid;
varying vec2 vUv;
void main() {
  vec2 texel = 1.0 / uGrid;
  vec2 cellSquared = (uDomain / uGrid) * (uDomain / uGrid);
  float sides = texture2D(uPressure, vUv + vec2(texel.x, 0.0)).x + texture2D(uPressure, vUv - vec2(texel.x, 0.0)).x;
  float ends = texture2D(uPressure, vUv + vec2(0.0, texel.y)).x + texture2D(uPressure, vUv - vec2(0.0, texel.y)).x;
  float pressure = (sides * cellSquared.y + ends * cellSquared.x - texture2D(uDivergence, vUv).x * cellSquared.x * cellSquared.y) / (2.0 * (cellSquared.x + cellSquared.y));
  gl_FragColor = vec4(pressure, 0.0, 0.0, 1.0);
}`

/** The wind with that pressure taken out: it now only turns and shears, as a real fluid does. */
export const projectFragment = /* glsl */ `
precision highp float;
uniform sampler2D uFlow;
uniform sampler2D uPressure;
uniform vec2 uDomain;
uniform vec2 uGrid;
varying vec2 vUv;
void main() {
  vec2 texel = 1.0 / uGrid;
  vec2 cell = uDomain / uGrid;
  vec2 push = vec2(
    texture2D(uPressure, vUv + vec2(texel.x, 0.0)).x - texture2D(uPressure, vUv - vec2(texel.x, 0.0)).x,
    texture2D(uPressure, vUv + vec2(0.0, texel.y)).x - texture2D(uPressure, vUv - vec2(0.0, texel.y)).x) / (2.0 * cell);
  gl_FragColor = vec4(texture2D(uFlow, vUv).xy - push, 0.0, 1.0);
}`

/**
 * What feeds the dye, so it never fades or stirs down to one flat green. Red: where the main cloud
 * wants to be thick. Green: the high bright puffs. Blue: fire. Alpha: the deep layer.
 */
export const sourceFragment = /* glsl */ `${shared}
uniform vec4 uFireZones[FIRE_ZONES];
${noise}
void main() {
  vec2 place = vUv * uDomain;
  // The noise is built on a square grid, and folds would show its right angles. Reading it through
  // a gentle bend of its own hides the grid.
  vec2 bent = vUv + (vec2(driftingNoise(vUv + 0.05, 9.0, uTime * 0.01 + 20.0), driftingNoise(vUv + 0.55, 9.0, uTime * 0.01 + 30.0)) - 0.5) * 0.07 * uFeature / uDomain;
  // Hard-edged lobes of thick and thin: once the wind has folded them a few times their edges are
  // the fine banding of the cloud, and the thin lanes left between them are its lowest level.
  float broad = driftingNoise(bent, 6.0, uTime * 0.013);
  float middling = driftingNoise(bent + 0.37, 15.0, uTime * 0.021 + 5.0);
  float fine = driftingNoise(bent + 0.71, 36.0, uTime * 0.034 + 9.0);
  float lobes = broad * 0.42 + middling * 0.33 + fine * 0.25;
  float body = smoothstep(0.38, 0.54, lobes);
  // Thick and thin inside each lobe too: the wind draws these out into the mottling within it.
  float grainy = driftingNoise(bent + 0.23, 56.0, uTime * 0.05 + 2.0) * 0.55 + driftingNoise(bent + 0.53, 96.0, uTime * 0.06 + 6.0) * 0.45;
  body *= 0.5 + 0.5 * smoothstep(0.3, 0.7, grainy);
  float deep = smoothstep(0.3, 0.7, driftingNoise(bent + 0.61, 4.0, uTime * 0.009 + 11.0));

  // The highest cloud: small dense puffs seeping up inside the thick lobes, as a fine grain over
  // whole regions. Nothing is fed in as dots or lines.
  float seepage = smoothstep(0.5, 0.75, driftingNoise(bent + 0.83, 5.0, uTime * 0.011 + 8.0)) * smoothstep(0.5, 0.6, lobes);
  float puffs = seepage * smoothstep(0.62, 0.78, driftingNoise(bent + 0.29, 70.0, uTime * 0.03 + 12.0)) * 0.5;

  // Fire wells up over whole regions through countless small vents; the wind pulls each one out
  // into a filament, and together they make the great burning country.
  float ragged = 0.55 + 0.9 * driftingNoise(bent + 0.19, 3.0, uTime * 0.006 + 3.0);
  float zone = 0.0;
  for (int index = 0; index < FIRE_ZONES; index++) {
    vec2 offset = wrapOffset(place - uFireZones[index].xy);
    zone += uFireZones[index].w * exp(-dot(offset, offset) / (uFireZones[index].z * uFireZones[index].z));
  }
  zone = smoothstep(0.12, 0.85, min(zone, 1.0) * ragged);
  float vents = smoothstep(0.46, 0.7, driftingNoise(bent + 0.47, 64.0, uTime * 0.02 + 4.0) * 0.55 + driftingNoise(bent + 0.11, 24.0, uTime * 0.015 + 4.0) * 0.45);
  float fire = zone * (0.09 + vents * 0.22);
  gl_FragColor = vec4(body, puffs, fire, deep);
}`

/**
 * Carries the dye along the wind. Each texel looks upstream and takes what was there, with a cubic
 * filter so that threads survive thousands of steps, then a touch of sharpening to keep their
 * edges, then the sources are mixed in.
 */
export const dyeFragment = /* glsl */ `
precision highp float;
uniform sampler2D uDye;
uniform sampler2D uSoft;
uniform sampler2D uWind;
uniform sampler2D uSource;
uniform vec2 uDomain;
uniform vec2 uSize;
uniform float uStep;
uniform float uFresh;
uniform vec4 uBlend;   // how far each layer moves towards its source this step
uniform vec4 uSharpen;
uniform float uFeature;
varying vec2 vUv;

vec4 lowest;
vec4 highest;
vec4 total;
vec4 tap(vec2 place, float weight) {
  vec4 value = textureLod(uDye, place / uSize, 0.0);
  total += value;
  return value * weight;
}
// The four texels around the sample, read exactly: the result may not leave their range.
void bound(vec2 place) {
  vec4 value = textureLod(uDye, place / uSize, 0.0);
  lowest = min(lowest, value);
  highest = max(highest, value);
}
// Catmull-Rom in nine bilinear taps.
vec4 sharpSample(vec2 coordinate) {
  vec2 position = coordinate * uSize;
  vec2 centre = floor(position - 0.5) + 0.5;
  vec2 along = position - centre;
  vec2 weightBefore = along * (-0.5 + along * (1.0 - 0.5 * along));
  vec2 weightHere = 1.0 + along * along * (-2.5 + 1.5 * along);
  vec2 weightNext = along * (0.5 + along * (2.0 - 1.5 * along));
  vec2 weightAfter = along * along * (-0.5 + 0.5 * along);
  vec2 weightMiddle = weightHere + weightNext;
  vec2 before = centre - 1.0;
  vec2 after = centre + 2.0;
  vec2 middle = centre + weightNext / weightMiddle;
  lowest = vec4(1e3);
  highest = vec4(-1e3);
  total = vec4(0.0);
  bound(centre);
  bound(centre + vec2(1.0, 0.0));
  bound(centre + vec2(0.0, 1.0));
  bound(centre + 1.0);
  vec4 result = tap(vec2(before.x, before.y), weightBefore.x * weightBefore.y);
  result += tap(vec2(middle.x, before.y), weightMiddle.x * weightBefore.y);
  result += tap(vec2(after.x, before.y), weightAfter.x * weightBefore.y);
  result += tap(vec2(before.x, middle.y), weightBefore.x * weightMiddle.y);
  result += tap(vec2(middle.x, middle.y), weightMiddle.x * weightMiddle.y);
  result += tap(vec2(after.x, middle.y), weightAfter.x * weightMiddle.y);
  result += tap(vec2(before.x, after.y), weightBefore.x * weightAfter.y);
  result += tap(vec2(middle.x, after.y), weightMiddle.x * weightAfter.y);
  result += tap(vec2(after.x, after.y), weightAfter.x * weightAfter.y);
  return result;
}

void main() {
  vec4 source = texture2D(uSource, vUv);
  if (uFresh > 1.5) {
    gl_FragColor = textureLod(uDye, vUv, 0.0); // a draft, copied up to full size
    return;
  }
  if (uFresh > 0.5) {
    gl_FragColor = vec4(source.r, 0.0, 0.0, source.a);
    return;
  }
  // Half a step back first, then the full step with the wind found there: curved paths stay curved.
  vec2 wind = texture2D(uWind, vUv).xy;
  wind = texture2D(uWind, vUv - 0.5 * uStep * wind / uDomain).xy;
  vec4 dye = sharpSample(vUv - uStep * wind / uDomain);
  dye += (dye - total / 9.0) * uSharpen;
  // The cubic filter overshoots at hard edges; without this limit the sharpening would feed on it.
  dye = clamp(dye, lowest, highest);

  float body = mix(dye.r, source.r, uBlend.r);
  // Dye is added more slowly where there is plenty already, so still air does not fill to the brim.
  // And hardly at all in still air, where it would only pool into a blot: threads are drawn by moving gas.
  float moving = 0.02 + 0.98 * smoothstep(0.004, 0.013, length(wind) / uFeature);
  float thread = dye.g * (1.0 - uBlend.g) + source.g * uStep * moving * max(1.0 - dye.g, 0.0);
  float fire = dye.b * (1.0 - uBlend.b) + source.b * uStep * moving * max(1.2 - dye.b, 0.0);
  float deep = mix(dye.a, source.a, uBlend.a);
  gl_FragColor = clamp(vec4(body, thread, fire, deep), 0.0, 1.5);
}`

/**
 * A smooth, wide blur of the dye at an eighth of its size. The texture's own reduced copies are
 * averaged in square blocks, and those blocks show as soon as a tone is stepped; this does not.
 */
export const softFragment = /* glsl */ `
precision highp float;
uniform sampler2D uDye;
uniform vec2 uSize;
varying vec2 vUv;
void main() {
  vec4 total = vec4(0.0);
  float weightTotal = 0.0;
  for (int row = 0; row < 4; row++) {
    for (int column = 0; column < 4; column++) {
      vec2 offset = vec2(float(column), float(row)) - 1.5;
      float weight = exp(-dot(offset, offset) * 0.42);
      total += textureLod(uDye, vUv + offset * 4.0 / uSize, 2.0) * weight;
      weightTotal += weight;
    }
  }
  gl_FragColor = total / weightTotal;
}`

export const skyVertex = /* glsl */ `
varying vec2 vScreen;
void main() {
  // The planet fills the window and is pinned to it: at this distance nothing the camera does shows.
  vScreen = position.xy;
  // On the far plane, so anything in front hides it and its pixels are never shaded there.
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`

export const skyFragment = /* glsl */ `
precision highp float;
uniform sampler2D uDye;
uniform sampler2D uSoft;
uniform sampler2D uWind;
uniform vec2 uDomain;
uniform vec2 uHalfView;
uniform float uAhead;
uniform float uInfrared;
uniform float uFeature;
varying vec2 vScreen;

const float FORESHORTEN = ${decimal(VIEW.foreshorten)};
const float NARROW = ${decimal(VIEW.narrow)};

// Colours are written as they look on screen and converted once.
vec3 paint(float red, float green, float blue) { return pow(vec3(red, green, blue), vec3(2.2)); }
float grain(vec2 place) { return fract(52.9829189 * fract(dot(place, vec2(0.06711056, 0.00583715)))); }

void main() {
  float rise = vScreen.y;
  vec2 base = 0.5 + vec2(vScreen.x * uHalfView.x * (1.0 + NARROW * rise), uHalfView.y * (rise + FORESHORTEN * (rise * rise - 1.0))) / uDomain;
  // The dye is only moved a few times a second. Between beats the picture is slid along the wind,
  // so the motion is smooth at any frame rate.
  base -= texture2D(uWind, base).xy * uAhead / uDomain;

  // Every layer is read at the same place: nothing slides over anything else. Depth is all in the
  // light: what stands high is bright and throws shade, what lies low is dark, blurred and blue.
  vec4 crisp = textureLod(uDye, base, 0.0);
  vec4 soft = texture2D(uSoft, base);
  vec4 wide = textureLod(uSoft, base, 2.0);
  vec4 broad = textureLod(uSoft, base, 3.5);
  float far = textureLod(uSoft, base, 5.0).r;
  float density = crisp.r;
  float detail = crisp.r - soft.r;

  // One light for the whole world, from the upper right: cloud that stands lower than its
  // neighbour on that side is shaded by it.
  vec2 lightStep = normalize(vec2(0.62, 0.78)) / uDomain;
  float nearOccluder = textureLod(uDye, base + lightStep * 0.0035, 1.0).r;
  vec4 farSample = texture2D(uSoft, base + lightStep * 0.011);
  float shade = 1.0 - clamp((nearOccluder - density) * 1.6, 0.0, 1.0) * 0.5 - clamp((farSample.r - density) * 1.2, 0.0, 1.0) * 0.3;
  float sunlit = clamp((density - nearOccluder) * 1.8, 0.0, 1.0);
  // What the puffs and fire overhead throw onto the cloud: a soft shadow, offset away from the light.
  vec4 shadowed = texture2D(uSoft, base - lightStep * 0.007);
  float overhead = shadowed.g * 1.2 + shadowed.b * 0.6;

  float deep = soft.a;
  // Far below, another deck of gas: the same weather seen elsewhere, blurred, so it has shapes of its own.
  float lowerDeck = textureLod(uDye, base + vec2(0.37, 0.23), 1.5).r;
  // Vast regions carry the light: bright country, and dim country between.
  float mass = smoothstep(0.2, 0.5, broad.r * 0.6 + far * 0.4 + (wide.a - 0.5) * 0.25);

  // The light of the whole world: brightest and yellowest toward the upper right, falling away to
  // deep teal at the lower left, with the far cloud at the top hazier.
  float toLight = dot(vScreen, vec2(0.62, 0.78));
  float daylight = smoothstep(-1.25, 1.05, toLight);
  float lime = exp(-((vScreen.x - 0.7) * (vScreen.x - 0.7) * 1.3 + (vScreen.y - 0.45) * (vScreen.y - 0.45) * 1.6));
  // About five to one from the lit corner to the dark one.
  float exposure = mix(0.22, 1.3, daylight * daylight * (3.0 - 2.0 * daylight)) * (1.0 + 0.3 * lime);
  float teal = smoothstep(0.1, -1.3, toLight);
  vec3 landTint = mix(vec3(1.0), vec3(0.36, 0.88, 1.35), teal * 0.9);
  landTint = mix(landTint, vec3(1.25, 1.08, 0.55), lime * 0.9);

  // Where fire has soaked into the cloud it turns olive, then rust.
  float ember = smoothstep(0.03, 0.42, soft.b * 0.5 + wide.b * 0.6);

  // --- The lowest level, seen down the dark lanes: never empty, always deep green mist and more cloud.
  vec3 deepColor = mix(paint(0.006, 0.045, 0.036), paint(0.016, 0.135, 0.115), smoothstep(0.15, 0.95, deep));
  deepColor += paint(0.02, 0.3, 0.13) * smoothstep(0.25, 0.9, lowerDeck) * 0.3;
  float cavity = 1.0 - 0.7 * smoothstep(0.08, 0.7, farSample.r * 0.6 + soft.r * 0.4);
  vec3 color = deepColor * cavity * landTint * (0.5 + 0.7 * daylight);
  color += paint(0.1, 0.5, 0.1) * landTint * (wide.r * 0.5 + broad.r * 0.7 + far * 0.6) * (0.05 + 0.16 * lime) * exposure;
  color = mix(color, paint(0.3, 0.07, 0.02) * (0.4 + 0.6 * deep) * (0.4 + 0.8 * daylight), ember * 0.8);

  // --- Main cloud. Thick gas glows from within, so its brightness follows how much of it there is
  // around, and the fine folds the wind has made ride on top of that.
  float thickness = clamp(soft.r * 0.7 + wide.r * 0.4, 0.0, 1.0);
  float puff = smoothstep(0.05, 0.6, crisp.g * 0.5 + soft.g * 0.7);
  // Which way the cloud top leans, from the blurred dye: the side facing the light is bright, the far side dim.
  float lean = (texture2D(uSoft, base - lightStep * 0.006).r - texture2D(uSoft, base + lightStep * 0.006).r) * 1.6;
  float tone = clamp(thickness * 0.44 + density * 0.34 + detail * 0.6 + sunlit * 0.2 + lean * 0.35 + puff * 0.14 - 0.1 + lime * 0.1 * (1.0 - ember), 0.0, 1.0);
  vec3 bodyColor = mix(paint(0.0, 0.1, 0.08), paint(0.02, 0.36, 0.1), smoothstep(0.1, 0.44, tone));
  bodyColor = mix(bodyColor, mix(paint(0.22, 0.7, 0.06), paint(0.6, 0.8, 0.1), lime), smoothstep(0.42, 0.76, tone));
  bodyColor = mix(bodyColor, mix(paint(0.6, 0.9, 0.2), paint(0.82, 0.94, 0.24), lime), smoothstep(0.78, 1.0, tone));
  bodyColor *= landTint * mix(vec3(0.62, 0.95, 1.25), vec3(1.12, 1.0, 0.78), mass);
  // The burning country has the same folds in its own colours: rust in the lanes, orange on the
  // lobes, gold on their crests.
  vec3 burning = mix(paint(0.16, 0.03, 0.01), paint(0.48, 0.14, 0.03), smoothstep(0.1, 0.45, tone));
  burning = mix(burning, paint(0.78, 0.27, 0.06), smoothstep(0.42, 0.8, tone));
  burning = mix(burning, paint(1.0, 0.52, 0.1), smoothstep(0.93, 1.0, tone) * 0.7);
  vec3 scorched = mix(paint(0.13, 0.09, 0.02), paint(0.36, 0.22, 0.04), smoothstep(0.15, 0.75, tone));
  bodyColor = mix(bodyColor, mix(scorched, burning, smoothstep(0.2, 0.6, ember)), smoothstep(0.0, 0.6, ember));
  bodyColor *= shade * (0.5 + 0.6 * thickness) * (0.4 + 0.9 * mass) * exposure * 1.5;
  bodyColor *= 1.0 - 0.45 * smoothstep(0.05, 0.45, overhead) * (1.0 - puff);
  // The cloud thins out into the mist at its edges instead of stopping at a line.
  float bodyCover = smoothstep(0.16, 0.8, density * 0.6 + soft.r * 0.4 + detail * 0.4);
  color = mix(color, bodyColor, bodyCover);
  // Light that has leaked out of the brightest country into the haze around it.
  color += mix(paint(0.5, 0.95, 0.12), paint(0.95, 0.3, 0.03), ember) * (mass * mass * wide.r * 0.07 + lime * (0.02 + 0.08 * broad.r)) * exposure;

  // --- The highest puffs: milky, soft-edged and lit, never a line.
  vec3 puffColor = mix(paint(0.5, 0.95, 0.1), paint(0.9, 1.0, 0.42), smoothstep(0.2, 0.7, crisp.g));
  puffColor = mix(puffColor, paint(0.82, 0.3, 0.07), ember);
  color = mix(color, puffColor * exposure * 1.2, puff * bodyCover * 0.35);

  // --- Fire: each filament stands out from its neighbours. Brighter than the average around it
  // runs to gold, dimmer sinks back into the rust.
  float heat = crisp.b;
  float glowing = clamp(heat + (heat - soft.b) * 2.4, 0.0, 1.5);
  float stream = smoothstep(0.1, 0.5, glowing);
  vec3 fireColor = mix(paint(0.7, 0.14, 0.02), paint(1.0, 0.36, 0.03), smoothstep(0.15, 0.6, glowing));
  fireColor = mix(fireColor, paint(1.0, 0.66, 0.12), smoothstep(0.6, 1.2, glowing));
  fireColor = mix(fireColor, paint(1.0, 0.96, 0.7) * 1.5, smoothstep(1.4, 2.4, heat / (soft.b + 0.05)) * smoothstep(0.25, 0.6, heat) * 0.7);
  // Only the crests show as gold; the rest of the burning country is cloud, coloured above.
  color = mix(color, fireColor * (0.5 + 0.5 * shade) * (0.45 + 0.6 * daylight), smoothstep(0.95, 1.45, glowing) * 0.3);
  color += paint(0.78, 0.22, 0.03) * soft.b * 0.14 * exposure;

  // --- Glow, painted by hand because nothing blooms it afterwards.
  color += paint(0.45, 0.9, 0.1) * (soft.g * 0.25 + wide.r * wide.r * 0.05) * exposure;

  // --- Distance: the far cloud near the top stands behind more air.
  float distant = smoothstep(-0.1, 1.0, rise);
  color = mix(color, paint(0.16, 0.56, 0.14) * (0.35 + 0.5 * soft.r) * exposure, distant * 0.2);

  color = 1.0 - exp(-color * 1.35);

  // --- Infrared: the same weather as a dim red nebula. One family of reds, brightest in a broad
  // band through the middle, sinking almost to black at the corners.
  float smoky = wide.r * 0.4 + soft.r * 0.3 + detail * 0.25 + far * 0.25 + soft.b * 0.2 + wide.b * 0.2;
  float band = exp(-(rise - 0.05) * (rise - 0.05) * 1.7) * (1.0 - 0.3 * vScreen.x * vScreen.x);
  float warmth = smoky * (0.1 + 0.9 * band) + 0.1 * band;
  vec3 red = mix(paint(0.05, 0.004, 0.008), paint(0.2, 0.022, 0.022), smoothstep(0.0, 0.2, warmth));
  red = mix(red, paint(0.42, 0.05, 0.045), smoothstep(0.15, 0.45, warmth));
  red = mix(red, paint(0.62, 0.11, 0.09), smoothstep(0.4, 0.7, warmth));
  red = mix(red, paint(0.8, 0.21, 0.16), smoothstep(0.68, 0.95, warmth));
  red = mix(red, paint(0.88, 0.31, 0.24), smoothstep(0.95, 1.2, warmth) * 0.6);
  color = mix(color, red, uInfrared);

  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (grain(gl_FragCoord.xy + 17.0) - 0.5) / 255.0;
}`
