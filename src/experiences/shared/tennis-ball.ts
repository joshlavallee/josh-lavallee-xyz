import { CanvasTexture, SRGBColorSpace } from 'three'
import { createRandom } from '../../core/math'

/** Felt and seam, painted once. The seam is the curve real tennis balls use, projected to the sphere map. */
export function createTennisBallTexture() {
  const width = 512
  const height = 256
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  context.fillStyle = '#c9e82c'
  context.fillRect(0, 0, width, height)
  const random = createRandom(11)
  for (let fibre = 0; fibre < 5200; fibre++) {
    context.fillStyle = random() > 0.5 ? 'rgba(255,255,190,0.20)' : 'rgba(110,140,0,0.20)'
    context.fillRect(random() * width, random() * height, 1 + random() * 2, 1)
  }
  context.fillStyle = '#f7f7ee'
  for (let index = 0; index < 2600; index++) {
    const turn = (index / 2600) * Math.PI * 2
    const a = 0.75
    const b = 0.25
    const x = a * Math.cos(turn) + b * Math.cos(3 * turn)
    const y = a * Math.sin(turn) - b * Math.sin(3 * turn)
    const z = 2 * Math.sqrt(a * b) * Math.sin(2 * turn)
    const longitude = Math.atan2(y, x) / (Math.PI * 2) + 0.5
    const latitude = Math.acos(Math.max(-1, Math.min(1, z))) / Math.PI
    const stretch = 1 / Math.max(0.25, Math.sin(latitude * Math.PI))
    context.beginPath()
    context.ellipse(longitude * width, latitude * height, 4.5 * stretch, 4.5, 0, 0, Math.PI * 2)
    context.fill()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
