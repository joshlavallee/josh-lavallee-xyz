import { Color, Group, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { clamp, damp, mix, smoothstep } from '../../core/math'
import { detectTier } from '../../core/quality'
import type { CharacterView, Motion } from './characters'
import { characterMaterial, createRig, curve, fleeceAt, footfall, furCoat, type Sample, SkinBuilder, skinned, solveLimb, spread, Spring, type Triple, TURN } from './rig'

const COAT = new Color('#de9b56')
const PALE = new Color('#e5ab6b')
const CREAM = new Color('#ebb87d')
const EAR = new Color('#bb7032')
const HARNESS = new Color('#f2a9b6')
const HARNESS_EDGE = new Color('#dc8799')
const RING = new Color('#d8c49a')
const DARK = new Color('#1a1512')
const EYE = new Color('#3b2415')
const LIPS = new Color('#2c1b18')
const TONGUE = new Color('#ee7f93')
const MOUTH = new Color('#5a2226')
const WHITE = new Color('#ffffff')

const RIG = {
  base: [null, 0, 0, 0], root: ['base', 0, 0.47, 0], rump: ['root', 0, 0.48, -0.08], chest: ['root', 0, 0.47, 0.02], neck: ['chest', 0, 0.53, 0.2], head: ['neck', 0, 0.7, 0.29],
  jaw: ['head', 0, 0.704, 0.4], eyes: ['head', 0, 0.784, 0.43],
  leftEar: ['head', 0.112, 0.795, 0.31], leftEarTip: ['leftEar', 0.15, 0.675, 0.305], rightEar: ['head', -0.112, 0.795, 0.31], rightEarTip: ['rightEar', -0.15, 0.675, 0.305],
  tail: ['rump', 0, 0.585, -0.31], tailMid: ['tail', 0, 0.72, -0.4], tailTip: ['tailMid', 0, 0.85, -0.41],
  frontLeftLeg: ['base', 0.085, 0.45, 0.17], frontLeftShin: ['frontLeftLeg', 0.085, 0.24, 0.17], frontLeftPaw: ['frontLeftShin', 0.085, 0.045, 0.17],
  frontRightLeg: ['base', -0.085, 0.45, 0.17], frontRightShin: ['frontRightLeg', -0.085, 0.24, 0.17], frontRightPaw: ['frontRightShin', -0.085, 0.045, 0.17],
  rearLeftLeg: ['base', 0.092, 0.465, -0.2], rearLeftShin: ['rearLeftLeg', 0.092, 0.235, -0.2], rearLeftPaw: ['rearLeftShin', 0.092, 0.045, -0.2],
  rearRightLeg: ['base', -0.092, 0.465, -0.2], rearRightShin: ['rearRightLeg', -0.092, 0.235, -0.2], rearRightPaw: ['rearRightShin', -0.092, 0.045, -0.2],
} as const
type BoneName = keyof typeof RIG
const ACROSS = new Vector3(1, 0, 0)
const ROOT_HEIGHT = 0.47
const PAW_HEIGHT = 0.045

/** How many locks of fleece fit along a metre or so of coat. */
const GRAIN = 58

function sculptWinnie(bone: Record<BoneName, number>) {
  const skin = new SkinBuilder()
  const centre = new Vector3()
  const offset = new Vector3()
  /** Where the harness lies, so the coat can be pressed flat beneath it. */
  const strapped: Vector3[] = []
  const pressed = (place: Vector3) => {
    let nearest = Infinity
    for (const mark of strapped) nearest = Math.min(nearest, mark.distanceToSquared(place))
    return 1 - smoothstep(0.022, 0.05, Math.sqrt(nearest))
  }
  /** Pushes a corner in or out to make locks of fleece, and shades the partings. */
  const fluff = (sample: Sample, middle: Vector3, depth: number, nap = 1) => {
    const lock = fleeceAt(sample.position, GRAIN)
    const flat = pressed(sample.position)
    offset.copy(sample.position).sub(middle)
    if (offset.lengthSq() > 1e-10) sample.position.addScaledVector(offset.normalize(), mix((lock - 0.45) * 2 * depth, -0.003, flat))
    sample.colour.multiplyScalar(0.96 + 0.06 * lock)
    // `fuzz` doubles as the length of the fur there; under a strap there is next to none.
    sample.fuzz = nap * (1 - 0.97 * flat)
  }
  const ovalRows = (count: number) => spread(0, 1, count).map((step) => -Math.cos(step * Math.PI))
  /** A rounded tuft of fleece. */
  const puff = (at: Triple, radii: Triple, colour: Color, rider: number, depth: number, rows = 12, columns = 18, tint?: (sample: Sample) => void, settle?: (sample: Sample) => void) => {
    skin.surface(ovalRows(rows), columns, (around, up, sample) => {
      const ring = Math.sqrt(Math.max(0, 1 - up * up))
      sample.position.set(at[0] + Math.sin(around * TURN) * ring * radii[0], at[1] + up * radii[1], at[2] + Math.cos(around * TURN) * ring * radii[2])
      sample.colour.copy(colour)
      tint?.(sample)
      fluff(sample, centre.set(...at), depth)
      settle?.(sample)
      Object.assign(sample, { bone: rider, other: rider })
    })
  }
  const oval = (radiusUp: number, radiusAcross: number, around: number) => 1 / Math.hypot(Math.cos(around * TURN) / Math.max(radiusUp, 1e-6), Math.sin(around * TURN) / Math.max(radiusAcross, 1e-6))
  const underside = (sample: Sample) => sample.colour.multiplyScalar(0.84 + 0.2 * smoothstep(0.25, 0.6, sample.position.y))

  // The big forms, kept smooth: a deep chest, tucked waist and round rump in one piece, a thick neck, four legs.
  const bodyHeight = curve([0, 0.46], [0.5, 0.452], [1, 0.44])
  const bodyTall = curve([0, 0], [0.03, 0.07], [0.12, 0.135], [0.3, 0.165], [0.55, 0.155], [0.78, 0.178], [0.91, 0.14], [0.975, 0.07], [1, 0])
  const bodyWide = curve([0, 0], [0.03, 0.06], [0.12, 0.12], [0.3, 0.148], [0.55, 0.138], [0.8, 0.155], [0.91, 0.122], [0.975, 0.06], [1, 0])
  const spine = (along: number, out: Vector3) => out.set(0, bodyHeight(along), mix(-0.335, 0.305, along))
  const bindBody = (sample: Sample) => Object.assign(sample, { bone: bone.rump, other: bone.chest, blend: smoothstep(-0.14, 0.08, sample.position.z) })
  const neckPath = (along: number, out: Vector3) => out.set(0, mix(0.46, 0.72, along), mix(0.15, 0.31, along) + 0.03 * Math.sin(along * Math.PI))
  const neckGirth = (along: number) => mix(0.135, 0.108, along)
  const legs = [
    { x: 0.085, z: 0.17, isRear: false, upper: bone.frontLeftLeg, lower: bone.frontLeftShin, paw: bone.frontLeftPaw }, { x: -0.085, z: 0.17, isRear: false, upper: bone.frontRightLeg, lower: bone.frontRightShin, paw: bone.frontRightPaw },
    { x: 0.092, z: -0.2, isRear: true, upper: bone.rearLeftLeg, lower: bone.rearLeftShin, paw: bone.rearLeftPaw }, { x: -0.092, z: -0.2, isRear: true, upper: bone.rearRightLeg, lower: bone.rearRightShin, paw: bone.rearRightPaw },
  ]
  const frontGirth = curve([0.05, 0.056], [0.12, 0.055], [0.24, 0.06], [0.38, 0.072], [0.52, 0.076])
  const rearGirth = curve([0.05, 0.056], [0.12, 0.055], [0.235, 0.064], [0.34, 0.082], [0.42, 0.088], [0.47, 0.082])
  /** A leg at one height: how far round it is, and how far its middle has tucked in under the body. */
  const legAt = (isRear: boolean, height: number) => {
    const top = isRear ? 0.47 : 0.52
    const dome = Math.max(0, (height - top) / 0.07)
    return { girth: (isRear ? rearGirth : frontGirth)(Math.min(height, top)) * Math.sqrt(Math.max(0, 1 - dome * dome)), tuck: 1 - 0.35 * smoothstep(0.34, top + 0.07, height), deep: isRear ? 1.15 : 1.05 }
  }
  const probe = new Vector3()
  /** Whether a point is inside the smooth forms, before any fleece goes on. */
  const isInside = (place: Vector3) => {
    const along = (place.z + 0.335) / 0.64
    if (along > 0 && along < 1 && Math.hypot(place.x / bodyWide(along), (place.y - bodyHeight(along)) / bodyTall(along)) < 1) return true
    for (let step = 0; step <= 12; step++) if (neckPath(step / 12, probe).distanceTo(place) < neckGirth(step / 12)) return true
    if (place.y < 0.05 || place.y > 0.59) return false
    return legs.some(({ x, z, isRear }) => {
      const { girth, tuck, deep } = legAt(isRear, place.y)
      return girth > 0 && Math.hypot((place.x - x * tuck) / girth, (place.z - z) / (girth * deep)) < 1
    })
  }
  /** The last place a ray leaves the smooth forms: where a strap pulled snug would lie. */
  const skinAlong = (from: Triple, toward: Triple, out: Vector3) => {
    let reach = 0
    for (let far = 0.01; far < 0.4; far += 0.01) if (isInside(out.set(...from).addScaledVector(offset.set(...toward), far))) reach = far
    for (let step = 0.005; step > 0.0003; step /= 2) if (isInside(out.set(...from).addScaledVector(offset.set(...toward), reach + step))) reach += step
    return out.set(...from).addScaledVector(offset.set(...toward), reach + 0.003)
  }

  // Harness: a snug band round the base of the neck, a wide padded bib over the chest below it, and a girth behind
  // the front legs, joined along the back and by a strap down each side.
  const girthZ = 0.055
  const girth = (around: number, out: Vector3) => skinAlong([0, 0.452, girthZ], [-Math.sin(around * TURN), Math.cos(around * TURN), 0], out)
  const bandAt = neckPath(0.42, new Vector3()).toArray()
  const band = (around: number, out: Vector3) => skinAlong(bandAt, [Math.sin(around * TURN), 0.575 * Math.cos(around * TURN), -0.818 * Math.cos(around * TURN)], out)
  const bandBack = band(0, new Vector3()).z
  const backStrap = (along: number, out: Vector3) => skinAlong([0, 0.45, mix(girthZ, bandBack, along)], [0, 1, 0], out)
  const bibAt: Triple = [0, 0.45, 0.16]
  const squared = (value: number) => Math.sign(value) * Math.abs(value) ** 0.55
  /** The bib: a rounded rectangle wrapped over the front of the chest, by how far from its middle and which way round. */
  const bib = (around: number, out: number, place: Vector3) => {
    const drop = squared(Math.sin(around * TURN)) * out
    const yaw = squared(Math.cos(around * TURN)) * out * mix(0.7, 0.86, 0.5 + 0.5 * drop)
    const pitch = -0.25 + drop * 0.5
    return skinAlong(bibAt, [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], place)
  }
  const bibSide = bib(0, 0.94, new Vector3())
  const sideStrap = (side: number) => (along: number, out: Vector3) => skinAlong([0, mix(0.452, bibSide.y, along), mix(girthZ, bibSide.z, along)], [side, 0, 0], out)
  const straps: [number[], (along: number, out: Vector3) => Vector3, Triple, number][] = [
    [spread(0, 1, 40), girth, [0, 0, 1], 0.02], [spread(0, 1, 36), band, [0, 0.818, 0.575], 0.019], [spread(0, 1, 6), backStrap, [1, 0, 0], 0.015],
    [spread(0, 1, 8), sideStrap(1), [0, 1, 0], 0.017], [spread(0, 1, 8), sideStrap(-1), [0, 1, 0], 0.017],
  ]
  for (const [alongs, path] of straps) for (const along of alongs) strapped.push(path(along, new Vector3()))
  for (const out of [0, 0.2, 0.4, 0.6, 0.8, 1]) for (const around of spread(0, 1, out ? Math.round(out * 30) : 1).slice(1)) strapped.push(bib(around, out, new Vector3()))
  for (const [alongs, path, lean, width] of straps) {
    skin.tube(alongs, 8, path, (_, around) => oval(width, 0.0055, around), (sample, _, around) => {
      sample.colour.copy(HARNESS).lerp(HARNESS_EDGE, smoothstep(0.55, 0.95, Math.abs(Math.cos(around * TURN))))
      bindBody(sample)
    }, lean)
  }
  skin.surface([0, 0.25, 0.5, 0.7, 0.84, 0.93, 0.98, 1], 40, (around, out, sample) => {
    bib(around, out, sample.position)
    // Padded: proud all over, with a piped edge tucked into the fleece.
    sample.position.addScaledVector(offset.copy(sample.position).sub(centre.set(...bibAt)).normalize(), mix(0.009, -0.004, out ** 5))
    sample.colour.copy(HARNESS).lerp(HARNESS_EDGE, smoothstep(0.86, 0.96, out) * 0.8)
    bindBody(sample)
  }, true)
  band(0.5, centre)
  skin.solid(new TorusGeometry(0.02, 0.0048, 8, 20), RING, bone.chest, { at: [0, centre.y - 0.02, centre.z + 0.012], turn: [0.45, 0, 0], gloss: 0.8 })
  backStrap(0.5, centre)
  skin.solid(new TorusGeometry(0.015, 0.004, 6, 14), RING, bone.chest, { at: [0, centre.y + 0.012, centre.z], turn: [0, Math.PI / 2, 0], gloss: 0.8 })

  skin.tube(spread(0, 1, 40).map((step) => 0.5 - 0.5 * Math.cos(step * Math.PI)), 60, spine, (along, around) => oval(bodyTall(along), bodyWide(along), around), (sample, along) => {
    sample.colour.copy(COAT)
    underside(sample)
    fluff(sample, spine(along, centre), 0.009)
    bindBody(sample)
  }, [0, 1, 0])
  skin.tube(spread(0, 1, 10), 32, neckPath, neckGirth, (sample, along) => {
    sample.colour.copy(COAT).lerp(PALE, 0.5 * smoothstep(0.5, 1, along))
    fluff(sample, neckPath(along, centre), 0.009)
    if (along < 0.5) Object.assign(sample, { bone: bone.chest, other: bone.neck, blend: smoothstep(0.05, 0.5, along) })
    else Object.assign(sample, { bone: bone.neck, other: bone.head, blend: smoothstep(0.55, 0.95, along) })
  }, [0, 0, 1])
  // Legs: fluffy columns, straight at rest, rounded off inside the body and closed below by a paw that sits flat.
  for (const { x, z, isRear, upper, lower, paw } of legs) {
    const top = isRear ? 0.47 : 0.52
    skin.surface([...spread(0.05, top, 15), top + 0.03, top + 0.052, top + 0.065, top + 0.07], 18, (around, height, sample) => {
      const { girth, tuck, deep } = legAt(isRear, height)
      sample.position.set(x * tuck + Math.sin(around * TURN) * girth, height, z + Math.cos(around * TURN) * girth * deep)
      sample.colour.copy(COAT)
      underside(sample)
      fluff(sample, centre.set(x * tuck, height, z), 0.007, mix(0.65, 1, smoothstep(0.1, 0.35, height)))
      Object.assign(sample, { bone: lower, other: upper, blend: smoothstep(0.19, 0.3, height) })
    })
    puff([x, 0.044, z + 0.016], [0.062, 0.046, 0.076], PALE, paw, 0.005, 8, 14, undefined, (sample) => {
      sample.position.y = Math.max(sample.position.y, 0.002)
      sample.fuzz *= 0.55 * smoothstep(0.004, 0.02, sample.position.y)
    })
  }

  // Head: a low, round, softly tousled skull and a wide muzzle with whiskery cheeks.
  skin.surface(ovalRows(22), 34, (around, up, sample) => {
    const ring = Math.sqrt(Math.max(0, 1 - up * up))
    const tousle = smoothstep(0.05, 0.95, up)
    sample.position.set(Math.sin(around * TURN) * ring * 0.124, 0.768 + up * (0.116 + 0.006 * tousle), 0.335 + Math.cos(around * TURN) * ring * 0.122)
    sample.colour.copy(COAT).lerp(PALE, Math.max(smoothstep(0.3, 0.42, sample.position.z), 0.5 * smoothstep(0.2, 0.75, up)))
    // Shorter fur on the face, and almost none round the eyes, so they stay bright.
    const eye = Math.hypot(Math.abs(sample.position.x) - 0.058, sample.position.y - 0.784, sample.position.z - 0.437)
    fluff(sample, centre.set(0, 0.768, 0.335), mix(0.006, 0.008, tousle), mix(1, 0.45, smoothstep(0.36, 0.43, sample.position.z) * (1 - tousle)) * smoothstep(0.02, 0.06, eye))
    Object.assign(sample, { bone: bone.head, other: bone.head })
  })
  const muzzle = (along: number, out: Vector3) => out.set(0, mix(0.738, 0.726, along), mix(0.4, 0.518, along))
  skin.tube([...spread(0, 0.8, 6), 0.88, 0.94, 0.98, 1], 24, muzzle, (along, around) => oval(0.058, 0.066, around) * mix(1.12, 0.82, along) * Math.sqrt(Math.max(0, 1 - Math.max(0, (along - 0.7) / 0.3) ** 2)), (sample, along) => {
    sample.colour.copy(CREAM)
    fluff(sample, muzzle(along, centre), 0.004, 0.4)
    Object.assign(sample, { bone: bone.head, other: bone.head })
  }, [0, 1, 0])
  for (const side of [-1, 1]) {
    puff([side * 0.043, 0.712, 0.468], [0.05, 0.04, 0.058], CREAM, bone.head, 0.008, 10, 16, undefined, (sample) => { sample.fuzz *= 0.5 })
    // Eyes: warm dark beads with a glint, set a little apart.
    skin.solid(new SphereGeometry(0.0168, 16, 12), EYE, bone.eyes, { at: [side * 0.058, 0.784, 0.436], gloss: 1 })
    skin.solid(new SphereGeometry(0.005, 8, 6), WHITE, bone.eyes, { at: [side * 0.058 + 0.006, 0.791, 0.4505], gloss: 1 })
    skin.solid(new SphereGeometry(0.0026, 6, 4), WHITE, bone.eyes, { at: [side * 0.058 - 0.005, 0.78, 0.451], gloss: 1 })
  }
  skin.solid(new SphereGeometry(1, 18, 14), DARK, bone.head, { at: [0, 0.748, 0.522], scale: [0.031, 0.023, 0.02], gloss: 0.85, tint: (place) => { if (place.y < 0.748) place.x *= 1 - (0.748 - place.y) * 14 } })
  // Mouth: open in a smile, with dark lips, a dark inside, a chin that drops and a small tongue.
  skin.solid(new SphereGeometry(1, 12, 8), MOUTH, bone.head, { at: [0, 0.703, 0.452], scale: [0.036, 0.012, 0.05] })
  puff([0, 0.684, 0.452], [0.042, 0.022, 0.058], CREAM, bone.jaw, 0.004, 8, 14, undefined, (sample) => { sample.fuzz *= 0.4 })
  for (const [rider, height, reach, lift] of [[bone.head, 0.706, 1, 0.014], [bone.jaw, 0.699, 0.88, 0.008]]) {
    skin.tube(spread(-1, 1, 14), 6, (along, out) => out.set(Math.sin(along * 1.75) * 0.041 * reach, height + lift * along * along, 0.452 + Math.cos(along * 1.75) * 0.056 * reach), (along) => 0.0052 * Math.sqrt(Math.max(0, 1 - along ** 4)), (sample) => {
      sample.colour.copy(LIPS)
      Object.assign(sample, { bone: rider, other: rider })
    }, [0, 1, 0])
  }
  skin.solid(new SphereGeometry(1, 14, 10), TONGUE, bone.jaw, { at: [0, 0.7, 0.466], turn: [0.12, 0, 0], scale: [0.023, 0.007, 0.036], tint: (place, colour) => colour.multiplyScalar(0.9 + (place.z - 0.44) * 2.5) })

  // Ears: long and full, from level with the eyes to below the jaw, and loose enough to swing.
  const earThick = curve([0, 0], [0.1, 0.022], [0.6, 0.031], [1, 0.026])
  const earWide = curve([0, 0], [0.1, 0.055], [0.65, 0.084], [1, 0.068])
  for (const side of [-1, 1]) {
    const earPath = (along: number, out: Vector3) => out.set(side * (0.1 + 0.05 * Math.sin(along * 2.2)), mix(0.808, 0.535, along), 0.308 - 0.012 * along)
    skin.tube([0, 0.03, ...spread(0.1, 0.85, 9), 0.92, 0.97, 1], 16, earPath, (along, around) => oval(earThick(along), earWide(along), around) * Math.sqrt(Math.max(0, 1 - Math.max(0, (along - 0.8) / 0.2) ** 2)), (sample, along) => {
      sample.colour.copy(EAR).multiplyScalar(1.08 - 0.2 * along)
      fluff(sample, earPath(along, centre), 0.007, 0.7)
      Object.assign(sample, { bone: side > 0 ? bone.leftEar : bone.rightEar, other: side > 0 ? bone.leftEarTip : bone.rightEarTip, blend: smoothstep(0.3, 0.7, along) })
    }, [side, 0, 0])
  }

  // Tail: a plume that curls up and over.
  const tailHeight = curve([0, 0.565], [0.3, 0.7], [0.62, 0.84], [0.85, 0.925], [1, 0.95])
  const tailBack = curve([0, -0.3], [0.3, -0.395], [0.62, -0.425], [0.85, -0.375], [1, -0.3])
  const tailPath = (along: number, out: Vector3) => out.set(0, tailHeight(along), tailBack(along))
  const tailGirth = curve([0, 0.032], [0.25, 0.044], [0.6, 0.058], [0.85, 0.046], [0.95, 0.028], [1, 0])
  skin.tube([...spread(0, 0.9, 14), 0.95, 0.98, 1], 18, tailPath, tailGirth, (sample, along) => {
    sample.colour.copy(COAT).lerp(CREAM, 0.8 * smoothstep(0.3, 0.95, along))
    fluff(sample, tailPath(along, centre), Math.min(0.011, tailGirth(along) * 0.22))
    if (along < 0.42) Object.assign(sample, { bone: bone.tail, other: bone.tailMid, blend: smoothstep(0.12, 0.42, along) })
    else Object.assign(sample, { bone: bone.tailMid, other: bone.tailTip, blend: smoothstep(0.5, 0.82, along) })
  })
  return skin.build()
}

const LEGS = [
  { name: 'frontLeft', side: 1, isRear: false, trot: 0, gallop: 0.58 }, { name: 'frontRight', side: -1, isRear: false, trot: 0.5, gallop: 0.46 },
  { name: 'rearLeft', side: 1, isRear: true, trot: 0.5, gallop: 0.08 }, { name: 'rearRight', side: -1, isRear: true, trot: 0, gallop: 0 },
] as const

/** Winnie as a storybook goldendoodle: apricot curls, long darker ears, pink harness. A stand-in until there is a Blender model. */
export function createWinnie(): CharacterView {
  const { bones, index, list } = createRig(RIG)
  const object = new Group()
  const rig = skinned(sculptWinnie(index), characterMaterial(0.94, 0.95, GRAIN), bones.base, list)
  if (detectTier() !== 'low') furCoat(rig, characterMaterial(0.96, 0.35, GRAIN, { length: 0.016, strands: 420 }), 90000)
  object.add(rig)

  bones.head.scale.setScalar(1.12)
  bones.head.position.y -= 0.035
  const legs = LEGS.map(({ name, side, isRear, trot, gallop }) => {
    const upper = bones[`${name}Leg`]
    const lower = bones[`${name}Shin`]
    return { side, isRear, trot, gallop, upper, lower, paw: bones[`${name}Paw`], joint: upper.position.clone().sub(bones.root.position), upperLength: -lower.position.y, lowerLength: -bones[`${name}Paw`].position.y, home: new Vector3(upper.position.x, 0, upper.position.z) }
  })
  const ears = [{ side: 1, ear: bones.leftEar, tip: bones.leftEarTip, swing: new Spring(), flop: new Spring() }, { side: -1, ear: bones.rightEar, tip: bones.rightEarTip, swing: new Spring(), flop: new Spring() }]
  const grip = new Vector3()
  const target = new Vector3()
  const pace = new Vector3()
  const pole = new Vector3()
  const pose = { sit: 0, look: 0, jaw: 0.2, air: 0, blink: 0, joy: 0 }
  const wagMid = new Spring()
  const wagTip = new Spring()
  const bounce = new Spring()
  let cycle = 0
  let wag = 0
  let lastHeight: number | null = null

  return {
    object, grip,
    update(delta, { speed, isAirborne, gesture, look, elapsed }: Motion) {
      const climbing = clamp((object.position.y - (lastHeight ?? object.position.y)) / Math.max(delta, 1e-4), -10, 10)
      lastHeight = object.position.y
      const moving = smoothstep(0.05, 0.6, speed)
      const running = smoothstep(3.8, 6.2, speed)
      const isSitting = (gesture === 'sit' || gesture === 'pet') && moving < 0.2 && !isAirborne
      pose.sit = damp(pose.sit, isSitting ? 1 : 0, 7, delta)
      pose.air = damp(pose.air, isAirborne ? 1 : 0, 12, delta)
      pose.look = damp(pose.look, look, 6, delta)
      pose.joy = damp(pose.joy, gesture === 'pet' ? 1 : 0, 6, delta)
      const grounded = moving * (1 - pose.air)
      const still = 1 - moving

      // Stride: a trot on the diagonals, opening out into a bounding gallop.
      const cadence = 2.2 + 0.32 * Math.min(speed, 3.5) + 0.05 * Math.max(0, speed - 3.5)
      cycle = (cycle + delta * cadence * smoothstep(0.02, 0.4, speed)) % 1
      const duty = Math.min(mix(0.56, 0.34, smoothstep(0.5, 3, speed)), (0.24 * cadence) / Math.max(speed, 0.1))
      const stride = (duty * speed) / cadence
      const beat = Math.cos(cycle * 2 * TURN)
      const bound = Math.sin((cycle - 0.2) * TURN)
      const lift = bounce.chase((-beat * 0.01 * (1 - running) + bound * 0.045 * running) * grounded, 300, 22, delta)
      const breath = Math.sin(elapsed * 3.2) * still

      // Body: sitting tips the whole dog back onto her haunches.
      const pitch = -pose.sit * 0.62 + bound * 0.11 * running * grounded - pose.air * clamp(climbing * 0.07, -0.3, 0.3)
      bones.root.position.set(Math.sin(cycle * TURN) * 0.006 * grounded * (1 - running), ROOT_HEIGHT + lift - grounded * (0.022 + 0.02 * running) - pose.sit * 0.135, -pose.sit * 0.04)
      bones.root.rotation.set(pitch, Math.sin(cycle * TURN) * 0.035 * grounded * (1 - running), -Math.sin(cycle * TURN) * 0.03 * grounded * (1 - running))
      // The back arches and stretches with each bound.
      const flex = Math.cos((cycle - 0.2) * TURN) * 0.14 * running * grounded
      bones.rump.rotation.x = -flex - pose.sit * 0.12 + pose.air * 0.1
      bones.chest.rotation.x = flex + pose.sit * 0.14 - pose.air * 0.1
      bones.chest.scale.set(1 + breath * 0.012, 1 + breath * 0.012, 1)
      bones.root.updateMatrix()
      bones.rump.updateMatrix()
      bones.chest.updateMatrix()

      const tilt = Math.sin(elapsed * 0.6) * 0.09 * still + pose.joy * Math.sin(elapsed * 2.4) * 0.14
      bones.neck.rotation.set(pose.sit * 0.36 + moving * 0.3 + running * 0.25 - lift * 2 - pitch * 0.25, pose.look * 0.45, 0)
      bones.head.rotation.set(pose.sit * 0.12 - moving * 0.2 - running * 0.16 - pose.joy * 0.22 - pitch * 0.3 + Math.sin(elapsed * 1.1) * 0.02 * still, pose.look * 0.55, tilt)
      // 'read' is a mouth full of ball; otherwise she pants, harder when she has been running.
      const pant = gesture === 'read' ? 0 : Math.sin(elapsed * 9.5) * (0.035 + 0.03 * moving)
      pose.jaw = damp(pose.jaw, gesture === 'read' ? 0.62 : 0.34 + moving * 0.16 + running * 0.14 + pose.joy * 0.2, 9, delta)
      bones.jaw.rotation.x = pose.jaw + pant
      pose.blink = damp(pose.blink, (elapsed * 0.27) % 1 < 0.035 ? 1 : pose.joy * 0.6, 30, delta)
      bones.eyes.scale.y = 1 - 0.88 * pose.blink

      // Ears and tail trail behind whatever the body does.
      for (const { side, ear, tip, swing, flop } of ears) {
        const flap = swing.chase(moving * 0.28 + running * 0.5 - lift * 9 - pose.air * climbing * 0.12, 120, 9, delta)
        ear.rotation.set(flap * 0.7, 0, side * (0.05 + Math.max(0, flap) * 0.5 + pose.joy * 0.1 + Math.sin(elapsed * 0.6 + side) * 0.03 * still))
        tip.rotation.set(flop.chase(flap, 70, 7, delta) * 0.6, 0, side * Math.max(0, flop.value) * 0.5)
      }
      const eagerness = 6 + moving * 4 + pose.joy * 9 + (gesture === 'read' ? 4 : 0)
      wag += delta * eagerness
      const sweep = Math.sin(wag) * (0.34 + pose.joy * 0.2 - running * 0.14)
      bones.tail.rotation.set(-0.1 - running * 0.75 - moving * 0.2 + pose.sit * 0.55 + lift * 3, 0, sweep)
      bones.tailMid.rotation.set(-running * 0.3, 0, wagMid.chase(sweep, 160, 11, delta) * 0.9)
      bones.tailTip.rotation.set(-running * 0.25, 0, wagTip.chase(wagMid.value, 110, 9, delta) * 0.9)

      for (const leg of legs) {
        const { side, isRear, upper, lower, paw, home } = leg
        // Shoulders and hips ride on the body; paws are placed, and the joints between work themselves out.
        upper.position.copy(leg.joint).sub(isRear ? bones.rump.position : bones.chest.position).applyMatrix4(isRear ? bones.rump.matrix : bones.chest.matrix).applyMatrix4(bones.root.matrix)
        const offset = mix(leg.trot, leg.gallop, running)
        footfall((cycle + offset) % 1, duty, stride, 0.045 + 0.07 * running, 0, 0, pace)
        const swingTime = smoothstep(duty, 1, (cycle + offset) % 1)
        target.set(home.x, PAW_HEIGHT + pace.y * grounded, home.z + 0.015 + pace.z * grounded)
        // Sitting: hind paws tuck forward and out, front paws step back under the chest.
        if (isRear) target.set(mix(target.x, side * 0.15, pose.sit), target.y, mix(target.z, -0.09, pose.sit))
        else target.z -= pose.sit * 0.07
        // In the air: front legs reach ahead, hind legs trail.
        target.y += pose.air * (isRear ? 0.1 : 0.16)
        target.z += pose.air * (isRear ? -0.2 : 0.22)
        if (isRear) pole.set(side * pose.sit * 1.4, pose.sit * 0.6, -1 + pose.sit * 2)
        else pole.set(0, 0, 1)
        solveLimb(upper, lower, target, pole, leg.upperLength, leg.lowerLength, !isRear)
        // Paws stay level on the ground and flick back as they lift.
        paw.quaternion.setFromAxisAngle(ACROSS, lower.rotation.x).premultiply(upper.quaternion).invert()
        paw.rotateX(Math.sin(swingTime * Math.PI) * 0.7 * grounded + pose.air * (isRear ? 0.8 : -0.3))
      }
      object.updateMatrixWorld(true)
      grip.set(0, -0.012, 0.225).applyMatrix4(bones.head.matrixWorld)
    },
  }
}
