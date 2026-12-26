import { describe, expect, it } from 'vitest'
import {
  MAX_VORTICES, TEXEL_BUDGET, VIEW_HEIGHT, Winds, chooseLayout, layoutIsStale, lifeEnvelope, screenToPatch, swirlRate,
} from '../src/experiences/space/atmosphere-flow'

const SHAPES = [390 / 844, 1, 16 / 9, 2560 / 1080]

describe('chooseLayout', () => {
  it('keeps the dye texture the shape of the patch and inside its budget', () => {
    for (const aspect of SHAPES) {
      for (const tier of ['high', 'low'] as const) {
        const layout = chooseLayout(aspect, tier)
        const patchShape = layout.domainWidth / layout.domainHeight
        expect(layout.dyeWidth / layout.dyeHeight).toBeCloseTo(patchShape, 0)
        expect(layout.dyeWidth * layout.dyeHeight).toBeLessThanOrEqual(TEXEL_BUDGET[tier] * 1.15)
        expect(layout.dyeWidth % 32).toBe(0)
        expect(layout.dyeHeight % 32).toBe(0)
      }
    }
  })

  it('draws storms far smaller than the window, and smaller again on a phone', () => {
    expect(chooseLayout(16 / 9, 'high').featureScale).toBeLessThanOrEqual(0.4)
    expect(chooseLayout(390 / 844, 'low').featureScale).toBeLessThan(chooseLayout(16 / 9, 'high').featureScale)
  })
})

describe('layoutIsStale', () => {
  const layout = chooseLayout(16 / 9, 'high')
  it('keeps the patch for a small change of shape', () => {
    expect(layoutIsStale(layout, 1.7)).toBe(false)
    expect(layoutIsStale(layout, 1.9)).toBe(false)
  })
  it('asks for a new patch when a wide window turns tall', () => expect(layoutIsStale(layout, 0.5)).toBe(true))
  it('asks for a new patch before a widened window could show the same cloud twice', () => expect(layoutIsStale(layout, 2.37)).toBe(true))
  it('is content with the patch it has just chosen, at every shape', () => {
    for (const aspect of SHAPES) expect(layoutIsStale(chooseLayout(aspect, 'high'), aspect)).toBe(false)
  })
})

describe('screenToPatch', () => {
  it('puts the middle of the window near the middle of the patch', () => {
    const place = screenToPatch(0, 0, 16 / 9, chooseLayout(16 / 9, 'high'))
    expect(place.x).toBeCloseTo(0.5)
    expect(Math.abs(place.y - 0.5)).toBeLessThan(0.15)
  })

  it('never shows the same cloud twice, at any shape or after any resize the patch is kept for', () => {
    for (const builtFor of SHAPES) {
      const layout = chooseLayout(builtFor, 'high')
      for (const aspect of [builtFor * 0.75, builtFor, builtFor * 1.08]) {
        if (layoutIsStale(layout, aspect)) continue
        let lowestX = Infinity, highestX = -Infinity, lowestY = Infinity, highestY = -Infinity
        for (let across = -1; across <= 1; across += 0.25) {
          for (let up = -1; up <= 1; up += 0.25) {
            const place = screenToPatch(across, up, aspect, layout)
            lowestX = Math.min(lowestX, place.x)
            highestX = Math.max(highestX, place.x)
            lowestY = Math.min(lowestY, place.y)
            highestY = Math.max(highestY, place.y)
          }
        }
        expect(highestX - lowestX).toBeLessThan(1)
        expect(highestY - lowestY).toBeLessThan(1)
      }
    }
  })

  it('bunches the cloud up towards the top without ever folding it over', () => {
    const layout = chooseLayout(16 / 9, 'high')
    let previous = screenToPatch(0, -1, 16 / 9, layout).y
    const lowStride = screenToPatch(0, -0.8, 16 / 9, layout).y - previous
    for (let up = -0.9; up <= 1.001; up += 0.1) {
      const height = screenToPatch(0, up, 16 / 9, layout).y
      expect(height).toBeGreaterThan(previous)
      previous = height
    }
    const highStride = screenToPatch(0, 1, 16 / 9, layout).y - screenToPatch(0, 0.8, 16 / 9, layout).y
    expect(highStride).toBeGreaterThan(lowStride)
  })

  it('covers the height of the window with a patch no taller than it needs', () => {
    expect(chooseLayout(1, 'high').domainHeight).toBeGreaterThan(VIEW_HEIGHT)
    expect(chooseLayout(1, 'high').domainHeight).toBeLessThan(VIEW_HEIGHT * 1.1)
  })
})

describe('lifeEnvelope', () => {
  it('starts and ends at nothing and is whole in between', () => {
    expect(lifeEnvelope(0, 90)).toBe(0)
    expect(lifeEnvelope(90, 90)).toBe(0)
    expect(lifeEnvelope(45, 90)).toBe(1)
  })
})

describe('swirlRate', () => {
  it('is strongest at the heart and dies away outside', () => {
    expect(swirlRate(0, 0.05, 2)).toBeCloseTo(2.2)
    expect(swirlRate(0.05 * 0.05, 0.05, 2)).toBeLessThan(swirlRate(0, 0.05, 2))
    expect(swirlRate(1, 0.05, 2)).toBeLessThan(1e-6)
  })
})

describe('Winds', () => {
  const layout = chooseLayout(16 / 9, 'high')

  it('repeats exactly for the same seed', () => {
    const first = new Winds(layout, 3)
    const second = new Winds(layout, 3)
    for (let beat = 0; beat < 40; beat++) { first.step(1 / 12); second.step(1 / 12) }
    expect(Array.from(first.vortexData)).toEqual(Array.from(second.vortexData))
  })

  it('stays finite, inside the patch and within its limits over a long run', () => {
    const winds = new Winds(layout, 11)
    for (let beat = 0; beat < 3000; beat++) winds.step(0.5)
    expect(winds.vortices.length).toBeGreaterThan(20)
    expect(winds.vortices.length).toBeLessThanOrEqual(MAX_VORTICES)
    for (const vortex of winds.vortices) {
      expect(Number.isFinite(vortex.x) && Number.isFinite(vortex.y)).toBe(true)
      expect(vortex.x).toBeGreaterThanOrEqual(0)
      expect(vortex.x).toBeLessThanOrEqual(layout.domainWidth)
      expect(vortex.y).toBeGreaterThanOrEqual(0)
      expect(vortex.y).toBeLessThanOrEqual(layout.domainHeight)
    }
    expect(winds.vortexData.every((value) => Number.isFinite(value))).toBe(true)
  }, 20_000)
})
