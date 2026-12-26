import { clamp } from '../../core/math'
import { create } from '../../ui/dom'

export type Command = 'act' | 'jump' | 'throw' | 'flute' | 'journal' | 'close' | `note-${1 | 2 | 3 | 4 | 5}`

const COMMANDS: Record<string, Command> = { e: 'act', enter: 'act', ' ': 'jump', f: 'throw', q: 'flute', j: 'journal', escape: 'close', 1: 'note-1', 2: 'note-2', 3: 'note-3', 4: 'note-4', 5: 'note-5' }
const PAD_COMMANDS: Record<number, Command> = { 0: 'act', 1: 'close', 2: 'throw', 3: 'jump', 8: 'journal', 9: 'flute' }

/** Keyboard, mouse, touch and gamepad, turned into the same few intentions. */
export class VillageInput {
  /** Stick position: x right, y forwards. */
  readonly stick = { x: 0, y: 0 }
  isRunning = false
  /** Camera turn since the last frame, in radians. */
  readonly turn = { x: 0, y: 0 }
  zoom = 0
  /** Seconds since the visitor last turned the camera. */
  sinceTurn = 99
  readonly touchStick: HTMLElement
  private readonly knob = create('i')
  private readonly keys = new Set<string>()
  private readonly padHeld = new Set<number>()
  private readonly touch = { id: -1, startX: 0, startY: 0, x: 0, y: 0 }
  private readonly drag = { id: -1, x: 0, y: 0, travelled: 0 }

  constructor(canvas: HTMLCanvasElement, signal: AbortSignal, private readonly send: (command: Command) => void, tap: (x: number, y: number) => void) {
    this.touchStick = create('div', { class: 'village-stick', 'aria-hidden': 'true' }, this.knob)
    window.addEventListener('keydown', (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      const isOnControl = (event.target as Element).closest?.('button, a, input, [popover], dialog')
      if (isOnControl && key !== 'escape') return
      if (key.startsWith('arrow') || key === ' ') event.preventDefault()
      this.keys.add(key)
      const command = COMMANDS[key]
      if (command && !event.repeat) send(command)
    }, { signal })
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()), { signal })
    window.addEventListener('blur', () => this.keys.clear(), { signal })

    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId)
      const isStickSide = event.pointerType === 'touch' && event.clientX < window.innerWidth * 0.45 && event.clientY > window.innerHeight * 0.4
      if (isStickSide && this.touch.id < 0) {
        Object.assign(this.touch, { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: 0, y: 0 })
        this.touchStick.style.translate = `${event.clientX}px ${event.clientY}px`
        this.touchStick.classList.add('is-active')
      } else if (this.drag.id < 0) Object.assign(this.drag, { id: event.pointerId, x: event.clientX, y: event.clientY, travelled: 0 })
    }, { signal })
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.touch.id) {
        const x = event.clientX - this.touch.startX
        const y = event.clientY - this.touch.startY
        const length = Math.max(1, Math.hypot(x, y) / 52)
        this.touch.x = x / 52 / length
        this.touch.y = y / 52 / length
        this.knob.style.translate = `${this.touch.x * 40}px ${this.touch.y * 40}px`
      } else if (event.pointerId === this.drag.id) {
        const x = event.clientX - this.drag.x
        const y = event.clientY - this.drag.y
        this.drag.x = event.clientX
        this.drag.y = event.clientY
        this.drag.travelled += Math.hypot(x, y)
        if (this.drag.travelled < 6) return
        this.turn.x += x * 0.0052
        this.turn.y += y * 0.0038
        this.sinceTurn = 0
      }
    }, { signal })
    const release = (event: PointerEvent) => {
      if (event.pointerId === this.touch.id) {
        const wasTap = Math.hypot(event.clientX - this.touch.startX, event.clientY - this.touch.startY) < 6
        Object.assign(this.touch, { id: -1, x: 0, y: 0 })
        this.knob.style.translate = ''
        this.touchStick.classList.remove('is-active')
        if (wasTap && event.type === 'pointerup') tap(event.clientX, event.clientY)
      } else if (event.pointerId === this.drag.id) {
        this.drag.id = -1
        if (this.drag.travelled < 6 && event.type === 'pointerup' && event.button === 0) tap(event.clientX, event.clientY)
      }
    }
    canvas.addEventListener('pointerup', release, { signal })
    canvas.addEventListener('pointercancel', release, { signal })
    canvas.addEventListener('wheel', (event) => { event.preventDefault(); this.zoom += clamp(event.deltaY, -60, 60) * 0.004 }, { signal, passive: false })
  }

  /** Forgets held keys, for when a panel takes over. */
  rest() { this.keys.clear() }

  update(delta: number) {
    this.sinceTurn += delta
    const held = (...names: string[]) => Number(names.some((name) => this.keys.has(name)))
    let x = held('d', 'arrowright') - held('a', 'arrowleft') + this.touch.x
    let y = held('w', 'arrowup') - held('s', 'arrowdown') - this.touch.y
    // Running is the default pace; Shift slows down for a stroll.
    this.isRunning = !this.keys.has('shift')
    if (this.touch.id >= 0) this.isRunning = Math.hypot(this.touch.x, this.touch.y) > 0.72

    const pad = navigator.getGamepads?.().find((candidate) => candidate?.connected && candidate.mapping === 'standard')
    if (pad) {
      const past = (value: number) => (Math.abs(value) < 0.18 ? 0 : value)
      x += past(pad.axes[0])
      y -= past(pad.axes[1])
      const [turnX, turnY] = [past(pad.axes[2]), past(pad.axes[3])]
      if (turnX || turnY) {
        this.turn.x -= turnX * 2.6 * delta
        this.turn.y += turnY * 1.8 * delta
        this.sinceTurn = 0
      }
      for (const [button, command] of Object.entries(PAD_COMMANDS)) {
        const index = Number(button)
        const isPressed = pad.buttons[index]?.pressed ?? false
        if (isPressed && !this.padHeld.has(index)) this.send(command)
        if (isPressed) this.padHeld.add(index)
        else this.padHeld.delete(index)
      }
    }
    const length = Math.max(1, Math.hypot(x, y))
    this.stick.x = x / length
    this.stick.y = y / length
  }

  /** Hands over the camera turn and starts counting again. */
  takeTurn() {
    const turn = { ...this.turn, zoom: this.zoom }
    this.turn.x = this.turn.y = this.zoom = 0
    return turn
  }
}
