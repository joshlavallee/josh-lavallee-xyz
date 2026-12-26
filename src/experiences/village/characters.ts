import { AnimationMixer, Mesh, MeshStandardMaterial, type AnimationAction, type AnimationClip, type Group, type Object3D, Vector3 } from 'three'
import { damp, smoothstep } from '../../core/math'
import { loadModel } from '../../core/models'
import type { PlaceId } from './layout'
import { createJosh } from './josh'
import { createWinnie } from './winnie'

export type Gesture = 'none' | 'throw' | 'cheer' | 'pet' | 'read' | 'flute' | 'sit'

/** What a character is doing this frame. The view decides how that looks. */
export interface Motion {
  speed: number
  isAirborne: boolean
  gesture: Gesture
  /** Where the head turns, relative to the body, in radians. */
  look: number
  elapsed: number
}

export interface CharacterView {
  readonly object: Object3D
  /** Where a carried ball sits, in world space. */
  readonly grip: Vector3
  update(delta: number, motion: Motion): void
}

/**
 * Blender models plug in here. Export a .glb into public/models, name it below, and it replaces the
 * stand-in built from code. Models face +z and stand on the ground; `height` is in metres.
 *
 * Characters use whichever of these animation names they find: Idle, Walk, Run, Jump, Throw, Cheer,
 * Pet, Read, Flute, Sit. An empty object called Grip marks where the ball is held.
 */
export const MODELS: {
  josh: { file: string; height: number } | null
  winnie: { file: string; height: number } | null
  /** Houses and the Great Tree, by place. */
  places: Partial<Record<PlaceId, { file: string; height: number }>>
} = { josh: null, winnie: null, places: {} }

const CLIPS = ['Idle', 'Walk', 'Run', 'Jump', 'Throw', 'Cheer', 'Pet', 'Read', 'Flute', 'Sit'] as const
type ClipName = (typeof CLIPS)[number]
const GESTURE_CLIPS: Record<Gesture, ClipName> = { none: 'Idle', throw: 'Throw', cheer: 'Cheer', pet: 'Pet', read: 'Read', flute: 'Flute', sit: 'Sit' }

/** Plays a finished model's own animations. */
class ModelCharacter implements CharacterView {
  readonly grip = new Vector3()
  private readonly mixer: AnimationMixer
  private readonly actions = new Map<ClipName, AnimationAction>()
  private readonly gripPoint: Object3D | undefined

  constructor(readonly object: Group, animations: AnimationClip[]) {
    this.mixer = new AnimationMixer(object)
    for (const name of CLIPS) {
      // Blender may export "Armature|Walk" or plain "Walk".
      const clip = animations.find((candidate) => candidate.name.split('|').at(-1) === name)
      if (clip) this.actions.set(name, this.mixer.clipAction(clip).play().setEffectiveWeight(0))
    }
    this.gripPoint = object.getObjectByName('Grip')
    object.traverse((child) => {
      if (!(child instanceof Mesh)) return
      child.castShadow = child.receiveShadow = true
      child.frustumCulled = false
      if (child.material instanceof MeshStandardMaterial) child.material.metalness = Math.min(child.material.metalness, 0.2)
    })
  }

  update(delta: number, { speed, isAirborne, gesture }: Motion) {
    const moving = smoothstep(0.1, 0.8, speed)
    const running = smoothstep(3.4, 5.4, speed)
    const has = (name: ClipName) => this.actions.has(name)
    const weights: Partial<Record<ClipName, number>> = {}
    if (isAirborne && has('Jump')) weights.Jump = 1
    else {
      const still = has(GESTURE_CLIPS[gesture]) ? GESTURE_CLIPS[gesture] : 'Idle'
      weights[still] = 1 - moving
      if (has('Run')) weights.Run = moving * running
      weights.Walk = moving * (has('Run') ? 1 - running : 1)
    }
    for (const [name, action] of this.actions) action.setEffectiveWeight(damp(action.getEffectiveWeight(), weights[name] ?? 0, 12, delta))
    this.actions.get('Walk')?.setEffectiveTimeScale(Math.max(0.5, speed / 2))
    this.actions.get('Run')?.setEffectiveTimeScale(Math.max(0.6, speed / 6))
    this.mixer.update(delta)
    this.object.updateMatrixWorld(true)
    if (this.gripPoint) this.gripPoint.getWorldPosition(this.grip)
    else this.grip.set(0, 0.6, 0.4).applyMatrix4(this.object.matrixWorld)
  }
}

async function load(model: { file: string; height: number }) {
  const { model: object, animations } = await loadModel(model.file, model.height)
  return new ModelCharacter(object, animations)
}
export const loadJosh = async (): Promise<CharacterView> => (MODELS.josh ? load(MODELS.josh) : createJosh())
export const loadWinnie = async (): Promise<CharacterView> => (MODELS.winnie ? load(MODELS.winnie) : createWinnie())

export async function loadPlaceModels() {
  const loaded = await Promise.all(Object.entries(MODELS.places).map(async ([place, model]) => {
    const { model: object } = await loadModel(model.file, model.height)
    object.traverse((child) => { if (child instanceof Mesh) child.castShadow = child.receiveShadow = true })
    return [place, object] as const
  }))
  return new Map<string, Group>(loaded)
}
