import type { Camera, Scene, WebGLRenderer } from 'three'
import type { QualityTier } from './quality'
import type { PointerState } from './pointer'

export interface Frame {
  delta: number
  elapsed: number
}

export type Control =
  | { kind: 'range'; label: string; min: number; max: number; step: number; value: number; onChange(value: number): void }
  | { kind: 'choice'; label: string; value: string; options: { value: string; label: string; swatches?: string[] }[]; onChange(value: string): void }
  | { kind: 'action'; label: string; onPress(): void }

export interface ExperienceContext {
  renderer: WebGLRenderer
  canvas: HTMLCanvasElement
  pointer: PointerState
  tier: QualityTier
  /** Element the experience may fill with its own interface. Emptied when it closes. */
  overlay: HTMLElement
  navigate(address: string): void
}

/** What every scene provides. The engine owns the renderer, the loop and clean-up. */
export interface Experience {
  readonly scene: Scene
  readonly camera: Camera
  readonly controls?: { title: string; items: Control[] }
  /** A single on/off button, for a scene that needs no panel of controls. It starts off. */
  readonly toggle?: { label: string; onChange(isOn: boolean): void }
  update(frame: Frame): void
  resize(width: number, height: number): void
  preferencesChanged?(): void
  addressChanged?(search: URLSearchParams): void
  dispose(): void
}

export type ExperienceFactory = (context: ExperienceContext) => Promise<Experience>
