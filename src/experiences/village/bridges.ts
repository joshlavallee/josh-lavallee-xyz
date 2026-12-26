import { BoxGeometry, CylinderGeometry, TorusGeometry } from 'three'
import { createRandom } from '../../core/math'
import { limb } from './forms'
import type { Triple } from './houses'
import { deckHeight, type Bridge } from './layout'
import { GRAIN } from './paint'
import type { ShapeBuilder } from './shapes'
import type { Solid } from './walker'

const WOOD = '#6b4423'
const ROPE = '#d8b27c'

/** Where a bridge is in the world: a point so far along it and so far to one side, lifted above the deck. */
function span(bridge: Bridge) {
  const [fromX, fromZ] = bridge.from
  const lengthX = bridge.to[0] - fromX
  const lengthZ = bridge.to[1] - fromZ
  const length = Math.hypot(lengthX, lengthZ)
  return {
    length,
    heading: Math.atan2(-lengthZ, lengthX),
    place: (along: number, aside: number, lift = 0): Triple => [fromX + lengthX * along - (lengthZ * aside) / length, deckHeight(bridge, Math.min(Math.max(along, 0), 1)) + lift, fromZ + lengthZ * along + (lengthX * aside) / length],
    slope: (along: number) => Math.atan((deckHeight(bridge, along + 0.01) - deckHeight(bridge, along - 0.01)) / (length * 0.02)),
  }
}

/** The arched timber bridge over the pond: stout posts and a rope rail. */
export function drawTimberBridge(shapes: ShapeBuilder, bridge: Bridge) {
  const { length, heading, place, slope } = span(bridge)
  const planks = Math.round(length / 0.43)
  for (let plank = 0; plank < planks; plank++) {
    const along = (plank + 0.5) / planks
    shapes.within(...place(along, 0), heading, () => {
      shapes.add(new BoxGeometry(length / planks - 0.04, 0.09, bridge.halfWidth * 2 + (plank % 3) * 0.05), plank % 4 ? '#a57743' : '#96693a', { at: [0, -0.045, 0], turn: [0, (plank % 2 - 0.5) * 0.03, slope(along)], mottle: 0.12, grain: GRAIN.wood })
      if (plank % 5 === 0 || plank === planks - 1) for (const side of [-1, 1]) {
        shapes.add(new CylinderGeometry(0.07, 0.09, 2.3, 7), WOOD, { at: [0, -0.15, side * (bridge.halfWidth + 0.05)], grain: GRAIN.wood })
        shapes.add(new CylinderGeometry(0.1, 0.1, 0.07, 7), '#8a5a2e', { at: [0, 1.02, side * (bridge.halfWidth + 0.05)] })
      }
    })
  }
  for (const side of [-1, 1]) {
    // Beams under the deck, so it does not seem to float.
    shapes.add(limb(Array.from({ length: 9 }, (_, piece) => place(piece / 8, side * (bridge.halfWidth - 0.15), -0.17)), 0.09, 0.09, 5, 16), '#5f4128', { grain: GRAIN.wood })
    shapes.add(limb(Array.from({ length: 21 }, (_, piece) => place(piece / 20, side * (bridge.halfWidth + 0.05), 0.9 - Math.abs(Math.sin(piece * Math.PI * 0.2 * 2.5)) * 0.07)), 0.035, 0.035, 5, 40), ROPE, { mottle: 0.08 })
  }
}

/**
 * The rope bridge over the ravine: uneven planks slung between two pairs of anchor posts,
 * sagging in the middle. The posts are solid; the ropes are only for show, since the walker
 * is already kept on the deck.
 */
export function drawRopeBridge(shapes: ShapeBuilder, bridge: Bridge, solids: Solid[]) {
  const random = createRandom(41)
  const { length, heading, place, slope } = span(bridge)
  const planks = Math.round(length / 0.4)
  const edge = bridge.halfWidth + 0.06
  /** Height of the hand rope above the deck: head-high at the posts, hip-high in the middle. */
  const hand = (along: number) => 0.95 + 0.85 * (2 * along - 1) ** 2
  for (let plank = 0; plank < planks; plank++) {
    const along = (plank + 0.5) / planks
    const width = bridge.halfWidth * 2 + 0.1 + random() * 0.22
    shapes.within(...place(along, (random() - 0.5) * 0.08), heading, () => {
      shapes.add(new BoxGeometry(length / planks - 0.07, 0.07, width), ['#a57743', '#8f6537', '#b5894f'][plank % 3], { at: [0, -0.035, 0], turn: [(random() - 0.5) * 0.09, (random() - 0.5) * 0.12, slope(along) + (random() - 0.5) * 0.05], mottle: 0.14, grain: GRAIN.wood })
    })
    // A thin rope from the hand rope down to the deck, every other plank.
    if (plank % 2 === 0) for (const side of [-1, 1]) {
      const [x, y, z] = place(along, side * edge)
      shapes.add(new CylinderGeometry(0.014, 0.014, hand(along), 4, 1, true), ROPE, { at: [x, y + hand(along) / 2, z], mottle: 0.05 })
    }
  }
  for (const side of [-1, 1]) {
    const points = (lift: (along: number) => number, reach: number) => Array.from({ length: 25 }, (_, piece): Triple => { const along = -reach + (piece / 24) * (1 + reach * 2); return place(along, side * edge, lift(Math.min(Math.max(along, 0), 1))) })
    shapes.add(limb(points(hand, 0.03), 0.04, 0.04, 5, 48), ROPE, { mottle: 0.1 })
    shapes.add(limb(points(() => -0.09, 0.03), 0.05, 0.05, 5, 48), '#b8935f', { mottle: 0.1 })
    for (const end of [0, 1]) {
      const along = end ? 1.03 : -0.03
      const [x, y, z] = place(along, side * (edge + 0.06))
      shapes.within(x, y, z, heading, () => {
        shapes.add(new CylinderGeometry(0.11, 0.15, 2.6, 8), WOOD, { at: [0, 0.75, 0], turn: [side * 0.07, 0, (end ? 1 : -1) * 0.08], grain: GRAIN.wood, mottle: 0.1 })
        shapes.add(new CylinderGeometry(0.15, 0.15, 0.09, 8), '#8a5a2e', { at: [(end ? -1 : 1) * 0.1, 2.05, side * 0.09] })
        shapes.add(new TorusGeometry(0.15, 0.035, 5, 10), ROPE, { at: [(end ? -1 : 1) * 0.08, 1.82, side * 0.07], turn: [Math.PI / 2, 0, 0] })
        // A stay running back from the post to a peg in the ground.
        shapes.add(limb([[(end ? -1 : 1) * 0.08, 1.8, side * 0.07], [(end ? 1 : -1) * 0.7, 0.8, side * 0.3], [(end ? 1 : -1) * 1.5, -0.1, side * 0.55]], 0.03, 0.03, 4, 4), ROPE)
        shapes.add(new CylinderGeometry(0.05, 0.03, 0.4, 5), WOOD, { at: [(end ? 1 : -1) * 1.5, 0.05, side * 0.55], turn: [0, 0, (end ? 1 : -1) * 0.4] })
      })
      solids.push({ x, z, radius: 0.16 })
    }
  }
}
