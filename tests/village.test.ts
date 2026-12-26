import { describe, expect, it } from 'vitest'
import { clamp } from '../src/core/math'
import { Companion, createBall, rollBall } from '../src/experiences/village/companion'
import { bridgeAt, BRIDGES, EDGE, GREAT_TREE, HOUSES, LAND_SIZE, landHeight, pathAt, PATHS, PLACES, POND, START } from '../src/experiences/village/layout'
import { SIGNS, SKILLS } from '../src/experiences/village/profile'
import { Quest, TuneListener, TUNES } from '../src/experiences/village/quest'
import { floorAt, RUN_SPEED, STEEPEST, walk, type Solid, type Walker } from '../src/experiences/village/walker'
import { Terrain } from '../src/experiences/fetch/terrain'
import { RouteFinder } from '../src/experiences/village/route'
import { signFootprint, signMiddle, signTop } from '../src/experiences/village/sign-sizes'
import { ROUTES } from '../src/routes'

const flat = () => 0
const newWalker = (changes: Partial<Walker> = {}): Walker => ({ x: 0, y: 0, z: 0, heading: 0, speed: 0, fall: 0, isGrounded: true, ...changes })
const still = { x: 0, z: 0, isRunning: true, jump: false }
const step = 1 / 60

describe('village content', () => {
  it('gives every sign and skill its own id, and every sign something to say', () => {
    expect(new Set(SIGNS.map((sign) => sign.id)).size).toBe(SIGNS.length)
    expect(new Set(SKILLS.map((skill) => skill.id)).size).toBe(SKILLS.length)
    for (const sign of SIGNS) expect(sign.pages.length).toBeGreaterThan(0)
  })
  it('keeps each page short enough for the dialogue box', () => {
    for (const sign of SIGNS) for (const page of sign.pages) expect(page.length, page).toBeLessThanOrEqual(190)
  })
  it('links only to secure addresses or pages that exist', () => {
    for (const { link } of SIGNS) {
      if (!link) continue
      if (link.address.startsWith('/')) expect(ROUTES.some((route) => route.path === link.address)).toBe(true)
      else expect(new URL(link.address).protocol).toBe('https:')
    }
  })
  it('never publishes an email address, or that Josh is open to work', () => {
    const everything = JSON.stringify([SIGNS, SKILLS])
    expect(everything).not.toMatch(/\w@\w+\.\w/)
    expect(everything).not.toMatch(/open to work|recruiter/i)
  })
})

describe('village map', () => {
  it('puts every sign on dry, reachable ground clear of houses', () => {
    for (const sign of SIGNS) {
      const readerX = sign.x + Math.sin(sign.facing) * 1.6
      const readerZ = sign.z + Math.cos(sign.facing) * 1.6
      expect(Math.hypot(readerX, readerZ), sign.id).toBeLessThan(EDGE)
      expect(Math.hypot(sign.x - POND.x, sign.z - POND.z), sign.id).toBeGreaterThan(POND.radius)
      // Walls are a little wider than the house itself, and the Great Tree's roots reach further.
      for (const house of HOUSES) expect(Math.hypot(readerX - house.x, readerZ - house.z), sign.id).toBeGreaterThan(house.radius * 1.12 + 0.32)
      expect(Math.hypot(readerX - GREAT_TREE.x, readerZ - GREAT_TREE.z), sign.id).toBeGreaterThan(GREAT_TREE.radius * 1.45 + 0.32)
    }
  })
  it('lets a reader stand in front of every sign, with its lettering at a readable height', () => {
    for (const { id } of SIGNS) {
      expect(signFootprint(id) + 0.32, id).toBeLessThan(1.5)
      expect(signMiddle(id), id).toBeGreaterThan(0.8)
      expect(signTop(id), id).toBeGreaterThan(signMiddle(id))
    }
  })
  it('keeps signs apart, so each can be read on its own', () => {
    for (const [index, sign] of SIGNS.entries()) for (const other of SIGNS.slice(index + 1)) expect(Math.hypot(sign.x - other.x, sign.z - other.z), `${sign.id} and ${other.id}`).toBeGreaterThan(2.4)
  })
  it('leads paths past the gate, every house and the Great Tree', () => {
    expect(pathAt(START.x, START.z)).toBeGreaterThan(0.5)
    for (const house of HOUSES) expect(pathAt(house.x + Math.sin(house.facing) * (house.radius + 0.6), house.z + Math.cos(house.facing) * (house.radius + 0.6))).toBeGreaterThan(0.5)
  })
  it('climbs every path gently enough to walk', () => {
    for (const path of PATHS) for (let index = 1; index < path.length; index++) {
      const [startX, startZ] = path[index - 1]
      const [endX, endZ] = path[index]
      const pieces = Math.ceil(Math.hypot(endX - startX, endZ - startZ) / 0.5)
      for (let piece = 0; piece < pieces; piece++) {
        const at = (step: number) => landHeight(startX + ((endX - startX) * step) / pieces, startZ + ((endZ - startZ) * step) / pieces)
        expect(Math.abs(at(piece + 1) - at(piece)), `${startX}, ${startZ}`).toBeLessThan(STEEPEST * 0.4)
      }
    }
  })
  it('rises a long way from the gate to the lookout', () => {
    expect(landHeight(34, -38) - landHeight(START.x, START.z)).toBeGreaterThan(14)
  })
  describe('on foot', () => {
    const walls: Solid[] = [...HOUSES.map((house) => ({ x: house.x, z: house.z, radius: house.radius * 1.12 })), { x: GREAT_TREE.x, z: GREAT_TREE.z, radius: GREAT_TREE.radius * 1.45 }, ...SIGNS.map((sign) => ({ x: sign.x, z: sign.z, radius: signFootprint(sign.id) }))]
    const terrain = new Terrain(landHeight, 252, LAND_SIZE)
    const routes = new RouteFinder((x, z) => terrain.heightAt(x, z), walls)
    const reachable = routes.reachable(START)
    it('can get to every sign, skill and place, and back', () => {
      const goals = [
        ...SIGNS.map((sign) => ({ id: sign.id, x: sign.x + Math.sin(sign.facing) * 1.5, z: sign.z + Math.cos(sign.facing) * 1.5 })),
        ...SKILLS, ...PLACES.filter((place) => ['gate', 'plaza', 'lookout'].includes(place.id)),
      ]
      for (const goal of goals) {
        expect(routes.find(START, goal), `to ${goal.id}`).not.toBeNull()
        expect(routes.find(goal, START), `back from ${goal.id}`).not.toBeNull()
      }
    })
    it('never leaves anyone stuck in a hollow', () => {
      const stuck = routes.cannotReach(START, reachable)
      expect(stuck.slice(0, 12)).toEqual([])
    })
    it('takes the bridge or a path, never a cliff', () => {
      const way = routes.find({ x: -20, z: -25 }, { x: -3, z: -35.4 })!
      expect(way.length).toBeGreaterThan(3)
      expect(way.length).toBeLessThan(16)
      expect(way.some((place) => bridgeAt(place.x, place.z)?.bridge.id === 'ravine')).toBe(true)
    })
  })
  it('names a place for every house', () => {
    for (const house of HOUSES) expect(PLACES.some((place) => place.id === house.place)).toBe(true)
  })
})

describe('walking', () => {
  it('reaches running speed and stops again', () => {
    const walker = newWalker()
    for (let frame = 0; frame < 90; frame++) walk(walker, { ...still, z: 1 }, flat, [], step)
    expect(walker.speed).toBeCloseTo(RUN_SPEED, 1)
    expect(walker.z).toBeGreaterThan(6)
    for (let frame = 0; frame < 60; frame++) walk(walker, still, flat, [], step)
    expect(walker.speed).toBeLessThan(0.01)
  })
  it('slides round a wall instead of passing through', () => {
    const walker = newWalker({ x: 0.1 })
    const house: Solid = { x: 0, z: 3, radius: 1 }
    for (let frame = 0; frame < 240; frame++) {
      walk(walker, { ...still, z: 1 }, flat, [house], step)
      expect(Math.hypot(walker.x - house.x, walker.z - house.z)).toBeGreaterThan(1.3)
    }
    expect(walker.z).toBeGreaterThan(4)
  })
  it('jumps on to a stump, stands on it, and drops off the far side', () => {
    const stump: Solid = { x: 0, z: 2.6, radius: 0.6, top: 0.7 }
    const walker = newWalker()
    let highest = 0
    let stood = false
    for (let frame = 0; frame < 120; frame++) {
      walk(walker, { x: 0, z: 1, isRunning: false, jump: walker.z > 1.1 && walker.z < 1.3 }, flat, [stump], step)
      highest = Math.max(highest, walker.y)
      if (walker.isGrounded && Math.abs(walker.y - 0.7) < 1e-6) stood = true
    }
    expect(highest).toBeGreaterThan(1)
    expect(stood).toBe(true)
    expect(walker.y).toBe(0)
  })
  it('never leaves the village', () => {
    const walker = newWalker()
    for (let frame = 0; frame < 900; frame++) walk(walker, { ...still, x: 1 }, flat, [], step)
    expect(Math.hypot(walker.x, walker.z)).toBeLessThanOrEqual(EDGE + 0.01)
  })
  it('stops at the foot of a cliff, even when jumping, but can drop off the top', () => {
    const cliff = (x: number) => clamp(x - 3, 0, 1) * 2.2
    const walker = newWalker()
    for (let frame = 0; frame < 240; frame++) walk(walker, { ...still, x: 1, jump: frame % 50 === 0 }, cliff, [], step)
    expect(walker.x).toBeLessThan(3.6)
    const above = newWalker({ x: 6, y: 2.2 })
    for (let frame = 0; frame < 240; frame++) walk(above, { ...still, x: -1 }, cliff, [], step)
    expect(above.x).toBeLessThan(0)
    expect(above.y).toBe(0)
  })
  it('crosses each bridge on the deck, and stays between the rails', () => {
    for (const { id, from, to } of BRIDGES) {
      const lengthX = to[0] - from[0]
      const lengthZ = to[1] - from[1]
      const walker = newWalker({ x: from[0], z: from[1], y: from[2] + 0.06, heading: Math.atan2(lengthX, lengthZ) })
      for (let frame = 0; frame < 400 && Math.hypot(walker.x - from[0], walker.z - from[1]) < Math.hypot(lengthX, lengthZ) - 0.5; frame++) {
        // Leaning on one rail the whole way.
        walk(walker, { ...still, x: lengthX - lengthZ * 0.4, z: lengthZ + lengthX * 0.4 }, landHeight, [], step)
        expect(bridgeAt(walker.x, walker.z)?.bridge.id, id).toBe(id)
        expect(walker.y).toBeCloseTo(bridgeAt(walker.x, walker.z)!.height, 1)
      }
      expect(Math.hypot(walker.x - to[0], walker.z - to[1]), id).toBeLessThan(1.5)
    }
  })
  it('wades underneath the pond bridge', () => {
    const deck = bridgeAt(-17, 10)!.height
    expect(floorAt(-17, deck, 10, landHeight, [])).toBe(deck)
    expect(floorAt(-17, landHeight(-17, 10), 10, landHeight, [])).toBeLessThan(deck - 1)
  })
})

describe('Winnie', () => {
  const follow = (companion: Companion, leader: { x: number; z: number; heading: number; speed: number }, seconds: number, ball = createBall()) => {
    const events: (string | null)[] = []
    for (let frame = 0; frame < seconds * 60; frame++) {
      rollBall(ball, flat, [], step)
      events.push(companion.update(leader, ball, ball.y, [], step))
    }
    return events
  }
  it('catches up and settles close by', () => {
    const companion = new Companion({ x: 12, z: 9 })
    follow(companion, { x: 0, z: 0, heading: 0, speed: 0 }, 8)
    expect(Math.hypot(companion.body.x, companion.body.z)).toBeLessThan(2.4)
    expect(companion.stillFor).toBeGreaterThan(1)
  })
  it('fetches a thrown ball and brings it back', () => {
    const companion = new Companion({ x: 1, z: 0 })
    const ball = Object.assign(createBall(), { y: 1.5, velocityY: 5.2, velocityZ: 9.5, state: 'loose' as const })
    const events = follow(companion, { x: 0, z: 0, heading: 0, speed: 0 }, 12, ball)
    expect(events).toContain('picked-up')
    expect(events).toContain('returned')
    expect(ball.state).toBe('held')
  })
})

describe('progress', () => {
  const memory = () => {
    const saved = new Map<string, string>()
    return { read: (key: string) => saved.get(key) ?? null, write: (key: string, value: string) => { saved.set(key, value) } }
  }
  it('remembers what was read and found', () => {
    const storage = memory()
    const quest = new Quest(storage)
    expect(quest.mark('read', 'about')).toBe(true)
    expect(quest.mark('read', 'about')).toBe(false)
    quest.mark('found', 'react')
    const later = new Quest(storage)
    expect([...later.read, ...later.found]).toEqual(['about', 'react'])
  })
  it('survives damaged or outdated progress', () => {
    const storage = memory()
    storage.write('village-progress', '{"read":["about","a-sign-long-gone"],"found":"nonsense"}')
    expect([...new Quest(storage).read]).toEqual(['about'])
    storage.write('village-progress', 'not json')
    expect(new Quest(storage).read.size).toBe(0)
  })
  it('knows when every skill is found', () => {
    const quest = new Quest(memory())
    for (const skill of SKILLS) quest.mark('found', skill.id)
    expect(quest.hasEverySkill).toBe(true)
  })
  it('hears a tune even after wrong notes', () => {
    const listener = new TuneListener()
    const notes = [2, 1, ...TUNES.dusk]
    expect(notes.map((note) => listener.play(note)).filter(Boolean)).toEqual(['dusk'])
  })
})
