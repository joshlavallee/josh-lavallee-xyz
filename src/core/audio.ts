import { clamp } from './math'
import { read, write } from './preferences'

export const TRACKS = [
  { id: 'space', label: 'Space' },
  { id: 'relax', label: 'Relax' },
  { id: 'chill', label: 'Chill' },
] as const

const storedVolume = Number.parseFloat(read('audio-volume') ?? '')

/** Background music. Nothing is downloaded, and nothing plays, until the visitor presses play. */
export const music = {
  isPlaying: false,
  volume: Number.isFinite(storedVolume) ? clamp(storedVolume, 0, 1) : 0.25,
  track: TRACKS.find((track) => track.id === read('audio-track'))?.id ?? 'space',

  async toggle() {
    if (this.isPlaying) {
      this.isPlaying = false
      await fadeTo(0)
      if (!this.isPlaying) element?.pause()
      return
    }
    this.isPlaying = true
    const audio = getElement(this.track)
    try {
      await audio.play()
      await fadeTo(this.volume)
    } catch {
      this.isPlaying = false
    }
  },
  setVolume(volume: number) {
    this.volume = clamp(volume, 0, 1)
    write('audio-volume', String(this.volume))
    if (element && this.isPlaying) { cancelAnimationFrame(fadeFrame); element.volume = this.volume }
  },
  async setTrack(id: string) {
    const next = TRACKS.find((track) => track.id === id)
    if (!next || next.id === this.track) return
    this.track = next.id
    write('audio-track', next.id)
    if (!element) return
    await fadeTo(0)
    element.src = `/audio/${this.track}.m4a`
    if (this.isPlaying) {
      await element.play().catch(() => { this.isPlaying = false })
      await fadeTo(this.volume)
    }
  },
}

let element: HTMLAudioElement | null = null
let fadeFrame = 0

function getElement(track: string) {
  if (!element) {
    element = new Audio(`/audio/${track}.m4a`)
    element.loop = true
    element.volume = 0
  }
  return element
}

function fadeTo(target: number) {
  cancelAnimationFrame(fadeFrame)
  const audio = element
  if (!audio) return Promise.resolve()
  const startVolume = audio.volume
  const startTime = performance.now()
  return new Promise<void>((resolve) => {
    const step = (now: number) => {
      const progress = clamp((now - startTime) / 400, 0, 1)
      audio.volume = clamp(startVolume + (target - startVolume) * progress, 0, 1)
      if (progress < 1) fadeFrame = requestAnimationFrame(step)
      else resolve()
    }
    fadeFrame = requestAnimationFrame(step)
  })
}
