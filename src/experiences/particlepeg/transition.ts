import { clamp, mix } from '../../core/math'

/** The three things that change while one picture leaves and the next arrives. */
export interface DotMotion { size: number; scatter: number; depth: number }

export const REST: Readonly<DotMotion> = { size: 1.5, scatter: 2, depth: 4 }
export const LEAVE_SECONDS = 0.8
export const ARRIVE_SECONDS = 1.5

const easeOut = (amount: number) => 1 - (1 - amount) ** 2
const easeIn = (amount: number) => amount * amount
const progress = (seconds: number, duration: number) => clamp(seconds / duration, 0, 1)

/** Leaving: the dots shake loose, fall away from the viewer and shrink to nothing just before the end. */
export function leaving(start: DotMotion, seconds: number): DotMotion {
  return {
    size: mix(start.size, 0, easeOut(progress(seconds, LEAVE_SECONDS * 0.8))),
    scatter: mix(start.scatter, 5, easeOut(progress(seconds, LEAVE_SECONDS))),
    depth: mix(start.depth, -20, easeIn(progress(seconds, LEAVE_SECONDS))),
  }
}

/** Arriving: small, loose dots come in from in front of the picture and settle on the grid. */
export function arriving(seconds: number): DotMotion {
  return {
    size: mix(0.5, REST.size, easeOut(progress(seconds, 1))),
    scatter: mix(5, REST.scatter, easeOut(progress(seconds, 1))),
    depth: mix(40, REST.depth, easeOut(progress(seconds, ARRIVE_SECONDS))),
  }
}
