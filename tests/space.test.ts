import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { DriftingBody, type Solid } from '../src/experiences/space/drift'
import { BODY_SPHERES, TETHER_CLIP } from '../src/experiences/space/explorer'
import { BARREL, MAST, RIGHT_ARM, distanceInShipSpace, drumRadius, keepOutDistance, keepOutNormal, shipDistance, shipNormal, toScene, toShipSpace } from '../src/experiences/space/hull-shape'
import { ROPE_GIVE, Rope, holdOnLine, payOut } from '../src/experiences/space/tether'
import { createSpectrum, FLASH_PEAK, FLASH_SECONDS, flashAt } from '../src/experiences/space/spectrum'
import { REVEAL_SECONDS, SWARM_FAR, SWARM_NEAR, moteDistance, moteJourney, revealAt, scatterMotes, stepReveal, swarmSize } from '../src/experiences/space/swarm'
import { createRandom } from '../src/core/math'

const HULL: Solid = { distance: shipDistance, normal: shipNormal }
const KEEP_OUT: Solid = { distance: keepOutDistance, normal: keepOutNormal }
const NOTHING = new Vector3()

describe('ship shape', () => {
  it('measures distance to the barrel, inside and out', () => {
    const middle = (BARREL.near + BARREL.far) / 2
    const radius = drumRadius(BARREL, middle)
    expect(distanceInShipSpace(0, radius + 1, middle)).toBeCloseTo(1, 5)
    expect(distanceInShipSpace(0, radius - 0.3, middle)).toBeCloseTo(-0.3, 5)
    expect(distanceInShipSpace(0, 0, middle)).toBeLessThan(-1)
  })
  it('includes the side modules and the mast', () => {
    const [x, y, z] = RIGHT_ARM.to.map((value, axis) => (value + RIGHT_ARM.from[axis]) / 2)
    expect(distanceInShipSpace(x, y, z)).toBeLessThan(0)
    expect(distanceInShipSpace(0, MAST.base + MAST.height / 2, MAST.z)).toBeLessThan(0)
    expect(distanceInShipSpace(0, MAST.base + MAST.height + 3, MAST.z)).toBeGreaterThan(2)
  })
  it('converts between the scene and ship space and back', () => {
    const there = toShipSpace({ x: 0, y: 0, z: 0 }, 1.5, -2, -7)
    const back = toScene({ x: 0, y: 0, z: 0 }, there.x, there.y, there.z)
    expect(back.x).toBeCloseTo(1.5, 6)
    expect(back.y).toBeCloseTo(-2, 6)
    expect(back.z).toBeCloseTo(-7, 6)
  })
  it('points straight out of the hull', () => {
    const above = toScene({ x: 0, y: 0, z: 0 }, 0, 3, -9)
    const normal = shipNormal({ x: 0, y: 0, z: 0 }, above.x, above.y, above.z)
    expect(normal.y).toBeGreaterThan(0.95)
    expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1, 5)
  })
})

describe('tether reel', () => {
  it('keeps some slack, never less line than the distance, never more than the tether', () => {
    expect(payOut(0, 2, 6, 1 / 60)).toBeGreaterThan(2)
    expect(payOut(0, 2, 6, 1 / 60)).toBeLessThan(3)
    expect(payOut(1, 5.9, 6, 1 / 60)).toBe(6)
    expect(payOut(3, 50, 6, 1 / 60)).toBe(6)
  })
  it('pays out at once and winds back in slowly', () => {
    expect(payOut(2, 4, 6, 1 / 60)).toBeGreaterThan(4)
    const wound = payOut(6, 1, 6, 1 / 60)
    expect(wound).toBeLessThan(6)
    expect(wound).toBeGreaterThan(5.9)
    let line = 6
    for (let frame = 0; frame < 600; frame++) line = payOut(line, 1, 6, 1 / 60)
    expect(line).toBeCloseTo(payOut(0, 1, 6, 1 / 60), 6)
  })
})

describe('rope', () => {
  it('stays pinned at both ends and keeps its length while one end is whipped about', () => {
    const rope = new Rope(24)
    const anchor = new Vector3(0, 0, 0)
    const clip = new Vector3(2, 1, 0)
    for (let frame = 0; frame < 400; frame++) {
      clip.set(2 + Math.sin(frame * 0.06) * 1.2, 1 + Math.cos(frame * 0.05), Math.sin(frame * 0.02))
      rope.step(anchor, clip, 4, 1 / 120, new Vector3(0, -0.5, 0))
      expect(rope.length).toBeLessThan(4.3)
      expect(rope.length).toBeGreaterThan(clip.length() - 1e-3)
    }
    expect([...rope.points.slice(0, 3)]).toEqual([0, 0, 0])
    expect(rope.points[24 * 3]).toBeCloseTo(clip.x, 5)
    expect(rope.points[24 * 3 + 1]).toBeCloseTo(clip.y, 5)
    expect(rope.points.every(Number.isFinite)).toBe(true)
  })
  it('lies on the hull instead of cutting through it', () => {
    const rope = new Rope(24)
    const left = toScene({ x: 0, y: 0, z: 0 }, -2.4, 0.9, -9)
    const right = toScene({ x: 0, y: 0, z: 0 }, 2.4, 0.9, -9)
    const anchor = new Vector3(left.x, left.y, left.z)
    const clip = new Vector3(right.x, right.y, right.z)
    for (let frame = 0; frame < 600; frame++) rope.step(anchor, clip, 6.5, 1 / 120, new Vector3(0, -0.5, 0), HULL)
    for (let offset = 0; offset < rope.points.length; offset += 3) {
      expect(shipDistance(rope.points[offset], rope.points[offset + 1], rope.points[offset + 2])).toBeGreaterThan(-0.02)
    }
  })
})

describe('drifting body', () => {
  it('keeps its speed and spin when nothing touches it', () => {
    const body = new DriftingBody()
    body.velocity.set(1, 0.5, 0)
    body.spin.set(0, 2, 0)
    for (let step = 0; step < 120; step++) body.step(1 / 120, NOTHING, NOTHING)
    expect(body.position.x).toBeCloseTo(1, 5)
    expect(body.position.y).toBeCloseTo(0.5, 5)
    expect(body.spin.y).toBe(2)
    expect(body.orientation.length()).toBeCloseTo(1, 6)
  })
  it('is stopped by the tether and sent back', () => {
    const body = new DriftingBody()
    const anchor = new Vector3(0, 0, 0)
    body.position.set(1, 0, 0)
    body.velocity.set(6, 2, 0)
    let furthest = 0
    let tug = 0
    for (let step = 0; step < 480; step++) {
      body.step(1 / 120, NOTHING, NOTHING)
      tug = Math.max(tug, body.restrain(anchor, TETHER_CLIP, 5))
      const clip = TETHER_CLIP.clone().applyQuaternion(body.orientation).add(body.position)
      furthest = Math.max(furthest, clip.distanceTo(anchor))
    }
    expect(furthest).toBeLessThanOrEqual(5 + 1e-6)
    expect(tug).toBeGreaterThan(3)
    // Heading back towards the anchor, slower than it left, and turning from the off-centre pull.
    expect(body.velocity.dot(body.position)).toBeLessThan(0)
    expect(body.velocity.length()).toBeLessThan(6.4)
    expect(body.spin.length()).toBeGreaterThan(0)
  })
  it('never passes through the hull, however hard it is thrown at it', () => {
    for (const [speed, aimX, startZ] of [[4, 0, -1], [25, 0.3, -3], [60, -0.5, 0], [12, 1.2, -6]]) {
      const body = new DriftingBody()
      body.position.set(aimX * 2, 2.5, startZ)
      body.velocity.set(-aimX, -1, -0.15).normalize().multiplyScalar(speed)
      body.spin.set(1, 2, 3)
      let deepest = Infinity
      for (let step = 0; step < 360; step++) {
        body.step(1 / 120, NOTHING, NOTHING)
        body.bump(BODY_SPHERES, HULL, 0.45)
        for (const sphere of BODY_SPHERES) {
          const centre = sphere.offset.clone().applyQuaternion(body.orientation).add(body.position)
          deepest = Math.min(deepest, shipDistance(centre.x, centre.y, centre.z) - sphere.radius)
        }
      }
      expect(deepest).toBeGreaterThan(-0.12)
      // It ends up outside, moving away.
      expect(shipDistance(body.position.x, body.position.y, body.position.z)).toBeGreaterThan(0.2)
    }
  })
  it('slides round the hull under a steady hard shove, as when dragged into it, and never sinks in', () => {
    const body = new DriftingBody()
    body.position.set(-1.05, 0, -1.4)
    const shove = new Vector3()
    let deepest = Infinity
    for (let step = 0; step < 600; step++) {
      shove.set(0.3, -1, 0).multiplyScalar(90).addScaledVector(body.velocity, -13)
      body.step(1 / 120, shove, NOTHING)
      body.bump(BODY_SPHERES, HULL, 0.45)
      for (const sphere of BODY_SPHERES) {
        const centre = sphere.offset.clone().applyQuaternion(body.orientation).add(body.position)
        deepest = Math.min(deepest, shipDistance(centre.x, centre.y, centre.z) - sphere.radius)
      }
    }
    expect(deepest).toBeGreaterThan(-0.12)
  })
  it('cannot be dragged down a flank and out of sight under the hull', () => {
    for (const startX of [-1.05, -2.6, 2.2]) {
      const body = new DriftingBody()
      body.position.set(startX, 0, -1.4)
      const shove = new Vector3()
      let lowest = Infinity
      for (let step = 0; step < 720; step++) {
        shove.set(Math.sign(startX) * -0.2, -1, 0).multiplyScalar(90).addScaledVector(body.velocity, -13)
        body.step(1 / 120, shove, NOTHING)
        body.bump(BODY_SPHERES, KEEP_OUT, 0.45)
        lowest = Math.min(lowest, toShipSpace({ x: 0, y: 0, z: 0 }, body.position.x, body.position.y, body.position.z).y)
      }
      // The hull's axis is at height 0 in ship space: the body stays level with its waist or above.
      expect(lowest).toBeGreaterThan(-0.2)
      expect(shipDistance(body.position.x, body.position.y, body.position.z)).toBeGreaterThan(0)
    }
  })
  it('is held by the line itself when the line wraps the hull, so the line never stretches', () => {
    const body = new DriftingBody()
    const rope = new Rope(30)
    const drape = new Vector3(0, -0.5, 0)
    const start = toScene({ x: 0, y: 0, z: 0 }, -0.2, 1.9, -12.4)
    const anchor = new Vector3(start.x, start.y, start.z)
    const length = 4.8
    body.position.set(-1.1, 0.3, -1.4)
    const shove = new Vector3()
    const clip = new Vector3()
    let line = 2
    let longest = 0
    for (let step = 0; step < 1200; step++) {
      // Hauled hard to the right and down, across the top of the hull and over its far shoulder.
      shove.set(1, -0.5, -0.1).multiplyScalar(90).addScaledVector(body.velocity, -13)
      body.step(1 / 120, shove, NOTHING)
      clip.copy(TETHER_CLIP).applyQuaternion(body.orientation).add(body.position)
      line = Math.min(Math.max(payOut(line, clip.distanceTo(anchor), length, 1 / 120), rope.length / ROPE_GIVE), length)
      body.restrain(anchor, TETHER_CLIP, length)
      body.bump(BODY_SPHERES, KEEP_OUT, 0.45)
      clip.copy(TETHER_CLIP).applyQuaternion(body.orientation).add(body.position)
      rope.step(anchor, clip, Math.max(line, clip.distanceTo(anchor)), 1 / 120, drape, HULL)
      holdOnLine(body, rope, TETHER_CLIP, length)
      if (step > 300) longest = Math.max(longest, rope.length)
    }
    expect(longest).toBeLessThan(length * 1.06)
    expect(body.position.x).toBeGreaterThan(1)
  })
})

describe('the infrared swarm', () => {
  it('lays out the same swarm from the same seed, with every number in range', () => {
    const first = scatterMotes(2000, createRandom(7))
    const second = scatterMotes(2000, createRandom(7))
    expect(Array.from(first.lanes)).toEqual(Array.from(second.lanes))
    expect(first.lanes.length).toBe(8000)
    for (let mote = 0; mote < 2000; mote++) {
      const [phase, pace, size] = [first.lanes[mote * 4 + 2], first.lanes[mote * 4 + 3], first.traits[mote * 4]]
      expect(phase).toBeGreaterThanOrEqual(0)
      expect(phase).toBeLessThan(1)
      expect(pace).toBeGreaterThan(0.29)
      expect(pace).toBeLessThan(1.41)
      expect(size).toBeGreaterThan(0.0029)
      expect(size).toBeLessThan(0.059)
    }
  })

  it('gathers motes into bands and clumps instead of spreading them evenly', () => {
    const { lanes } = scatterMotes(6000, createRandom(11))
    const cells = new Array<number>(144).fill(0)
    for (let mote = 0; mote < 6000; mote++) {
      const column = Math.floor((lanes[mote * 4] + 1.2) / 0.2)
      const row = Math.floor((lanes[mote * 4 + 1] + 1.2) / 0.2)
      if (column >= 0 && column < 12 && row >= 0 && row < 12) cells[row * 12 + column] += 1
    }
    const mean = cells.reduce((sum, cell) => sum + cell, 0) / cells.length
    const spread = Math.sqrt(cells.reduce((sum, cell) => sum + (cell - mean) ** 2, 0) / cells.length)
    // An even scatter would vary by about the square root of the mean, roughly 0.15 of it here.
    expect(spread / mean).toBeGreaterThan(0.5)
    // Still, no part of the view is left empty.
    expect(cells.filter((cell) => cell === 0).length).toBeLessThan(8)
  })

  it('carries each mote steadily from far to near and starts it again', () => {
    expect(moteJourney(0.25, 1, 0)).toBeCloseTo(0.25)
    const span = SWARM_NEAR - SWARM_FAR
    expect(moteJourney(0, 0.5, span)).toBeCloseTo(0.5)
    expect(moteJourney(0.9, 1, span * 0.2)).toBeCloseTo(0.1)
    expect(moteJourney(0.1, 1, -span * 0.2)).toBeCloseTo(0.9)
    expect(moteDistance(0)).toBe(1)
    expect(moteDistance(1)).toBe(0)
    // Slower close to the ship than far from it.
    expect(moteDistance(0.1) - moteDistance(0.2)).toBeGreaterThan(moteDistance(0.8) - moteDistance(0.9))
  })

  it('reveals the swarm from the planet outwards, and hides it faster than it shows it', () => {
    for (const journey of [0, 0.3, 0.7, 1]) {
      expect(revealAt(0, journey)).toBe(0)
      expect(revealAt(1, journey)).toBe(1)
    }
    expect(revealAt(0.4, 0.1)).toBeGreaterThan(revealAt(0.4, 0.45))
    expect(revealAt(0.4, 0.9)).toBe(0)
    let reveal = 0
    for (let frame = 0; frame < 12; frame++) reveal = stepReveal(reveal, true, 1 / 60)
    expect(reveal).toBeCloseTo(0.2 / REVEAL_SECONDS)
    for (let frame = 0; frame < 600; frame++) reveal = stepReveal(reveal, true, 1 / 60)
    expect(reveal).toBe(1)
    for (let frame = 0; frame < 24; frame++) reveal = stepReveal(reveal, false, 1 / 60)
    expect(reveal).toBe(0)
  })

  it('is sized for the device', () => {
    expect(swarmSize(true)).toBeGreaterThanOrEqual(9000)
    expect(swarmSize(true)).toBeLessThanOrEqual(18000)
    expect(swarmSize(false)).toBeLessThanOrEqual(9000)
    expect(swarmSize(false)).toBeLessThan(swarmSize(true))
  })
})

describe('switching to infrared', () => {
  it('flashes once: sharp up, gone in under half a second', () => {
    expect(flashAt(0)).toBe(0)
    expect(flashAt(FLASH_PEAK)).toBe(1)
    expect(flashAt(0.2)).toBeLessThan(0.5)
    expect(flashAt(FLASH_SECONDS)).toBe(0)
    expect(FLASH_SECONDS).toBeLessThan(0.5)
  })

  it('changes the view behind the flash, both ways', () => {
    const spectrum = createSpectrum()
    expect(spectrum.update(1 / 60, false)).toBe(0)
    for (const target of [1, 0]) {
      spectrum.set(target === 1)
      let amount = 0
      for (let frame = 0; frame < 15; frame++) amount = spectrum.update(1 / 60, false)
      expect(amount).toBe(target)
      expect(spectrum.mesh.visible).toBe(true)
      for (let frame = 0; frame < 15; frame++) spectrum.update(1 / 60, false)
      expect(spectrum.mesh.visible).toBe(false)
    }
  })

  it('does not flash with reduced motion, or a second time when switched back mid-flash', () => {
    const still = createSpectrum()
    still.set(true)
    still.update(0.05, true)
    expect(still.mesh.visible).toBe(false)
    const hurried = createSpectrum()
    hurried.set(true)
    hurried.update(0.3, false)
    hurried.set(false)
    hurried.update(0.11, false)
    expect(hurried.mesh.visible).toBe(false)
  })
})
