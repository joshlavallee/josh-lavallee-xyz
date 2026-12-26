import { SIGNS, SKILLS } from './profile'

export interface Storage { read(key: string): string | null; write(key: string, value: string): void }

const KEY = 'village-progress'

/** What the visitor has read and found. Remembered between visits. */
export class Quest {
  readonly read = new Set<string>()
  readonly found = new Set<string>()

  constructor(private readonly storage: Storage) {
    try {
      const saved = JSON.parse(storage.read(KEY) ?? '{}') as { read?: unknown; found?: unknown }
      // Signs and skills can change between visits, so only keep the ones that still exist.
      if (Array.isArray(saved.read)) for (const sign of SIGNS) if (saved.read.includes(sign.id)) this.read.add(sign.id)
      if (Array.isArray(saved.found)) for (const skill of SKILLS) if (saved.found.includes(skill.id)) this.found.add(skill.id)
    } catch { /* unreadable progress: start fresh */ }
  }

  get hasEverySkill() { return this.found.size === SKILLS.length }

  /** Returns true the first time. */
  mark(kind: 'read' | 'found', id: string) {
    if (this[kind].has(id)) return false
    this[kind].add(id)
    this.save()
    return true
  }
  reset() {
    this.read.clear()
    this.found.clear()
    this.save()
  }
  private save() { this.storage.write(KEY, JSON.stringify({ read: [...this.read], found: [...this.found] })) }
}

export type TuneId = 'dusk' | 'zoomies'
export const TUNES: Record<TuneId, readonly number[]> = { dusk: [1, 3, 5, 4, 2], zoomies: [5, 5, 3, 1] }

/** Listens to flute notes and reports when the latest ones make a tune. */
export class TuneListener {
  private notes: number[] = []
  play(note: number): TuneId | null {
    this.notes = [...this.notes, note].slice(-8)
    for (const [id, tune] of Object.entries(TUNES)) {
      if (tune.every((expected, index) => this.notes[this.notes.length - tune.length + index] === expected)) {
        this.notes = []
        return id as TuneId
      }
    }
    return null
  }
}
