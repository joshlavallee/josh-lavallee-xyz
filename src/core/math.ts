export const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value))
export const mix = (start: number, end: number, amount: number) => start + (end - start) * amount

export const smoothstep = (edgeStart: number, edgeEnd: number, value: number) => {
  const amount = clamp((value - edgeStart) / (edgeEnd - edgeStart), 0, 1)
  return amount * amount * (3 - 2 * amount)
}

/** Frame-rate independent easing: the same result at 30, 60 or 120 fps. */
export const damp = (current: number, target: number, rate: number, delta: number) =>
  mix(current, target, 1 - Math.exp(-rate * delta))

export const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** Small seeded generator (mulberry32), so worlds are the same on every visit. */
export function createRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}
