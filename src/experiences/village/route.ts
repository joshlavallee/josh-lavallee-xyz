import type { Point } from '../fetch/dog-brain'
import { bridgeAt, EDGE } from './layout'
import { isTooSteep, type Solid } from './walker'

const CELL = 1
const SIDE = Math.ceil((EDGE * 2) / CELL) + 1
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

/** Finds the way round banks, houses and water for anyone who taps a place out of a straight line's reach. */
export class RouteFinder {
  /** Height underfoot in each cell, or NaN where nobody can stand. */
  private readonly heights = new Float32Array(SIDE * SIDE)
  /** How far along a bridge each cell is, or -1 for solid ground. */
  private readonly decks = new Float32Array(SIDE * SIDE).fill(-1)

  constructor(private readonly landAt: (x: number, z: number) => number, solids: readonly Solid[]) {
    for (let cell = 0; cell < this.heights.length; cell++) {
      const { x, z } = this.placeOf(cell)
      const deck = bridgeAt(x, z)
      if (deck) this.decks[cell] = deck.along
      this.heights[cell] = Math.hypot(x, z) > EDGE - 0.5 ? NaN : (deck?.height ?? landAt(x, z))
    }
    for (const solid of solids) {
      if (solid.top !== undefined) continue
      const reach = solid.radius + 0.4
      for (let x = Math.ceil(solid.x - reach); x <= solid.x + reach; x++) for (let z = Math.ceil(solid.z - reach); z <= solid.z + reach; z++) {
        const cell = this.cellOf(x, z)
        if (cell >= 0 && Math.hypot(x - solid.x, z - solid.z) < reach) this.heights[cell] = NaN
      }
    }
  }

  private placeOf(cell: number): Point { return { x: (cell % SIDE) * CELL - EDGE, z: Math.floor(cell / SIDE) * CELL - EDGE } }
  private cellOf(x: number, z: number) {
    const column = Math.round((x + EDGE) / CELL)
    const row = Math.round((z + EDGE) / CELL)
    return column < 0 || row < 0 || column >= SIDE || row >= SIDE ? -1 : row * SIDE + column
  }

  /** Whether someone can walk straight from one place to another nearby. */
  private canStep(from: number, to: number) {
    const start = this.heights[from]
    const end = this.heights[to]
    if (Number.isNaN(start) || Number.isNaN(end)) return false
    const first = this.placeOf(from)
    const last = this.placeOf(to)
    // On and off a bridge only by its ends.
    const along = Math.max(this.decks[from], this.decks[to])
    if (along >= 0) {
      if (this.decks[from] >= 0 && this.decks[to] >= 0) return true
      return (along < 0.12 || along > 0.88) && Math.abs(end - start) < 0.6
    }
    const length = Math.hypot(last.x - first.x, last.z - first.z)
    const pieces = 4
    let height = start
    for (let piece = 1; piece <= pieces; piece++) {
      const next = this.landAt(first.x + ((last.x - first.x) * piece) / pieces, first.z + ((last.z - first.z) * piece) / pieces)
      if (isTooSteep(height, next, (length / pieces) * 0.96)) return false
      height = next
    }
    return true
  }

  private nearestOpen(place: Point) {
    let best = -1
    let closest = 3
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
      const cell = this.cellOf(place.x + x, place.z + z)
      if (cell < 0 || Number.isNaN(this.heights[cell])) continue
      const spot = this.placeOf(cell)
      const gap = Math.hypot(spot.x - place.x, spot.z - place.z) + Math.abs(this.heights[cell] - (bridgeAt(place.x, place.z)?.height ?? this.landAt(place.x, place.z)))
      if (gap < closest) { closest = gap; best = cell }
    }
    return best
  }

  /** Places to pass through in order, ending at the goal, or null when there is no way. */
  find(from: Point, to: Point): Point[] | null {
    const start = this.nearestOpen(from)
    const goal = this.nearestOpen(to)
    if (start < 0 || goal < 0) return null
    const cameFrom = this.spread(start, goal)
    if (cameFrom[goal] < 0 && goal !== start) return null
    const cells: number[] = []
    for (let cell = goal; cell !== start; cell = cameFrom[cell]) cells.push(cell)
    return [...cells.reverse().map((cell) => this.placeOf(cell)).filter((_, index) => index % 2 === 1 && index < cells.length - 1), { x: to.x, z: to.z }]
  }

  /** Every place that can be walked to from here. */
  reachable(from: Point) {
    const cameFrom = this.spread(this.nearestOpen(from), -1)
    return [...cameFrom.keys()].filter((cell) => cameFrom[cell] >= 0).map((cell) => this.placeOf(cell))
  }

  /** Those of the given places from which there is no way back. */
  cannotReach(home: Point, places: readonly Point[]) {
    const returns = this.spread(this.nearestOpen(home), -1, true)
    return places.filter((place) => returns[this.cellOf(place.x, place.z)] < 0)
  }

  /** Spreads outwards by distance walked, shortest first, noting the way back from each cell. */
  private spread(start: number, goal: number, isBackwards = false) {
    const cameFrom = new Int32Array(SIDE * SIDE).fill(-1)
    const costs = new Float32Array(SIDE * SIDE).fill(Infinity)
    const buckets: number[][] = [[start]] // cells grouped by whole half metres walked
    costs[start] = 0
    cameFrom[start] = start
    for (let bucket = 0; bucket < buckets.length; bucket++) {
      for (const cell of buckets[bucket] ?? []) {
        if (cell === goal) return cameFrom
        if (Math.floor(costs[cell] * 2) < bucket) continue
        const column = cell % SIDE
        for (const [alongX, alongZ] of NEIGHBOURS) {
          const next = cell + alongX + alongZ * SIDE
          if (column + alongX < 0 || column + alongX >= SIDE || next < 0 || next >= costs.length) continue
          const cost = costs[cell] + Math.hypot(alongX, alongZ)
          if (cost >= costs[next] || !(isBackwards ? this.canStep(next, cell) : this.canStep(cell, next))) continue
          costs[next] = cost
          cameFrom[next] = cell
          ;(buckets[Math.floor(cost * 2)] ??= []).push(next)
        }
      }
    }
    return cameFrom
  }
}
