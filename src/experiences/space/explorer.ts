import { Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3, type Texture } from 'three'
import { damp } from '../../core/math'
import { Forge, place } from './forge'
import { addRimLight, type RimLight } from './rim'

const SUIT = '#7d8587'
const SUIT_DARK = '#3d4446'
const SUIT_PALE = '#a3acae'
const PACK = '#4a5153'
const squash = (x: number, y: number, z: number) => new Vector3(x, y, z)

/** Where the tether clips to the suit, and where the pack's thrusters sit, measured from the waist. */
export const TETHER_CLIP = new Vector3(0.17, -0.06, 0.13)
export const PACK_CENTRE = new Vector3(0, 0.34, 0.26)
/** Rough spheres that stand in for the body when it bumps into things: head, pack and chest, hips, knees, feet. */
export const BODY_SPHERES: readonly { offset: Vector3; radius: number }[] = [
  { offset: new Vector3(0, 0.76, 0), radius: 0.2 },
  { offset: new Vector3(0, 0.36, 0.08), radius: 0.36 },
  { offset: new Vector3(0, -0.05, 0), radius: 0.25 },
  { offset: new Vector3(0, -0.5, 0), radius: 0.2 },
  { offset: new Vector3(0, -0.9, 0), radius: 0.17 },
]

/** A block with sloping sides: softer than a box, and one of its faces always catches the light. */
function wedge(forge: Forge, width: number, height: number, depth: number, at: Matrix4, color: string, taper = 0.8) {
  forge.prism(Math.SQRT1_2 * taper, Math.SQRT1_2, height, 4, at.clone().multiply(place(0, 0, 0, 0, Math.PI / 4)).scale(new Vector3(width, 1, depth)), color)
}

function limb(parent: Group, forge: Forge, material: MeshStandardMaterial, x: number, y: number, z: number) {
  const joint = new Group()
  joint.position.set(x, y, z)
  joint.add(new Mesh(forge.build(), material))
  parent.add(joint)
  return joint
}

/**
 * The astronaut: a jointed, faceted figure in a bulky suit, modelled facing away from the viewer
 * (its back is towards +Z) and measured in metres from the waist. Built from scratch, about 1.95 tall.
 */
export function createExplorer(reflections: Texture, rim: RimLight) {
  const suit = new MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 0.3, roughness: 0.5, envMap: reflections, envMapIntensity: 0.9 })
  addRimLight(suit, rim, 0.5, 1.7)
  const glass = new MeshStandardMaterial({ color: '#8a6a2c', flatShading: true, metalness: 1, roughness: 0.16, envMap: reflections, envMapIntensity: 1.6 })
  const lit = new MeshBasicMaterial({ vertexColors: true })
  const group = new Group()
  let triangles = 0
  const count = (forge: Forge) => { triangles += forge.triangleCount; return forge }

  // Trunk: hips, a narrow waist, a chest that widens to the shoulders.
  const trunk = new Forge()
  trunk.prism(0.172, 0.15, 0.2, 8, place(0, -0.08, 0, 0, 0, 0, squash(1, 1, 0.8)), SUIT)
  trunk.prism(0.148, 0.165, 0.14, 8, place(0, 0.09, 0, 0, 0, 0, squash(1, 1, 0.78)), SUIT_DARK)
  trunk.prism(0.25, 0.15, 0.32, 8, place(0, 0.32, 0, 0, 0, 0, squash(1, 1, 0.74)), SUIT)
  trunk.prism(0.14, 0.25, 0.1, 8, place(0, 0.53, 0, 0, 0, 0, squash(1, 1, 0.74)), SUIT)
  trunk.prism(0.14, 0.15, 0.05, 10, place(0, 0.6, 0), SUIT_PALE)
  // Chest unit, belt, harness straps, pouches on the hips.
  wedge(trunk, 0.3, 0.2, 0.1, place(0, 0.36, -0.2, Math.PI / 2), SUIT_DARK)
  trunk.box(0.36, 0.05, 0.29, place(0, 0.02, 0), SUIT_PALE)
  for (const side of [-1, 1]) {
    trunk.box(0.05, 0.36, 0.02, place(side * 0.12, 0.4, -0.185, 0.08), SUIT_PALE)
    trunk.box(0.06, 0.05, 0.3, place(side * 0.15, 0.585, 0.02), SUIT_PALE)
    wedge(trunk, 0.075, 0.14, 0.15, place(side * 0.195, -0.07, 0.01, 0, 0, side * -0.12), SUIT_DARK)
    trunk.box(0.03, 0.2, 0.05, place(side * 0.13, -0.12, 0.1, 0.1, 0, side * 0.2), SUIT_PALE)
  }
  // A strap end hanging loose from the belt, and a tool clipped beside it.
  trunk.box(0.03, 0.2, 0.012, place(-0.16, -0.14, 0.13, -0.15, 0, 0.12), SUIT_PALE)
  trunk.box(0.04, 0.16, 0.04, place(-0.23, -0.2, 0.04, 0, 0, 0.1), SUIT_DARK)
  trunk.hoop(0.035, 0.012, 6, 4, place(TETHER_CLIP.x + 0.03, TETHER_CLIP.y, TETHER_CLIP.z, 0, Math.PI / 2), SUIT_PALE)
  // The backpack: tall enough that the helmet sits half sunk behind it, tanks down its sides.
  trunk.box(0.46, 0.58, 0.2, place(0, 0.37, 0.25), PACK)
  wedge(trunk, 0.44, 0.09, 0.19, place(0, 0.705, 0.25), SUIT_DARK, 0.72)
  wedge(trunk, 0.38, 0.13, 0.18, place(0, 0.02, 0.23, Math.PI), SUIT_DARK, 0.75)
  trunk.box(0.3, 0.24, 0.025, place(0, 0.45, 0.36), SUIT_DARK)
  trunk.box(0.3, 0.13, 0.025, place(0, 0.2, 0.36), '#5a6264')
  trunk.box(0.2, 0.02, 0.03, place(0, 0.3, 0.365), SUIT_PALE)
  trunk.box(0.1, 0.07, 0.03, place(-0.09, 0.19, 0.38), SUIT_DARK)
  for (const side of [-1, 1]) {
    trunk.prism(0.05, 0.05, 0.48, 6, place(side * 0.26, 0.35, 0.24), SUIT_DARK)
    trunk.prism(0.03, 0.05, 0.05, 6, place(side * 0.26, 0.615, 0.24), SUIT_PALE)
    trunk.box(0.045, 0.04, 0.05, place(side * 0.2, 0.64, 0.34, 0, 0, side * -0.5), SUIT_PALE)
    trunk.box(0.045, 0.04, 0.05, place(side * 0.2, 0.06, 0.33, 0, 0, side * 0.5), SUIT_PALE)
  }
  // Hoses: from the pack over a shoulder to the helmet, and round the waist to the chest unit.
  trunk.pipe([new Vector3(0.2, 0.6, 0.3), new Vector3(0.27, 0.72, 0.2), new Vector3(0.25, 0.76, 0.06), new Vector3(0.17, 0.72, 0)], 0.022, 5, SUIT_DARK, 8)
  trunk.pipe([new Vector3(-0.2, 0.12, 0.3), new Vector3(-0.3, 0.14, 0.14), new Vector3(-0.27, 0.24, -0.06), new Vector3(-0.15, 0.32, -0.2)], 0.026, 5, SUIT_DARK, 8)
  trunk.pipe([new Vector3(0.21, 0.1, 0.32), new Vector3(0.28, 0.0, 0.2), new Vector3(0.24, -0.02, 0.06)], 0.018, 5, SUIT_PALE, 6)
  const trunkMesh = new Mesh(count(trunk).build(), suit)
  // Two small status lights on the pack: the only bright points on the figure.
  const lamp = new Forge()
  lamp.box(0.04, 0.028, 0.012, place(0.1, 0.59, 0.356), '#9dffb0')
  lamp.box(0.024, 0.018, 0.012, place(-0.1, 0.59, 0.356), '#ffb054')
  group.add(trunkMesh, new Mesh(count(lamp).build(), lit))

  // Head: a faceted helmet with a gold visor on the far side.
  const helmet = new Forge()
  helmet.ball(0.182, 1, place(0, 0.16, 0), SUIT)
  helmet.box(0.06, 0.2, 0.08, place(0, 0.22, 0.12, -0.5), SUIT_PALE)
  for (const side of [-1, 1]) helmet.box(0.04, 0.07, 0.09, place(side * 0.18, 0.15, -0.02), SUIT_PALE)
  const head = limb(group, count(helmet), suit, 0, 0.6, 0)
  const visor = new Forge()
  visor.ball(0.14, 1, place(0, 0.165, -0.062, 0, 0, 0, squash(1.02, 0.9, 1)), '#ffffff')
  triangles += visor.triangleCount
  head.add(new Mesh(visor.build(), glass))

  const buildUpperArm = () => {
    const forge = new Forge()
    forge.ball(0.122, 1, place(0, 0, 0, 0, 0, 0, squash(1, 0.9, 1)), SUIT_PALE)
    forge.prism(0.094, 0.088, 0.13, 7, place(0, -0.09, 0), SUIT)
    forge.prism(0.088, 0.07, 0.17, 7, place(0, -0.235, 0), SUIT)
    forge.ball(0.078, 0, place(0, -0.31, 0), SUIT_DARK)
    return count(forge)
  }
  const buildForearm = (side: number) => {
    const forge = new Forge()
    forge.prism(0.07, 0.08, 0.09, 7, place(0, -0.05, 0), SUIT)
    forge.prism(0.08, 0.058, 0.17, 7, place(0, -0.18, 0), SUIT)
    forge.prism(0.068, 0.068, 0.035, 7, place(0, -0.265, 0), SUIT_PALE)
    wedge(forge, 0.07, 0.1, 0.035, place(side * 0.015, -0.13, 0.075, Math.PI / 2), SUIT_DARK)
    // An open hand: palm, fingers spread a little from it, thumb out to the side.
    forge.box(0.085, 0.085, 0.04, place(0, -0.32, 0), SUIT_DARK)
    forge.box(0.08, 0.075, 0.03, place(side * 0.008, -0.39, -0.012, 0.3), SUIT_DARK)
    forge.box(0.028, 0.07, 0.03, place(-side * 0.06, -0.33, -0.02, 0.3, 0, -side * 0.7), SUIT_DARK)
    return count(forge)
  }
  const buildThigh = (side: number) => {
    const forge = new Forge()
    forge.prism(0.128, 0.122, 0.13, 7, place(0, -0.065, 0), SUIT)
    forge.prism(0.122, 0.088, 0.29, 7, place(0, -0.275, 0), SUIT)
    forge.ball(0.092, 0, place(0, -0.42, 0), SUIT_DARK)
    wedge(forge, 0.12, 0.11, 0.06, place(0, -0.42, -0.08, Math.PI / 2), SUIT_DARK)
    wedge(forge, 0.06, 0.15, 0.13, place(side * 0.115, -0.2, 0.01, 0, 0, side * -0.06), SUIT_DARK)
    forge.box(0.03, 0.03, 0.2, place(side * 0.03, -0.1, 0.0), SUIT_PALE)
    return count(forge)
  }
  const buildShin = () => {
    const forge = new Forge()
    forge.prism(0.082, 0.098, 0.11, 7, place(0, -0.065, 0.012), SUIT)
    forge.prism(0.098, 0.064, 0.25, 7, place(0, -0.245, 0.006), SUIT)
    forge.prism(0.082, 0.082, 0.045, 7, place(0, -0.37, 0), SUIT_PALE)
    // Boots hang toes-down, as feet do with no floor under them.
    wedge(forge, 0.135, 0.13, 0.29, place(0, -0.47, -0.045, -0.7), SUIT_DARK, 0.86)
    forge.box(0.142, 0.035, 0.3, place(0, -0.522, 0.003, -0.7), '#262b2d')
    return count(forge)
  }

  const joints = [-1, 1].map((side) => {
    const shoulder = limb(group, buildUpperArm(), suit, side * 0.285, 0.47, 0.01)
    const elbow = limb(shoulder, buildForearm(side), suit, 0, -0.31, 0)
    const hip = limb(group, buildThigh(side), suit, side * 0.105, -0.12, 0)
    const knee = limb(hip, buildShin(), suit, 0, -0.42, 0)
    return { side, shoulder, elbow, hip, knee }
  })
  // Secondary motion: loose limbs trail behind when the body is shoved about.
  const lag = new Vector3()

  return {
    group, triangles, suit, glass,
    /** Tint of the suit's small lights. */
    lights: lit.color,
    /**
     * Poses the figure. `time` drives the slow floating; `shove` is the body's acceleration in its own
     * frame, which the limbs and head lag behind; `calm` below 1 quietens the floating.
     */
    pose(time: number, delta: number, shove: Vector3, calm: number) {
      lag.set(damp(lag.x, shove.x, 5, delta), damp(lag.y, shove.y, 5, delta), damp(lag.z, shove.z, 5, delta)).clampLength(0, 1)
      head.rotation.set(Math.sin(time * 0.31) * 0.06 * calm - lag.z * 0.15, Math.sin(time * 0.23 + 1) * 0.16 * calm - lag.x * 0.25, 0)
      for (const { side, shoulder, elbow, hip, knee } of joints) {
        const beat = time + (side < 0 ? 0 : 1.9)
        // Arms held out from the body, elbows bent, hands open a little above hip height.
        shoulder.rotation.set(
          0.16 + Math.sin(beat * 0.43) * 0.07 * calm + lag.z * 0.5,
          0,
          side * (0.6 + Math.sin(beat * 0.37 + 0.6) * 0.07 * calm) + lag.x * 0.45 + side * Math.max(lag.y, 0) * -0.3 + side * Math.max(-lag.y, 0) * 0.5,
        )
        elbow.rotation.set(0.72 + Math.sin(beat * 0.52 + 2) * 0.1 * calm + Math.abs(lag.x) * 0.2, 0, side * -0.38)
        // One leg hangs; the other is drawn up, its knee bent hard so the shin and boot kick back and out.
        const isBent = side > 0
        hip.rotation.set(
          (isBent ? 0.62 : 0.07) + Math.sin(beat * 0.33 + 4) * 0.06 * calm + lag.z * 0.45,
          isBent ? -0.5 : 0,
          side * (isBent ? 0.3 : 0.12) + lag.x * 0.3,
        )
        knee.rotation.set((isBent ? -1.5 : -0.14) + Math.sin(beat * 0.41 + 1) * 0.09 * calm - Math.abs(lag.z) * 0.3, 0, 0)
      }
    },
  }
}
