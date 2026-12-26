import { createRandom } from './math'

/** Seeded 2D gradient noise, roughly -1 to 1. */
export function createNoise2D(seed: number) {
  const random = createRandom(seed)
  const permutation = Uint8Array.from({ length: 256 }, (_, index) => index)
  for (let index = 255; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    const held = permutation[index]
    permutation[index] = permutation[other]
    permutation[other] = held
  }
  const gradient = (cellX: number, cellY: number, offsetX: number, offsetY: number) => {
    const angle = (permutation[(permutation[cellX & 255] + cellY) & 255] / 256) * Math.PI * 2
    return Math.cos(angle) * offsetX + Math.sin(angle) * offsetY
  }
  const ease = (value: number) => value * value * value * (value * (value * 6 - 15) + 10)

  return (x: number, y: number) => {
    const cellX = Math.floor(x)
    const cellY = Math.floor(y)
    const offsetX = x - cellX
    const offsetY = y - cellY
    const easedX = ease(offsetX)
    const near = gradient(cellX, cellY, offsetX, offsetY) * (1 - easedX) + gradient(cellX + 1, cellY, offsetX - 1, offsetY) * easedX
    const far = gradient(cellX, cellY + 1, offsetX, offsetY - 1) * (1 - easedX) + gradient(cellX + 1, cellY + 1, offsetX - 1, offsetY - 1) * easedX
    const easedY = ease(offsetY)
    return (near * (1 - easedY) + far * easedY) * 1.41
  }
}
