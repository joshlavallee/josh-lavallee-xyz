import { BoxGeometry, Color, Euler, ExtrudeGeometry, Group, Quaternion, Shape, SphereGeometry, Vector3 } from 'three'
import { clamp, damp, mix, smoothstep, wrapAngle } from '../../core/math'
import type { CharacterView, Gesture, Motion } from './characters'
import { characterMaterial, createRig, curve, Follower, footfall, type Sample, SkinBuilder, skinned, solveLimb, spread, Spring, type Triple, TURN } from './rig'

const SKIN = new Color('#f1c3a3')
const BLUSH = new Color('#e8937f')
const STUBBLE = new Color('#a88a7f')
const LIP = new Color('#b57b66')
const HAIR = new Color('#5c4231')
const JACKET = new Color('#1c1e26')
const TRIM = new Color('#121318')
const CUFF = new Color('#55645b')
const ZIP = new Color('#7d818c')
const TEE = new Color('#f7f6f1')
const SHORTS = new Color('#d6d2c7')
const CAP = new Color('#b7cde8')
const CAP_SHADE = new Color('#8ea8c8')
const LEATHER = new Color('#a9652f')
const BRASS = new Color('#d9b566')
const SHOE = new Color('#f5f5f2')
const SOLE = new Color('#e3e1da')
const TREAD = new Color('#b5a892')
const LACE = new Color('#cfd3da')
const LENS = new Color('#0b0c11')
const GLINT = new Color('#3b4658')
const OCARINA = new Color('#3f7fae')

const RIG = {
  root: [null, 0, 0.85, 0], pelvis: ['root', 0, 0.85, 0], spine: ['pelvis', 0, 0.92, 0], chest: ['spine', 0, 1.03, 0], neck: ['chest', 0, 1.255, -0.008], head: ['neck', 0, 1.325, 0],
  mouth: ['head', 0, 1.362, 0.1], ocarina: ['head', 0, 1.35, 0.2],
  leftArm: ['chest', 0.19, 1.195, 0], leftFore: ['leftArm', 0.19, 0.955, 0], leftHand: ['leftFore', 0.19, 0.73, 0], leftFingers: ['leftHand', 0.19, 0.67, 0],
  rightArm: ['chest', -0.19, 1.195, 0], rightFore: ['rightArm', -0.19, 0.955, 0], rightHand: ['rightFore', -0.19, 0.73, 0], rightFingers: ['rightHand', -0.19, 0.67, 0],
  leftThigh: ['root', 0.085, 0.85, 0], leftShin: ['leftThigh', 0.085, 0.465, 0], leftFoot: ['leftShin', 0.085, 0.085, 0],
  rightThigh: ['root', -0.085, 0.85, 0], rightShin: ['rightThigh', -0.085, 0.465, 0], rightFoot: ['rightShin', -0.085, 0.085, 0],
} as const
type BoneName = keyof typeof RIG
const HIP_HEIGHT = 0.85
const ANKLE_HEIGHT = 0.085
const CHEST_HEIGHT = 1.03
const [UPPER_ARM, FOREARM, THIGH, SHIN] = [0.245, 0.225, 0.385, 0.38]

/** The surface of the head, by direction: `around` from the nose, `up` from chin (-1) to crown (1). */
function skull(around: number, up: number, out: Vector3, scale = 1) {
  const ring = Math.sqrt(Math.max(0, 1 - up * up))
  let x = Math.sin(around * TURN) * ring * 0.133
  let z = Math.cos(around * TURN) * ring * 0.146
  if (up < 0) {
    // The jaw narrows and the chin comes forward a little.
    x *= 1 - 0.3 * (-up) ** 1.8
    z = z * (1 - 0.14 * (-up) ** 1.5) + 0.018 * up * up
  }
  if (z > 0) z *= 0.94
  return out.set(x * scale, 1.465 + up * (up > 0 ? 0.158 : 0.15) * scale, 0.002 + z * scale)
}

/** One lens of the sunglasses: straight along the brow, rounded below. */
function lensShape(side: number, grow: number) {
  const outline = new Shape()
  const corner = (x: number, y: number) => [side * x * grow, y * grow] as const
  outline.moveTo(...corner(-0.04, 0.025))
  outline.lineTo(...corner(0.046, 0.031))
  outline.quadraticCurveTo(...corner(0.056, 0.03), ...corner(0.053, 0.014))
  outline.quadraticCurveTo(...corner(0.05, -0.02), ...corner(0.03, -0.029))
  outline.quadraticCurveTo(...corner(0, -0.037), ...corner(-0.027, -0.028))
  outline.quadraticCurveTo(...corner(-0.043, -0.02), ...corner(-0.04, 0.025))
  return outline
}

function sculptJosh(bone: Record<BoneName, number>) {
  const skin = new SkinBuilder()
  const point = new Vector3()
  const facing = new Vector3()
  const torsoWidth = curve([0.7, 0.16], [0.72, 0.168], [0.775, 0.178], [0.9, 0.168], [1.05, 0.19], [1.15, 0.212], [1.2, 0.224], [1.235, 0.222], [1.255, 0.2], [1.27, 0.15], [1.283, 0.088], [1.3, 0.062])
  const torsoDepth = curve([0.7, 0.11], [0.72, 0.117], [0.775, 0.127], [0.9, 0.122], [1.05, 0.133], [1.15, 0.128], [1.2, 0.12], [1.235, 0.105], [1.255, 0.09], [1.27, 0.08], [1.283, 0.07], [1.3, 0.06])
  const torsoCentre = curve([0.7, 0.004], [1.05, 0.01], [1.2, 0], [1.3, -0.008])
  /** A point on the jacket, `push` metres proud of it. */
  const torso = (around: number, height: number, out: Vector3, push = 0) => {
    const sine = Math.sin(around * TURN)
    const cosine = Math.cos(around * TURN)
    return out.set(Math.sign(sine) * Math.abs(sine) ** 0.86 * (torsoWidth(height) + push), height, torsoCentre(height) + Math.sign(cosine) * Math.abs(cosine) ** 0.86 * (torsoDepth(height) + push))
  }
  // The figure was drawn with shorter legs; these stretch the legs and take the difference out of the waist.
  const longer = (height: number) => 0.085 + (height - 0.085) * 1.07
  const shorter = (height: number) => Math.max(height, 1.15 - (1.15 - height) * 0.884)
  const fromFront = (around: number) => Math.min(around, 1 - around)
  /** The jacket's open neckline: high round the back, a V at the zip. */
  const neckline = (around: number) => 1.283 - 0.08 * Math.max(0, 1 - fromFront(around) / 0.075) ** 1.25
  const bindTorso = (sample: Sample, height: number) => {
    if (height < 0.96) Object.assign(sample, { bone: bone.pelvis, other: bone.spine, blend: smoothstep(0.8, 0.94, height) })
    else Object.assign(sample, { bone: bone.spine, other: bone.chest, blend: smoothstep(0.97, 1.1, height) })
  }

  // Jacket: one piece from hem to neckline, with a tucked hem so the shorts come out of it cleanly.
  skin.surface([-0.03, ...spread(0, 0.07, 2), 0.075, ...spread(0.12, 0.5, 9), ...spread(0.54, 1, 12)], 44, (around, along, sample) => {
    const height = along <= 0.5 ? mix(0.72, 1.15, Math.max(along, 0) / 0.5) : mix(1.15, neckline(around), (along - 0.5) / 0.5)
    torso(around, height, sample.position, along < 0 ? -0.03 : 0)
    sample.position.y = shorter(sample.position.y) + (along < 0 ? 0.012 : 0)
    sample.colour.copy(along < 0.073 ? TRIM : JACKET).multiplyScalar(along < 0 ? 0.5 : 1)
    bindTorso(sample, height)
  })
  // Collar: a soft rolled band that stands round the neck and thins away to an edge down the V.
  const collarRise = (around: number) => 0.007 + 0.031 * smoothstep(0.02, 0.15, fromFront(around))
  skin.surface(spread(0, 1, 9), 44, (around, roll, sample) => {
    const up = Math.sin(roll * Math.PI) ** 0.7 * collarRise(around)
    torso(around, neckline(around), sample.position, 0.003 + Math.cos(roll * Math.PI) * 0.0065 - up * 0.4)
    sample.position.y += up - 0.006
    sample.colour.copy(JACKET).multiplyScalar(0.8 + 0.3 * Math.sin(roll * Math.PI))
    Object.assign(sample, { bone: bone.chest, other: bone.chest })
  })
  // Zip, its pull, and a small sprout for a badge.
  skin.tube(spread(0.725, 1.2, 14), 6, (height, centre) => { torso(0, height, centre, 0.001).y = shorter(height) }, (_, around) => 0.0035 + 0.003 * Math.abs(Math.cos(around * TURN)), (sample, height) => {
    sample.colour.copy(ZIP)
    sample.gloss = 0.5
    bindTorso(sample, height)
  })
  skin.solid(new BoxGeometry(0.012, 0.026, 0.008), ZIP, bone.chest, { at: [0, 1.19, torso(0, 1.19, point).z + 0.004], gloss: 0.6 })
  for (const [lean, shift] of [[0.6, -0.006], [-0.6, 0.006]]) skin.solid(new SphereGeometry(1, 10, 8), TEE, bone.chest, { at: [torso(0.085, 1.13, point, 0.001).x + shift, 1.13, point.z], turn: [0, 0.55, lean], scale: [0.0055, 0.013, 0.003] })

  // White tee: a crew neck under the collar.
  const teeTop = (around: number) => 1.292 - 0.03 * (0.5 + 0.5 * Math.cos(around * TURN))
  skin.surface(spread(0, 1, 6), 28, (around, along, sample) => {
    const height = mix(1.16, teeTop(around), along)
    torso(around, height, sample.position, -0.016)
    sample.position.x *= 0.8
    sample.colour.copy(TEE).multiplyScalar(0.86 + 0.14 * along)
    Object.assign(sample, { bone: bone.chest, other: bone.chest })
  })
  skin.tube(spread(0, 1, 28), 6, (around, centre) => { torso(around, teeTop(around), centre, -0.016).x *= 0.8 }, () => 0.006, (sample) => {
    sample.colour.copy(TEE)
    Object.assign(sample, { bone: bone.chest, other: bone.chest })
  }, [0, 1, 0])

  // Neck.
  skin.surface(spread(1.2, 1.37, 8), 16, (around, height, sample) => {
    sample.position.set(Math.sin(around * TURN) * 0.05, height, mix(-0.014, 0.004, (height - 1.2) / 0.17) + Math.cos(around * TURN) * 0.052)
    sample.colour.copy(SKIN).multiplyScalar(0.9)
    if (height < 1.285) Object.assign(sample, { bone: bone.chest, other: bone.neck, blend: smoothstep(1.22, 1.28, height) })
    else Object.assign(sample, { bone: bone.neck, other: bone.head, blend: smoothstep(1.295, 1.35, height) })
  })

  // Shorts: a seat, and a wide leg each.
  const seatWidth = curve([0.655, 0], [0.668, 0.08], [0.7, 0.136], [0.75, 0.16], [0.84, 0.156])
  const seatDepth = curve([0.655, 0], [0.668, 0.066], [0.7, 0.102], [0.75, 0.116], [0.84, 0.112])
  skin.surface([0.655, 0.661, 0.668, ...spread(0.685, 0.84, 7)], 28, (around, height, sample) => {
    sample.position.set(Math.sin(around * TURN) * seatWidth(height), height + 0.05, 0.004 + Math.cos(around * TURN) * seatDepth(height))
    sample.colour.copy(SHORTS).multiplyScalar(0.8 + 0.2 * smoothstep(0.66, 0.74, height))
    Object.assign(sample, { bone: bone.pelvis, other: bone.pelvis })
  })
  const limbs = [{ side: 1, arm: bone.leftArm, fore: bone.leftFore, hand: bone.leftHand, fingers: bone.leftFingers, thigh: bone.leftThigh, shin: bone.leftShin, foot: bone.leftFoot },
    { side: -1, arm: bone.rightArm, fore: bone.rightFore, hand: bone.rightHand, fingers: bone.rightFingers, thigh: bone.rightThigh, shin: bone.rightShin, foot: bone.rightFoot }]
  const quarter = (count: number) => spread(0, 1, count).slice(1).map((step) => Math.sin((step * Math.PI) / 2))
  const legRadius = curve([0.08, 0.036], [0.14, 0.037], [0.24, 0.05], [0.33, 0.058], [0.41, 0.052], [0.45, 0.054], [0.52, 0.062], [0.62, 0.072])
  const legCentre = curve([0.08, -0.004], [0.3, -0.014], [0.44, 0.005], [0.62, 0])
  const shoeWidth = curve([0, 0], [0.03, 0.55], [0.14, 0.86], [0.5, 1], [0.78, 0.97], [0.92, 0.72], [0.98, 0.4], [1, 0])
  const shoeHeight = curve([0, 0.05], [0.06, 0.098], [0.24, 0.118], [0.38, 0.104], [0.58, 0.074], [0.84, 0.058], [0.96, 0.046], [1, 0.03])
  const sleeveRadius = curve([0.776, 0.051], [0.9, 0.0555], [0.955, 0.0575], [1.05, 0.06], [1.195, 0.062])

  for (const { side, arm, fore, hand, fingers, thigh, shin, foot } of limbs) {
    const hipX = side * 0.085
    const bindLeg = (sample: Sample, height: number) => {
      if (height > 0.25) Object.assign(sample, { bone: shin, other: thigh, blend: smoothstep(0.39, 0.49, height) })
      else Object.assign(sample, { bone: shin, other: foot, blend: smoothstep(0.125, 0.07, height) })
    }
    // Shorts leg: rounded over the hip so it can swing inside the seat; the hem turns in to meet the thigh.
    skin.surface([0.535, 0.507, 0.5, ...spread(0.53, 0.8, 7), ...quarter(5).map((rise) => 0.8 + rise * 0.076)], 20, (around, height, sample) => {
      const radius = height === 0.535 ? 0.072 : height === 0.507 ? 0.086 : height <= 0.8 ? mix(0.096, 0.076, smoothstep(0.6, 0.78, height)) : 0.076 * Math.sqrt(Math.max(0, 1 - ((height - 0.8) / 0.076) ** 2))
      sample.position.set(hipX + side * 0.004 + Math.sin(around * TURN) * radius, longer(height), Math.cos(around * TURN) * radius * 1.07)
      sample.colour.copy(SHORTS).multiplyScalar(height === 0.535 ? 0.5 : 1)
      Object.assign(sample, { bone: thigh, other: thigh })
    })
    // Leg, sock and trainer.
    skin.surface(spread(0.09, 0.62, 22), 16, (around, height, sample) => {
      sample.position.set(hipX + Math.sin(around * TURN) * legRadius(height), longer(height), legCentre(height) + Math.cos(around * TURN) * legRadius(height) * 1.06)
      sample.colour.copy(SKIN).multiplyScalar(height > 0.5 ? 0.82 : 1)
      bindLeg(sample, height)
    })
    skin.surface([0.07, 0.1, 0.13, 0.146, 0.152, 0.148], 16, (around, height, sample) => {
      const cling = height === 0.148 ? 0.001 : height > 0.14 ? 0.0085 : 0.006
      sample.position.set(hipX + Math.sin(around * TURN) * (legRadius(height) + cling), longer(height), legCentre(height) + Math.cos(around * TURN) * (legRadius(height) * 1.06 + cling))
      sample.colour.copy(TEE)
      bindLeg(sample, height)
    })
    const shoe = (isSole: boolean) => skin.surface(spread(0, 1, 18).map((step) => 0.5 - 0.5 * Math.cos(step * Math.PI)), 20, (around, along, sample) => {
      const sine = -Math.sin(around * TURN)
      const cosine = Math.cos(around * TURN)
      const width = shoeWidth(along) * (isSole ? 0.05 : 0.046)
      const pinch = Math.min(1, shoeWidth(along) / 0.5)
      const top = shoeHeight(along)
      const height = isSole ? 0.016 + 0.016 * Math.sign(cosine) * Math.abs(cosine) ** 0.35 * pinch : cosine >= 0 ? 0.026 + (top - 0.026) * cosine ** 0.8 : 0.026 * (1 - (-cosine) ** 0.6 * pinch)
      sample.position.set(hipX + Math.sign(sine) * Math.abs(sine) ** (isSole ? 0.6 : 0.8) * width, height, -0.084 + along * (isSole ? 0.256 : 0.25))
      sample.colour.copy(isSole ? (cosine < -0.5 ? TREAD : SOLE) : SHOE)
      if (!isSole && along < 0.1 && cosine > 0.2) sample.colour.copy(CAP)
      Object.assign(sample, { bone: foot, other: foot })
    })
    shoe(true)
    shoe(false)
    for (const [along, drop] of [[0.5, 0], [0.57, 0.012], [0.64, 0.022], [0.71, 0.03]]) skin.solid(new BoxGeometry(0.046, 0.007, 0.011), LACE, foot, { at: [hipX, 0.089 - drop, -0.084 + along * 0.25], turn: [0.42, 0, 0] })

    // Sleeve: rounded into the shoulder, with a ribbed cuff that turns in at the wrist.
    const shoulderX = side * 0.19
    skin.surface([0.752, 0.741, 0.744, 0.775, ...spread(0.7765, 1.195, 17), ...quarter(6).map((rise) => 1.195 + rise * 0.07)], 16, (around, height, sample) => {
      // Above the joint the sleeve leans in and melts into the slope of the shoulder, so no seam stands out.
      const rise = Math.max(0, (height - 1.195) / 0.07)
      const radius = height === 0.752 ? 0.03 : height === 0.741 ? 0.043 : height < 0.776 ? 0.0475 : height <= 1.195 ? sleeveRadius(height) : 0.062 * Math.sqrt(Math.max(0, 1 - rise * rise))
      sample.position.set(shoulderX - side * 0.05 * rise * rise + Math.sin(around * TURN) * radius, height, Math.cos(around * TURN) * radius)
      sample.colour.copy(height < 0.776 ? CUFF : JACKET).multiplyScalar(height === 0.752 ? 0.5 : 1)
      if (rise > 0) {
        // Shade the cap as the jacket beneath it is shaded.
        const [wide, deep] = [torsoWidth(height), torsoDepth(height)]
        const { x, z } = sample.position
        const [acrossShare, depthShare] = [Math.abs(x / wide) ** 2.33, Math.abs((z - torsoCentre(height)) / deep) ** 2.33]
        facing.set(acrossShare / x, -(acrossShare * (torsoWidth(height + 0.002) - wide) / wide + depthShare * (torsoDepth(height + 0.002) - deep) / deep) / 0.002, depthShare / (z - torsoCentre(height) || 1e-6)).normalize()
        const ring = Math.sqrt(Math.max(0, 1 - rise * rise))
        sample.facing = facing.lerp(point.set(Math.sin(around * TURN) * ring, rise, Math.cos(around * TURN) * ring), 1 - smoothstep(0.05, 0.5, rise)).normalize().clone()
      }
      if (height > 1.15) Object.assign(sample, { bone: arm, other: bone.chest, blend: 0.8 * smoothstep(1.17, 1.25, height) })
      else Object.assign(sample, { bone: fore, other: arm, blend: smoothstep(0.905, 1.005, height) })
    })
    // Hand: a palm facing the leg, four curled fingers and a thumb.
    const palmThick = curve([0.655, 0], [0.662, 0.012], [0.68, 0.0165], [0.72, 0.017], [0.745, 0.024], [0.77, 0.026])
    const palmWide = curve([0.655, 0], [0.662, 0.03], [0.68, 0.038], [0.71, 0.039], [0.745, 0.029], [0.77, 0.027])
    skin.surface([0.655, 0.658, 0.662, ...spread(0.672, 0.77, 7)], 14, (around, height, sample) => {
      sample.position.set(shoulderX + Math.sin(around * TURN) * palmThick(height), height, 0.003 + Math.cos(around * TURN) * palmWide(height))
      sample.colour.copy(SKIN)
      Object.assign(sample, { bone: hand, other: hand })
    })
    for (const [offset, length, girth] of [[0.031, 0.056, 0.0092], [0.0115, 0.063, 0.0096], [-0.0085, 0.057, 0.0092], [-0.027, 0.045, 0.0082]]) {
      skin.tube(spread(-0.15, 1, 7), 8, (along, centre) => {
        const curl = 0.15 + 0.45 * along
        centre.set(shoulderX - side * length * along * Math.sin(curl), 0.675 - length * along * Math.cos(curl), offset + 0.003)
      }, (along) => girth * (1 - 0.2 * Math.max(along, 0)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (along - 0.8) / 0.2) ** 2)), (sample) => {
        sample.colour.copy(SKIN)
        Object.assign(sample, { bone: fingers, other: fingers })
      }, [0, 0, 1])
    }
    skin.tube(spread(-0.2, 1, 6), 8, (along, centre) => centre.set(shoulderX - side * (0.004 + 0.02 * along), 0.728 - 0.046 * along, 0.03 + 0.03 * along), (along) => 0.0118 * (1 - 0.15 * Math.max(along, 0)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (along - 0.75) / 0.25) ** 2)), (sample) => {
      sample.colour.copy(SKIN)
      Object.assign(sample, { bone: hand, other: hand })
    })
  }

  // Head, painted with a little warmth in the cheeks and shade under the cap.
  const onHead = { bone: bone.head, other: bone.head }
  skin.surface(spread(0, 1, 30).map((step) => -Math.cos(step * Math.PI)), 40, (around, up, sample) => {
    skull(around, up, sample.position)
    const { x, y, z } = sample.position
    // A day's stubble: along the jaw from the sideburns, and up round the mouth.
    const beard = mix(-0.16, -0.4, smoothstep(0.24, 0.1, fromFront(around)))
    const cheek = Math.exp(-((Math.abs(x) - 0.07) ** 2 + (y - 1.4) ** 2 + (z - 0.1) ** 2) / 0.03 ** 2)
    sample.colour.copy(SKIN).lerp(STUBBLE, 0.6 * smoothstep(beard, beard - 0.22, up) * smoothstep(-0.03, 0.04, z) * (1 - 0.5 * Math.exp(-((x / 0.05) ** 2 + ((y - 1.372) / 0.014) ** 2)))).lerp(BLUSH, cheek * 0.42).multiplyScalar(1 - 0.14 * smoothstep(0.2, 0.36, up))
    Object.assign(sample, onHead)
  })
  for (const side of [-1, 1]) {
    // Ears: a rim round a shallow bowl, standing a little off the head at the back.
    skull(side * 0.262, -0.13, point)
    skin.surface(spread(0, 1, 12).map((step) => -Math.cos(step * Math.PI)), 16, (around, up, sample) => {
      const ring = Math.sqrt(Math.max(0, 1 - up * up))
      const tall = Math.cos(around * TURN) * ring
      const forward = Math.sin(around * TURN) * ring * (0.88 + 0.12 * tall)
      const bowl = up > 0 ? up * (1 - smoothstep(0.3, 0.85, ring)) : 0
      sample.position.set(point.x + side * (0.003 + up * 0.011 - bowl * 0.014 + (1 - forward) * 0.007), point.y + 0.002 + tall * 0.031, point.z - 0.006 + forward * 0.022 - tall * 0.004)
      sample.colour.copy(SKIN).lerp(BLUSH, 0.2 + 0.4 * bowl)
      Object.assign(sample, onHead)
    }, side < 0)
    // Brows, showing over the frames.
    skin.tube(spread(0, 1, 8), 6, (along, centre) => skull(side * (0.03 + 0.09 * along), 0.215 + 0.03 * Math.sin(along * 2.4), centre, 1.006), (along) => 0.0058 * Math.sqrt(Math.max(0, 1 - (2 * along - 1) ** 4)), (sample) => {
      sample.colour.copy(HAIR)
      Object.assign(sample, onHead)
    }, [0, 1, 0])
  }
  // Nose: narrow at the bridge, rounder at the tip.
  skull(0, -0.27, point)
  skin.solid(new SphereGeometry(1, 16, 14), SKIN, bone.head, { at: [0, point.y + 0.012, point.z - 0.006], scale: [0.019, 0.034, 0.028], tint: (place, colour) => {
    const tip = smoothstep(0.03, -0.02, place.y - point.y - 0.012)
    place.x *= 0.55 + 0.45 * tip
    place.z += (place.z - point.z) * (tip - 0.6) * 0.5
    colour.lerp(BLUSH, tip * 0.22)
  } })
  // A closed, slightly lopsided smile.
  skin.tube(spread(-1, 1, 14), 6, (along, centre) => skull(along * 0.066, -0.64 + 0.085 * along * along + 0.012 * along, centre, 1.003), (along) => 0.0036 * Math.sqrt(Math.max(0, 1 - along ** 4)), (sample) => {
    sample.colour.copy(LIP)
    Object.assign(sample, onHead)
  }, [0, 1, 0])
  // An open grin for big moments; its bone shrinks it out of sight the rest of the time.
  skin.solid(new SphereGeometry(1, 16, 12), new Color('#4a1a20'), bone.mouth, { at: [0, 1.357, 0.118], scale: [0.03, 0.019, 0.012], tint: (place) => { if (place.y > 1.357) place.y = 1.357 + (place.y - 1.357) * 0.35 } })
  skin.solid(new BoxGeometry(0.04, 0.007, 0.006), TEE, bone.mouth, { at: [0, 1.36, 0.127] })
  skin.solid(new SphereGeometry(1, 10, 8), new Color('#e0717c'), bone.mouth, { at: [0, 1.345, 0.124], scale: [0.015, 0.006, 0.008] })

  // Hair: short at the back and sides, with sideburns, and a tuft for the gap in the cap.
  const hairline = curve([0, 0.5], [0.1, 0.47], [0.15, 0.36], [0.18, 0.14], [0.2, -0.04], [0.218, -0.1], [0.236, -0.04], [0.256, 0.07], [0.3, 0.06], [0.36, -0.22], [0.5, -0.4])
  skin.surface(spread(0, 1, 12), 80, (around, along, sample) => {
    const edge = hairline(fromFront(around))
    skull(around, mix(edge, 1, along ** 0.8), sample.position, 1.004 + 0.034 * smoothstep(0, 0.25, along))
    sample.colour.copy(HAIR).multiplyScalar(0.86 + 0.28 * Math.abs(Math.sin(around * 61) * Math.sin(around * 23 + along * 5)))
    sample.fuzz = 0.5
    Object.assign(sample, onHead)
  })
  skin.solid(new SphereGeometry(1, 18, 12), HAIR, bone.head, { at: [0, 1.532, 0.094], turn: [-0.25, 0, 0], scale: [0.07, 0.026, 0.04], tint: (place, colour) => colour.multiplyScalar(0.9 + 0.25 * Math.abs(Math.sin(place.x * 260))) })

  // Backwards cap: crown, arch and leather strap in front, peak behind. It sits tipped back.
  const capTilt = -0.13
  const tip = (place: Vector3) => {
    const { y, z } = place
    return place.set(place.x, 1.498 + y * Math.cos(capTilt) - z * Math.sin(capTilt), -0.006 + y * Math.sin(capTilt) + z * Math.cos(capTilt))
  }
  const crown = (around: number, polar: number, out: Vector3, scale = 1) => out.set(Math.sin(around * TURN) * Math.sin(polar) * 0.1435 * scale, Math.cos(polar) * 0.141 * scale, Math.cos(around * TURN) * Math.sin(polar) * 0.155 * scale)
  const capEdge = (around: number) => 1.66 - 0.42 * (1 - smoothstep(0.02, 0.072, fromFront(around)))
  skin.surface([-0.05, ...spread(0, 1, 16)], 60, (around, along, sample) => {
    tip(crown(around, capEdge(around) * (1 - Math.max(along, 0)), sample.position, along < 0 ? 0.955 : 1))
    const seam = Math.abs(Math.sin((around + 1 / 12) * 6 * Math.PI))
    sample.colour.copy(CAP).lerp(CAP_SHADE, along < 0 ? 0.9 : along < 0.03 ? 0.5 : 0.35 * (1 - smoothstep(0, 0.12, seam)) + 0.12 * (1 - along))
    Object.assign(sample, onHead)
  })
  skin.solid(new SphereGeometry(0.013, 10, 6), CAP_SHADE, bone.head, { at: tip(point.set(0, 0.142, 0)).toArray() })
  // The peak: a curved tongue, thick enough to have an edge.
  skin.surface(spread(-1, 1, 20), 10, (loop, across, sample) => {
    const outward = 1 - Math.abs(2 * loop - 1)
    const around = 0.5 + across * 0.175
    crown(around, 1.6, sample.position, 0.99)
    const length = 0.125 * Math.max(0, 1 - Math.abs(across) ** 2.6) ** 0.7 * outward
    sample.position.x += Math.sin(around * TURN) * length * 0.9
    sample.position.z += Math.cos(around * TURN) * length
    sample.position.y += -0.012 - length * 0.16 - across * across * 0.022 * outward + (loop < 0.5 ? 0.0045 : -0.0045) * Math.min(1, outward * 6)
    tip(sample.position)
    sample.colour.copy(CAP).lerp(CAP_SHADE, loop < 0.5 ? 0.1 : 0.75)
    Object.assign(sample, onHead)
  }, true)
  // Strap across the arch, with a brass buckle.
  skin.tube(spread(-0.092, 0.092, 16), 8, (around, centre) => tip(crown(around, 1.6, centre, 1.008)), (_, around) => 0.0018 + 0.0072 * Math.abs(Math.cos(around * TURN)), (sample) => {
    sample.colour.copy(LEATHER)
    Object.assign(sample, onHead)
  }, [0, 1, 0])
  tip(crown(0.045, 1.6, point, 1.022))
  skin.solid(new BoxGeometry(0.016, 0.024, 0.006), BRASS, bone.head, { at: point.toArray(), turn: [0, 0.3, 0], gloss: 0.7 })

  // Sunglasses: slim dark frames that wrap the face, glossy lenses with a glint, arms running back over the ears.
  const hinge = new Vector3()
  for (const side of [-1, 1]) {
    const place = { at: [side * 0.052, 1.458, 0.131] as Triple, turn: [0.03, side * 0.36, 0] as Triple }
    skin.solid(new ExtrudeGeometry(lensShape(side, 0.8), { depth: 0.005, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 8 }), TRIM, bone.head, { ...place, gloss: 0.55 })
    skin.solid(new ExtrudeGeometry(lensShape(side, 0.725), { depth: 0.0068, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1, curveSegments: 8 }), LENS, bone.head, { ...place, gloss: 1, tint: (spot, colour) => {
      colour.lerp(GLINT, clamp(0.25 + (spot.y - 1.458) * 9 + Math.exp(-((((spot.x * side - 0.05) * 0.8 + (spot.y - 1.46)) / 0.007) ** 2)) * 0.9, 0, 1))
    } })
    skin.tube(spread(0, 1, 9), 6, (along, centre) => {
      skull(side * mix(0.122, 0.262, along), mix(0.07, 0.06, along * along), centre, 1.03)
      centre.lerp(hinge.set(side * 0.092, 1.475, 0.118), 1 - smoothstep(0, 0.3, along))
    }, (along) => 0.0034 * Math.sqrt(Math.max(0, 1 - Math.max(0, (along - 0.85) / 0.15) ** 2)), (sample) => {
      sample.colour.copy(TRIM)
      sample.gloss = 0.55
      Object.assign(sample, onHead)
    }, [0, 1, 0])
  }
  skin.tube(spread(-1, 1, 7), 6, (along, centre) => centre.set(along * 0.024, 1.47 + 0.004 * (1 - along * along), 0.1365 + 0.004 * (1 - along * along)), () => 0.0032, (sample) => {
    sample.colour.copy(TRIM)
    sample.gloss = 0.55
    Object.assign(sample, onHead)
  }, [0, 1, 0])

  // Ocarina, kept at nothing until it is played.
  skin.solid(new SphereGeometry(1, 16, 12), OCARINA, bone.ocarina, { at: [0, 1.35, 0.2], turn: [0, 0, 0.2], scale: [0.058, 0.03, 0.036], gloss: 0.6, tint: (place, colour) => colour.multiplyScalar(0.8 + (place.y - 1.32) * 8) })
  skin.solid(new SphereGeometry(1, 10, 8), OCARINA, bone.ocarina, { at: [0, 1.366, 0.168], turn: [-0.5, 0, 0], scale: [0.013, 0.012, 0.03], gloss: 0.6 })
  for (const [x, y] of [[-0.03, 1.352], [-0.008, 1.357], [0.016, 1.36], [0.036, 1.362]]) skin.solid(new SphereGeometry(0.0045, 8, 6), TRIM, bone.ocarina, { at: [x, y + 0.004, 0.232] })
  return skin.build()
}

/** A way of standing: where the hips, hands and feet go. Hands are placed as if the chest stood upright. */
interface Stance {
  hips: Triple
  lean: number
  twist: number
  nod: number
  tilt: number
  hands: readonly [Triple, Triple]
  elbows: readonly [Triple, Triple]
  feet: readonly [Triple, Triple]
  heels: readonly [number, number]
  curl: number
  grin: number
  snap: number
}
const STAND: Stance = { hips: [0, 0, 0], lean: 0, twist: 0, nod: 0, tilt: 0, hands: [[0.262, 0.752, 0.04], [-0.262, 0.752, 0.04]], elbows: [[0.5, 0, -1], [-0.5, 0, -1]], feet: [[0.095, 0, 0], [-0.095, 0, 0]], heels: [0, 0], curl: 0.35, grin: 0, snap: 1 }
const KNEEL: Stance = { ...STAND, hips: [0, -0.37, -0.04], lean: 0.3, feet: [[0.11, 0, 0.26], [-0.1, 0.025, -0.33]], heels: [0, 1.25], hands: [[0.16, 0.9, 0.27], [-0.15, 0.9, 0.2]], elbows: [[1, 0, -0.6], [-1, 0, -0.6]] }
const STANCES: Record<Gesture, Stance> = {
  none: STAND,
  sit: KNEEL,
  // Down on one knee with a hand out to where her head will be: she sits about 0.9 m ahead, facing him.
  pet: { ...KNEEL, hips: [0, -0.34, 0.03], lean: 0.5, nod: 0.25, hands: [[0.15, 0.93, 0.3], [-0.02, 1.455, 0.5]], elbows: [KNEEL.elbows[0], [-1, 0.2, -0.4]], curl: 0.15, grin: 0.7 },
  // Chin in hand, the other arm across to prop the elbow.
  read: { ...STAND, hips: [0.022, -0.008, 0], tilt: 0.07, nod: 0.06, twist: -0.06, hands: [[-0.09, 1.0, 0.17], [-0.035, 1.215, 0.165]], elbows: [[0.7, -0.6, -0.3], [-0.5, -1, 0.1]], curl: 0.9 },
  flute: { ...STAND, nod: 0.1, hands: [[0.09, 1.3, 0.2], [-0.09, 1.31, 0.2]], elbows: [[1, -0.7, 0], [-1, -0.7, 0]], curl: 1.1 },
  // Held high, the way a prize should be.
  cheer: { ...STAND, hips: [0, 0.012, 0], lean: -0.07, nod: -0.3, hands: [[0.1, 1.72, 0.03], [-0.1, 1.72, 0.03]], elbows: [[1, 0, -0.35], [-1, 0, -0.35]], heels: [0.3, 0.3], curl: 0.1, grin: 1, snap: 1.5 },
  throw: STAND,
}
// A throw in three beats: the arm draws back over the shoulder, whips through, and swings on across the body.
const WIND_UP: Stance = { ...STAND, hips: [0, -0.02, -0.03], lean: -0.12, twist: -0.5, nod: -0.05, hands: [[0.22, 1.22, 0.34], [-0.3, 1.47, -0.3]], elbows: [[1, -0.4, 0], [-1, 0.1, -0.7]], feet: [[0.095, 0, 0.12], [-0.095, 0, -0.12]], heels: [0.2, 0], curl: 0.6, grin: 0.3, snap: 3 }
const RELEASE: Stance = { ...STAND, lean: 0.2, twist: 0.3, hands: [[0.3, 0.92, -0.08], [-0.1, 1.5, 0.36]], elbows: [[1, 0, -1], [-1, 0.6, -0.3]], feet: [[0.095, 0, 0.16], [-0.095, 0, -0.14]], heels: [0, 0.5], curl: 0, grin: 0.5, snap: 3.4 }
const FOLLOW: Stance = { ...RELEASE, lean: 0.3, twist: 0.6, hands: [[0.3, 0.95, -0.14], [0.12, 0.92, 0.3]], snap: 1.8 }
const RISE: Stance = { ...STAND, lean: 0.06, hands: [[0.27, 1.4, 0.2], [-0.3, 1.02, -0.1]], elbows: [[1, -0.5, -0.4], [-1, 0, -1]], feet: [[0.09, 0.26, 0.13], [-0.09, 0.1, -0.12]], heels: [0.3, 0.9], curl: 0.1, grin: 0.4, snap: 1.7 }
const FALL: Stance = { ...RISE, lean: -0.04, hands: [[0.38, 1.16, 0.06], [-0.38, 1.16, 0.06]], elbows: [[1, -0.4, -0.6], [-1, -0.4, -0.6]], feet: [[0.1, 0.1, 0.1], [-0.1, 0.05, -0.06]], heels: [0.35, 0.5] }

/** Josh as a storybook figure: backwards cap, dark glasses, black track jacket, white trainers. A stand-in until there is a Blender model. */
export function createJosh(): CharacterView {
  const { bones, index, list } = createRig(RIG)
  const object = new Group()
  object.add(skinned(sculptJosh(index), characterMaterial(0.8, 0.9, 240), bones.root, list))
  bones.head.scale.setScalar(1.08)
  for (const hand of [bones.leftHand, bones.rightHand]) hand.scale.setScalar(1.15)

  const sides = [
    { side: 1, arm: bones.leftArm, fore: bones.leftFore, hand: bones.leftHand, fingers: bones.leftFingers, thigh: bones.leftThigh, shin: bones.leftShin, foot: bones.leftFoot, reach: new Follower(), elbow: new Vector3(), step: new Vector3(), heel: 0 },
    { side: -1, arm: bones.rightArm, fore: bones.rightFore, hand: bones.rightHand, fingers: bones.rightFingers, thigh: bones.rightThigh, shin: bones.rightShin, foot: bones.rightFoot, reach: new Follower(), elbow: new Vector3(), step: new Vector3(), heel: 0 },
  ]
  sides.forEach((limb, order) => {
    limb.reach.value.fromArray(STAND.hands[order])
    limb.elbow.fromArray(STAND.elbows[order])
    limb.step.fromArray(STAND.feet[order])
  })
  const grip = new Vector3()
  const goal = new Vector3()
  const target = new Vector3()
  const pace = new Vector3()
  const kneeAim = new Vector3()
  const footTurn = new Quaternion()
  const legTurn = new Quaternion()
  const footAngles = new Euler(0, 0, 0, 'YXZ')
  const hips = new Vector3()
  const pose = { lean: 0, twist: 0, nod: 0, tilt: 0, curl: 0.35, grin: 0, look: 0, air: 0, play: 0 }
  const lean = new Spring()
  const bank = new Spring()
  const dip = new Spring()
  let cycle = 0
  let age = 0
  let lastGesture: Gesture = 'none'
  let last: { heading: number; height: number; speed: number; airborne: boolean } | null = null

  return {
    object, grip,
    update(delta, { speed, isAirborne, gesture, look, elapsed }: Motion) {
      const step = Math.max(delta, 1e-4)
      last ??= { heading: object.rotation.y, height: object.position.y, speed, airborne: isAirborne }
      const turning = clamp(wrapAngle(object.rotation.y - last.heading) / step, -5, 5)
      const climbing = clamp((object.position.y - last.height) / step, -12, 12)
      const surge = clamp((speed - last.speed) / step, -25, 25)
      if (last.airborne && !isAirborne) dip.kick(-1.5)
      Object.assign(last, { heading: object.rotation.y, height: object.position.y, speed, airborne: isAirborne })
      age = gesture === lastGesture ? age + delta : 0
      lastGesture = gesture

      const moving = smoothstep(0.05, 0.7, speed)
      const jogging = smoothstep(1, 3, speed)
      const running = smoothstep(3.4, 5.8, speed)
      const act: Gesture = moving < 0.5 || gesture === 'throw' ? gesture : 'none'
      const stance = isAirborne ? (climbing > -1 ? RISE : FALL) : act === 'throw' ? (age < 0.12 ? WIND_UP : age < 0.3 ? RELEASE : FOLLOW) : STANCES[act]
      const rate = 9 * stance.snap
      pose.air = damp(pose.air, isAirborne ? 1 : 0, 14, delta)
      const grounded = moving * (1 - pose.air)

      // Stride: quick short steps, the planted foot keeping pace with the ground.
      const cadence = 1.25 + 0.167 * speed
      cycle = (cycle + delta * cadence * smoothstep(0.02, 0.4, speed)) % 1
      const duty = mix(0.6, 0.36, smoothstep(0.5, 3, speed)) - 0.11 * smoothstep(3, 6.4, speed)
      const stride = Math.min((duty * speed) / cadence, 0.8)
      const swing = Math.cos(cycle * TURN)
      const bob = -Math.cos((cycle - duty / 2) * 2 * TURN) * (mix(-0.01, 0.008, jogging) + 0.02 * running) * grounded

      // Whole-body pose, eased towards the stance.
      hips.set(damp(hips.x, stance.hips[0], rate, delta), damp(hips.y, stance.hips[1], rate, delta), damp(hips.z, stance.hips[2], rate, delta))
      pose.lean = damp(pose.lean, stance.lean, rate, delta)
      pose.twist = damp(pose.twist, stance.twist, rate * 1.4, delta)
      pose.nod = damp(pose.nod, stance.nod, rate, delta)
      pose.tilt = damp(pose.tilt, stance.tilt, rate, delta)
      pose.curl = damp(pose.curl, stance.curl + running * 0.5, rate, delta)
      pose.grin = damp(pose.grin, stance.grin, 14, delta)
      pose.look = damp(pose.look, look, 7, delta)
      pose.play = damp(pose.play, act === 'flute' ? 1 : 0, 12, delta)
      const still = 1 - moving
      const breath = Math.sin(elapsed * 1.7)
      const sway = Math.sin(elapsed * 0.53) * still * (act === 'none' ? 1 : 0.3)
      const music = Math.sin(elapsed * 3.1) * pose.play
      const drive = lean.chase(clamp(surge * 0.012, -0.16, 0.2) + moving * (0.04 + jogging * 0.05 + running * 0.16), 110, 15, delta)
      const roll = bank.chase(clamp(-turning * speed * 0.022, -0.3, 0.3), 80, 13, delta)
      dip.chase(0, 150, 13, delta)

      bones.root.position.set(hips.x + sway * 0.016 + swing * 0.008 * grounded + music * 0.012, HIP_HEIGHT + hips.y + bob + dip.value - grounded * (0.008 + 0.008 * jogging + 0.035 * running) - Math.abs(sway) * 0.004, hips.z + drive * 0.1)
      bones.pelvis.rotation.set(pose.lean * 0.3 + drive * 0.3, pose.twist * 0.25 - swing * (0.07 + 0.07 * running) * grounded, roll * 0.5 - sway * 0.03 - swing * 0.03 * grounded)
      bones.spine.rotation.set(pose.lean * 0.35 + drive * 0.35, pose.twist * 0.3 + swing * (0.1 + 0.1 * running) * grounded, roll * 0.3 + sway * 0.03 + music * 0.03)
      bones.chest.rotation.set(pose.lean * 0.35 + drive * 0.35 + breath * 0.012 * still, pose.twist * 0.45 + swing * (0.1 + 0.12 * running) * grounded, roll * 0.2 + sway * 0.02)
      bones.chest.scale.setScalar(1 + breath * 0.008 * still)
      bones.neck.rotation.set(pose.nod * 0.4 - pose.lean * 0.3 - drive * 0.4, pose.look * 0.35 - pose.twist * 0.4, pose.tilt * 0.4 - roll * 0.4)
      bones.head.rotation.set(pose.nod * 0.6 - pose.lean * 0.35 - drive * 0.3 + Math.sin(elapsed * 0.9 + 1) * 0.02 * still + Math.abs(music) * 0.05, pose.look * 0.65 - pose.twist * 0.4 - swing * 0.13 * grounded, pose.tilt * 0.6 - roll * 0.3 + music * 0.05)
      bones.mouth.scale.setScalar(Math.max(pose.grin, 0.02))
      bones.ocarina.scale.setScalar(Math.max(pose.play, 0.001))

      for (let order = 0; order < 2; order++) {
        const limb = sides[order]
        const { side } = limb
        // Arms: springy hands, with the swing of the stride laid over the top.
        limb.reach.chase(goal.fromArray(stance.hands[order]), 170 * stance.snap, 19 * Math.sqrt(stance.snap), delta)
        limb.elbow.lerp(goal.fromArray(stance.elbows[order]), 1 - Math.exp(-rate * delta))
        const busy = act === 'throw' ? 1 : 0
        const arc = -side * Math.cos((cycle - 0.05) * TURN) * (0.3 + 0.3 * jogging + 0.45 * running)
        const length = mix(0.45, 0.4, jogging) - 0.09 * running
        const carry = grounded * (1 - busy)
        target.copy(limb.reach.value)
        target.x += (side * (0.26 - 0.07 * Math.max(0, Math.sin(arc))) - STAND.hands[order][0]) * carry
        target.y += (1.2 - length * Math.cos(arc) + 0.05 * running - STAND.hands[order][1]) * carry + breath * 0.004 * still
        target.z += (length * Math.sin(arc) + 0.03 - STAND.hands[order][2]) * carry
        if (act === 'pet' && side < 0) target.y += Math.sin(elapsed * 9) * 0.035
        if (act === 'flute') target.y += Math.sin(elapsed * 3.1 + side) * 0.006
        target.y -= CHEST_HEIGHT
        solveLimb(limb.arm, limb.fore, target, limb.elbow, UPPER_ARM, FOREARM, false)
        limb.hand.rotation.set(-0.1 - pose.curl * 0.15, 0, side * pose.curl * 0.12)
        limb.fingers.rotation.z = -side * (pose.curl * 1.1 + (act === 'flute' ? Math.sin(elapsed * 11 + side * 2) * 0.2 : 0))

        // Legs: feet are placed, and the knees work out the rest.
        limb.step.lerp(goal.fromArray(stance.feet[order]), 1 - Math.exp(-rate * 1.3 * delta))
        limb.heel = damp(limb.heel, stance.heels[order], rate * 1.3, delta)
        const pitch = footfall((cycle + (side > 0 ? 0 : 0.5)) % 1, duty, stride, 0.035 + 0.04 * jogging + 0.14 * running, 0.45 + 0.4 * running, 0.25 * jogging + 0.55 * running, pace)
        target.set(mix(limb.step.x, side * 0.085, grounded), ANKLE_HEIGHT + mix(limb.step.y, pace.y, grounded) + 0.11 * Math.sin(limb.heel) * (1 - grounded), mix(limb.step.z, pace.z - 0.05, grounded)).sub(bones.root.position)
        solveLimb(limb.thigh, limb.shin, target, kneeAim.set(side * 0.12, 0, 1), THIGH, SHIN, true)
        footTurn.setFromEuler(footAngles.set(mix(limb.heel, pitch, grounded), side * 0.14 * (1 - grounded), 0))
        limb.foot.quaternion.copy(legTurn.setFromAxisAngle(pace.set(1, 0, 0), limb.shin.rotation.x).premultiply(limb.thigh.quaternion).invert()).multiply(footTurn)
      }
      object.updateMatrixWorld(true)
      grip.set(0.04, -0.09, 0.02).applyMatrix4(bones.rightHand.matrixWorld)
    },
  }
}
