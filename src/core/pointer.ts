/** Pointer in normalised device coordinates, shared by every experience. */
export class PointerState {
  x = 0
  y = 0
  pixelX = 0
  pixelY = 0
  isDown = false
  isInside = false
  /** NDC units per second, smoothed. */
  velocityX = 0
  velocityY = 0
  private lastX = 0
  private lastY = 0

  constructor(private readonly element: HTMLElement) {
    element.addEventListener('pointermove', this.track)
    element.addEventListener('pointerdown', (event) => {
      this.track(event)
      this.lastX = this.x
      this.lastY = this.y
      this.isDown = true
    })
    window.addEventListener('pointerup', this.release)
    window.addEventListener('pointercancel', this.release)
    element.addEventListener('pointerleave', () => { this.isInside = false })
  }

  update(delta: number) {
    if (delta <= 0) return
    const blend = 1 - Math.exp(-18 * delta)
    this.velocityX += ((this.x - this.lastX) / delta - this.velocityX) * blend
    this.velocityY += ((this.y - this.lastY) / delta - this.velocityY) * blend
    this.lastX = this.x
    this.lastY = this.y
  }

  private track = (event: PointerEvent) => {
    const bounds = this.element.getBoundingClientRect()
    this.pixelX = event.clientX - bounds.left
    this.pixelY = event.clientY - bounds.top
    this.x = (this.pixelX / bounds.width) * 2 - 1
    this.y = 1 - (this.pixelY / bounds.height) * 2
    this.isInside = true
  }
  private release = (event: PointerEvent) => {
    this.isDown = false
    if (event.pointerType === 'touch') this.isInside = false
  }
}
