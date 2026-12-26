import { clamp } from '../../core/math'
import { read, write } from '../../core/preferences'

const KEY = 'fetch-sounds'

/** Small sounds made in the browser. Every one answers a throw, a whistle or what came of them. */
export class FetchSounds {
  isOn = read(KEY) !== 'off'
  private context: AudioContext | null = null
  private output: GainNode | null = null
  private hiss: AudioBuffer | null = null

  setOn(isOn: boolean) {
    this.isOn = isOn
    write(KEY, isOn ? 'on' : 'off')
  }

  private ready() {
    if (!this.isOn || !navigator.userActivation?.hasBeenActive) return null
    try {
      this.context ??= new AudioContext()
      if (this.context.state === 'suspended') void this.context.resume()
      if (!this.output) {
        this.output = this.context.createGain()
        this.output.gain.value = 0.45
        this.output.connect(this.context.destination)
      }
      return this.context
    } catch { return null } // no audio device: stay silent
  }

  private tone(frequency: number, start: number, length: number, volume: number, { type = 'triangle' as OscillatorType, slideTo = frequency, attack = 0.01 } = {}) {
    const context = this.ready()
    if (!context || !this.output) return
    const from = context.currentTime + start
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, from)
    oscillator.frequency.exponentialRampToValueAtTime(slideTo, from + length)
    envelope.gain.setValueAtTime(0.0001, from)
    envelope.gain.exponentialRampToValueAtTime(volume, from + attack)
    envelope.gain.exponentialRampToValueAtTime(0.0001, from + length)
    oscillator.connect(envelope).connect(this.output)
    oscillator.start(from)
    oscillator.stop(from + length + 0.02)
  }

  /** Filtered noise: air moving, or something landing in grass. */
  private rush(length: number, volume: number, pitchFrom: number, pitchTo: number) {
    const context = this.ready()
    if (!context || !this.output) return
    if (!this.hiss) {
      this.hiss = context.createBuffer(1, context.sampleRate, context.sampleRate)
      const samples = this.hiss.getChannelData(0)
      for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1
    }
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const envelope = context.createGain()
    source.buffer = this.hiss
    filter.type = 'bandpass'
    filter.Q.value = 1.1
    filter.frequency.setValueAtTime(pitchFrom, context.currentTime)
    filter.frequency.exponentialRampToValueAtTime(pitchTo, context.currentTime + length)
    envelope.gain.setValueAtTime(0.0001, context.currentTime)
    envelope.gain.exponentialRampToValueAtTime(volume, context.currentTime + length * 0.25)
    envelope.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + length)
    source.connect(filter).connect(envelope).connect(this.output)
    source.start()
    source.stop(context.currentTime + length + 0.02)
  }

  throwToy(power: number) { this.rush(0.24 + power * 0.14, 0.12 + power * 0.14, 500, 1500 + power * 1400) }
  bounce(strength: number) {
    const volume = clamp(strength * 0.03, 0.02, 0.2)
    this.tone(150, 0, 0.11, volume, { type: 'sine', slideTo: 62, attack: 0.004 })
    this.rush(0.09, volume * 0.6, 900, 300)
  }
  knock(strength: number) { this.tone(230, 0, 0.07, clamp(strength * 0.03, 0.03, 0.16), { slideTo: 120, attack: 0.003 }) }
  whistle() { this.tone(1500, 0, 0.16, 0.07, { type: 'sine', slideTo: 2300, attack: 0.03 }); this.tone(2300, 0.15, 0.2, 0.07, { type: 'sine', slideTo: 1900, attack: 0.02 }) }
  pickUp() { this.tone(420, 0, 0.07, 0.09, { type: 'sine', slideTo: 620 }) }
  airCatch() { [784, 1047, 1319].forEach((note, index) => this.tone(note, index * 0.07, 0.2, 0.12)) }
  returned() { [523, 659].forEach((note, index) => this.tone(note, index * 0.09, 0.16, 0.09)) }
  hoop() { [659, 784, 988, 1319].forEach((note, index) => this.tone(note, index * 0.08, index === 3 ? 0.5 : 0.16, 0.13)) }
  record() { [523, 659, 784, 1047].forEach((note, index) => this.tone(note, index * 0.1, index === 3 ? 0.5 : 0.16, 0.12)) }

  dispose() { void this.context?.close().catch(() => {}) }
}
