import { describe, expect, it } from 'vitest'
import { decide, move, type DogBody, type DogSenses } from '../src/experiences/fetch/dog-brain'
import { predictPath, throwSpeed } from '../src/experiences/fetch/toys'
import { WaterSurface } from '../src/experiences/home/water'
import { photoIndex, PHOTOS } from '../src/experiences/particlepeg/photos'
import { EMPTY_BELOW, inkWash, openDark, removeCornerMark, sampleGrid } from '../src/experiences/particlepeg/sampling'
import { strokeForce, strokeSteps, strokeWeight, Trail, TRAIL_SECONDS, trailIntensity } from '../src/experiences/particlepeg/trail'
import { ARRIVE_SECONDS, arriving, LEAVE_SECONDS, leaving, REST } from '../src/experiences/particlepeg/transition'

describe('water', () => {
  it('spreads a disturbance outwards, evenly, then settles', () => {
    const water = new WaterSurface(65, 13)
    water.disturb(0, 0, 0.5, 5)
    expect(water.heightAt(3, 0)).toBe(0)
    let peak = 0
    for (let step = 0; step < 60; step++) {
      water.step(1 / 60)
      peak = Math.max(peak, Math.abs(water.heightAt(3, 0)))
    }
    expect(peak).toBeGreaterThan(0.005)
    expect(water.heightAt(3, 0)).toBeCloseTo(water.heightAt(0, -3), 5)
    for (let step = 0; step < 60 * 30; step++) water.step(1 / 60)
    expect(Math.max(...water.heights.map(Math.abs))).toBeLessThan(0.002)
  })
  it('stays stable under constant heavy stirring on the finest grid', () => {
    const water = new WaterSurface(128, 26)
    for (let step = 0; step < 900; step++) {
      water.disturb(Math.sin(step) * 5, Math.cos(step * 0.7) * 5, 0.55, 4)
      water.step(1 / 60)
    }
    expect(water.heights.every((height) => Number.isFinite(height) && Math.abs(height) < 25)).toBe(true)
  })
})

describe('dot grid', () => {
  const image = { width: 4, height: 2, values: Float32Array.from([0, 0.1, 1, 1, 0, 0.2, 0.5, 1]) }
  it('gives every lit cell one dot on a regular grid, in reading order, and drops the dark ones', () => {
    const grid = sampleGrid(image, 4)
    expect([grid.columns, grid.rows, grid.count]).toEqual([4, 2, 5])
    expect(Array.from(grid.dots).map((value) => Math.round(value * 10) / 10)).toEqual([2, 0, 1, 3, 0, 1, 1, 1, 0.2, 2, 1, 0.5, 3, 1, 1])
  })
  it('keeps a cell exactly at the threshold and drops one just under it', () => {
    const edge = { width: 2, height: 1, values: Float32Array.from([EMPTY_BELOW, EMPTY_BELOW - 0.001]) }
    expect(sampleGrid(edge, 2).count).toBe(1)
  })
  it('averages the pixels under a cell and keeps the proportions of the image', () => {
    const grid = sampleGrid(image, 2)
    expect([grid.columns, grid.rows]).toEqual([2, 1])
    expect(grid.count).toBe(1)
    expect(Array.from(grid.dots.subarray(0, 2))).toEqual([1, 0])
    expect(grid.dots[2]).toBeCloseTo(0.875, 5)
  })
  it('never asks for more columns than the image has, and copes with an empty image', () => {
    expect(sampleGrid(image, 4000).columns).toBe(4)
    expect(sampleGrid({ width: 3, height: 3, values: new Float32Array(9) }, 3).count).toBe(0)
  })
})

describe('ink for light mode', () => {
  // A lit ring with a dark hole in it, on a dark ground.
  const size = 9
  const values = new Float32Array(size * size)
  for (let row = 2; row <= 6; row++) for (let column = 2; column <= 6; column++) values[row * size + column] = row === 4 && column === 4 ? 0 : 1
  const image = { width: size, height: size, values }
  it('tells the empty ground from a dark opening inside the landmark', () => {
    const open = openDark(image)
    expect(open[0]).toBe(1)
    expect(open[4 * size + 4]).toBe(0)
    expect(open[2 * size + 2]).toBe(0)
  })
  it('inks the opening fully, leaves lit surfaces bare and the far ground white', () => {
    const none = { ...image, values: new Float32Array(size * size) }
    const ink = inkWash(image, none, none)
    expect(ink.values[4 * size + 4]).toBe(1)
    expect(ink.values[2 * size + 2]).toBe(0)
    expect(ink.values[0]).toBe(0)
  })
})

describe('corner mark', () => {
  const blank = () => ({ width: 200, height: 100, values: new Float32Array(200 * 100) })
  it('is removed when it stands alone', () => {
    const image = blank()
    image.values[92 * 200 + 192] = 1
    image.values[10 * 200 + 10] = 1
    const cleaned = removeCornerMark(image)
    expect(cleaned.values[92 * 200 + 192]).toBe(0)
    expect(cleaned.values[10 * 200 + 10]).toBe(1)
  })
  it('is left alone when the picture reaches into that corner', () => {
    const image = blank()
    image.values.fill(1, 92 * 200, 93 * 200)
    expect(removeCornerMark(image)).toBe(image)
  })
})

describe('pointer trail', () => {
  it('swells over the first 30% of its life, then fades to nothing', () => {
    expect(trailIntensity(0)).toBe(0)
    expect(trailIntensity(TRAIL_SECONDS * 0.15)).toBeGreaterThan(0.5)
    expect(trailIntensity(TRAIL_SECONDS * 0.3)).toBeCloseTo(1, 5)
    expect(trailIntensity(TRAIL_SECONDS * 0.65)).toBeLessThan(trailIntensity(TRAIL_SECONDS * 0.4))
    expect(trailIntensity(TRAIL_SECONDS)).toBe(0)
    expect(trailIntensity(TRAIL_SECONDS + 1)).toBe(0)
  })
  it('pushes by speed: nothing for a still pointer, everything for a fast stroke, the same at any event rate', () => {
    expect(strokeForce(0, 1 / 60)).toBe(0)
    expect(strokeForce(0.01, 0)).toBe(0)
    expect(strokeForce(0.005, 1 / 60)).toBeCloseTo(0.25, 5)
    expect(strokeForce(0.01, 1 / 60)).toBeCloseTo(1, 5)
    expect(strokeForce(0.5, 1 / 60)).toBe(1)
    expect(strokeForce(0.0025, 1 / 120)).toBeCloseTo(strokeForce(0.005, 1 / 60), 5)
  })
  it('fills a long movement with points and counts each fairly', () => {
    expect(strokeSteps(0.001, 0.045)).toBe(1)
    expect(strokeSteps(0.2, 0.045)).toBe(5)
    expect(strokeSteps(100, 0.045)).toBe(32)
    expect(strokeWeight(0.2, 1 / 60, 0.045, 5)).toBeCloseTo(0.889, 2)
    expect(strokeWeight(0.001, 1 / 60, 0.045, 1)).toBeCloseTo(1, 5)
    expect(strokeWeight(0.001, 1 / 120, 0.045, 1)).toBeCloseTo(0.5, 5)
  })
  it('draws a soft mark that grows, leaves no gaps along a stroke, and clears itself', () => {
    const trail = new Trail(64, 36)
    expect(trail.update(0.1)).toBe(false)
    for (let step = 0; step <= 8; step++) trail.add(0.2 + step * 0.075, 0.5, 0.15, 1)
    trail.add(0.5, 0.9, 0.15, 0) // no force, no mark
    expect(trail.pointCount).toBe(9)
    expect(trail.update(0.1)).toBe(true)
    const early = trail.values[18 * 64 + 32]
    trail.update(0.5)
    const along = Array.from({ length: 9 }, (_, step) => trail.values[18 * 64 + Math.round((0.2 + step * 0.075) * 64)])
    const between = trail.values[18 * 64 + Math.round(0.2375 * 64)]
    expect(Math.min(...along)).toBeGreaterThan(early)
    expect(between).toBeGreaterThan(Math.min(...along) * 0.8)
    expect(trail.values[2 * 64 + 2]).toBe(0)
    expect(trail.update(TRAIL_SECONDS)).toBe(true)
    expect(trail.pointCount).toBe(0)
    expect(trail.values.every((value) => value === 0)).toBe(true)
    expect(trail.update(0.1)).toBe(false)
  })
})

describe('picture change', () => {
  it('shrinks the dots to nothing before the leaving ends, wherever it started from', () => {
    expect(leaving(REST, 0)).toEqual(REST)
    const gone = leaving(REST, LEAVE_SECONDS * 0.8)
    expect(gone.size).toBe(0)
    expect(leaving(REST, LEAVE_SECONDS)).toEqual({ size: 0, scatter: 5, depth: -20 })
    const interrupted = arriving(0.3)
    expect(leaving(interrupted, 0)).toEqual(interrupted)
    expect(leaving(interrupted, LEAVE_SECONDS).size).toBe(0)
  })
  it('arrives small, loose and in front, and ends exactly at rest', () => {
    expect(arriving(0)).toEqual({ size: 0.5, scatter: 5, depth: 40 })
    expect(arriving(1).depth).toBeGreaterThan(REST.depth)
    const settled = arriving(ARRIVE_SECONDS)
    expect(settled.size).toBeCloseTo(REST.size, 5)
    expect(settled.scatter).toBeCloseTo(REST.scatter, 5)
    expect(settled.depth).toBeCloseTo(REST.depth, 5)
  })
})

describe('photoIndex', () => {
  it('wraps both ways and tolerates nonsense', () => {
    expect(photoIndex(-1)).toBe(PHOTOS.length - 1)
    expect(photoIndex(PHOTOS.length)).toBe(0)
    expect(photoIndex('abc')).toBe(0)
    expect(photoIndex(null)).toBe(0)
  })
})

describe('throws', () => {
  const distance = (toy: 'ball' | 'frisbee' | 'stick', power: number) => {
    const path = new Float32Array(3 * 200)
    predictPath(toy, { x: 0, y: 1.4, z: 0 }, throwSpeed(toy, power, 0), path)
    for (let index = 1; index < 200; index++) if (path[index * 3 + 1] < 0) return -path[index * 3 + 2]
    return Infinity
  }
  it('go forwards, further with more power, and stay inside the field', () => {
    for (const toy of ['ball', 'frisbee', 'stick'] as const) {
      expect(distance(toy, 0.2)).toBeGreaterThan(2)
      expect(distance(toy, 1)).toBeGreaterThan(distance(toy, 0.5))
      expect(distance(toy, 1)).toBeLessThan(42)
    }
  })
})

describe('dog', () => {
  const createDog = (): DogBody => ({ x: 0, z: 0, heading: 0, speed: 0, lift: 0, liftSpeed: 0 })
  const senses = (changes: Partial<DogSenses>): DogSenses => ({
    toyState: 'held', home: { x: 0, z: 0 }, whistle: null, steer: null,
    toy: { x: 0, z: 0, height: 0, velocityX: 0, velocityY: 0, velocityZ: 0 }, ...changes,
  })
  const run = (dog: DogBody, getSenses: () => DogSenses, seconds: number, obstacles: { x: number; z: number; radius: number }[] = []) => {
    for (let step = 0; step < seconds * 60; step++) {
      const decision = decide(dog, getSenses())
      if (decision.shouldPickUp || decision.shouldDrop) return decision
      move(dog, decision, obstacles, 0, 1 / 60)
    }
    return null
  }

  it('waits while the toy is held', () => {
    const dog = createDog()
    run(dog, () => senses({}), 3)
    expect(Math.hypot(dog.x, dog.z)).toBeLessThan(0.01)
  })
  it('runs to a loose toy and picks it up', () => {
    const toy = { x: 6, z: -15, height: 0.1, velocityX: 0, velocityY: 0, velocityZ: 0 }
    expect(run(createDog(), () => senses({ toyState: 'loose', toy }), 6)?.shouldPickUp).toBe(true)
  })
  it('goes round a tree in its way', () => {
    const toy = { x: 0, z: -14, height: 0.1, velocityX: 0, velocityY: 0, velocityZ: 0 }
    expect(run(createDog(), () => senses({ toyState: 'loose', toy }), 8, [{ x: 0, z: -7, radius: 0.5 }])?.shouldPickUp).toBe(true)
  })
  it('brings the toy home and drops it', () => {
    const dog = { ...createDog(), x: 10, z: -10 }
    expect(run(dog, () => senses({ toyState: 'carried' }), 8)?.shouldDrop).toBe(true)
  })
  it('leaps for a falling toy within reach, but not for one far overhead', () => {
    const falling = { x: 1, z: 0, height: 1.8, velocityX: 0, velocityY: -2, velocityZ: 0 }
    expect(decide(createDog(), senses({ toyState: 'loose', toy: falling })).shouldLeap).toBe(true)
    expect(decide(createDog(), senses({ toyState: 'loose', toy: { ...falling, height: 6 } })).shouldLeap).toBe(false)
  })
  it('lands again after a leap', () => {
    const dog = createDog()
    move(dog, { mood: 'chasing', goal: null, topSpeed: 0, shouldPickUp: false, shouldDrop: false, shouldLeap: true }, [], 0, 1 / 60)
    expect(dog.lift).toBeGreaterThan(0)
    for (let step = 0; step < 90; step++) move(dog, decide(dog, senses({})), [], 0, 1 / 60)
    expect(dog.lift).toBe(0)
  })
})
