import { describe, expect, it } from 'vitest'
import { FixedStep } from '../src/core/fixed-step'
import { createRandom, damp, wrapAngle } from '../src/core/math'
import { AdaptiveResolution } from '../src/core/quality'
import { routeForPath } from '../src/routes'

describe('damp', () => {
  it('gives the same result at different frame rates', () => {
    let slow = 0
    let fast = 0
    for (let frame = 0; frame < 30; frame++) slow = damp(slow, 1, 3, 1 / 30)
    for (let frame = 0; frame < 120; frame++) fast = damp(fast, 1, 3, 1 / 120)
    expect(slow).toBeCloseTo(fast, 8)
  })
})

describe('wrapAngle', () => {
  it('takes the short way round', () => expect(wrapAngle(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2))
})

describe('createRandom', () => {
  it('repeats for the same seed', () => {
    const first = createRandom(5)
    const second = createRandom(5)
    expect([first(), first(), first()]).toEqual([second(), second(), second()])
  })
})

describe('FixedStep', () => {
  it('runs one step per 1/60 s whatever the frame length', () => {
    const clock = new FixedStep(1 / 60)
    let steps = 0
    for (let frame = 0; frame < 30; frame++) clock.advance(1 / 30, () => { steps += 1 })
    expect(steps).toBe(60)
  })
  it('drops backlog after a long stall', () => {
    let steps = 0
    new FixedStep(1 / 60, 5).advance(10, () => { steps += 1 })
    expect(steps).toBe(5)
  })
})

describe('AdaptiveResolution', () => {
  const run = (quality: AdaptiveResolution, frameMs: number, seconds: number) => {
    for (let time = 0; time < seconds; time += frameMs / 1000) quality.sample(frameMs / 1000)
  }
  it('drops when frames are slow but never below the minimum', () => {
    const quality = new AdaptiveResolution({ minimum: 0.6, maximum: 2 })
    run(quality, 40, 20)
    expect(quality.pixelRatio).toBe(0.6)
  })
  it('recovers without returning to the level that was too slow', () => {
    const quality = new AdaptiveResolution({ minimum: 0.6, maximum: 2 })
    run(quality, 25, 1)
    run(quality, 16, 60)
    expect(quality.pixelRatio).toBeGreaterThan(1.7)
    expect(quality.pixelRatio).toBeLessThan(2)
  })
  it('ignores the slow first second of a new scene', () => {
    const quality = new AdaptiveResolution({ minimum: 0.6, maximum: 2 })
    quality.startScene()
    run(quality, 60, 0.9)
    run(quality, 16, 5)
    expect(quality.pixelRatio).toBe(2)
  })
  it('tries full sharpness again after a long smooth spell', () => {
    const quality = new AdaptiveResolution({ minimum: 0.6, maximum: 2 })
    run(quality, 25, 1)
    run(quality, 16, 240)
    expect(quality.pixelRatio).toBe(2)
  })
  it('ignores a single long stall', () => {
    const quality = new AdaptiveResolution({ minimum: 0.6, maximum: 2 })
    expect(quality.sample(3)).toBe(false)
    expect(quality.pixelRatio).toBe(2)
  })
})

describe('routeForPath', () => {
  it('matches with or without a trailing slash, and falls back to home', () => {
    expect(routeForPath('/fetch/').id).toBe('fetch')
    expect(routeForPath('/lost-in-space').id).toBe('space')
    expect(routeForPath('/village').id).toBe('village')
    expect(routeForPath('/').id).toBe('home')
    expect(routeForPath('/nowhere').id).toBe('home')
  })
})
