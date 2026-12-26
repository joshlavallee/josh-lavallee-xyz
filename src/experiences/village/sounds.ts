import { read, write } from '../../core/preferences'

const KEY = 'village-sounds'
/** Five notes of a pentatonic scale, so any order sounds fine. */
const FLUTE = [523.25, 587.33, 659.25, 783.99, 880]

/** Small sound effects made in the browser. They only ever answer something the visitor did. */
export class Sounds {
  isOn = read(KEY) !== 'off'
  private context: AudioContext | null = null
  private output: GainNode | null = null

  setOn(isOn: boolean) {
    this.isOn = isOn
    write(KEY, isOn ? 'on' : 'off')
  }

  private tone(frequency: number, start: number, length: number, volume: number, { type = 'triangle' as OscillatorType, slideTo = frequency, vibrato = 0, attack = 0.012 } = {}) {
    if (!this.isOn || !navigator.userActivation?.hasBeenActive) return
    try {
      this.context ??= new AudioContext()
      if (this.context.state === 'suspended') void this.context.resume()
      if (!this.output) {
        this.output = this.context.createGain()
        this.output.gain.value = 0.5
        this.output.connect(this.context.destination)
      }
      const from = this.context.currentTime + start
      const oscillator = this.context.createOscillator()
      const envelope = this.context.createGain()
      oscillator.type = type
      oscillator.frequency.setValueAtTime(frequency, from)
      oscillator.frequency.exponentialRampToValueAtTime(slideTo, from + length)
      if (vibrato) {
        const wobble = this.context.createOscillator()
        const depth = this.context.createGain()
        wobble.frequency.value = 5.4
        depth.gain.value = vibrato
        wobble.connect(depth).connect(oscillator.frequency)
        wobble.start(from)
        wobble.stop(from + length)
      }
      envelope.gain.setValueAtTime(0.0001, from)
      envelope.gain.exponentialRampToValueAtTime(volume, from + attack)
      envelope.gain.exponentialRampToValueAtTime(0.0001, from + length)
      oscillator.connect(envelope).connect(this.output)
      oscillator.start(from)
      oscillator.stop(from + length + 0.02)
    } catch { /* no audio device: stay silent */ }
  }

  open() { this.tone(440, 0, 0.09, 0.14); this.tone(660, 0.06, 0.13, 0.14) }
  next() { this.tone(620, 0, 0.07, 0.1) }
  close() { this.tone(560, 0, 0.08, 0.12); this.tone(400, 0.06, 0.12, 0.1) }
  step(isRunning: boolean, isWet: boolean) { this.tone(isWet ? 340 : 105, 0, isWet ? 0.09 : 0.05, isRunning ? 0.07 : 0.04, { type: 'sine', slideTo: isWet ? 720 : 58, attack: 0.004 }) }
  jump() { this.tone(260, 0, 0.14, 0.08, { type: 'sine', slideTo: 470 }) }
  bark() { for (const start of [0, 0.17]) this.tone(410, start, 0.11, 0.17, { type: 'sawtooth', slideTo: 190, attack: 0.008 }) }
  throwBall() { this.tone(300, 0, 0.18, 0.07, { type: 'sine', slideTo: 900 }) }
  happy() { [660, 880, 990].forEach((note, index) => this.tone(note, index * 0.08, 0.14, 0.1)) }
  found() { [523, 659, 784, 1047].forEach((note, index) => this.tone(note, index * 0.095, index === 3 ? 0.55 : 0.16, 0.15)) }
  finale() { [523, 659, 784, 1047, 988, 1047, 1319].forEach((note, index) => this.tone(note, index * 0.13, index === 6 ? 1.1 : 0.2, 0.15)) }
  flute(note: number) { this.tone(FLUTE[note - 1], 0, 0.62, 0.2, { type: 'sine', vibrato: 5, attack: 0.05 }) }

  dispose() { void this.context?.close().catch(() => {}) }
}
