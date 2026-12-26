import { clamp } from '../../core/math'
import { decide, move, type DogBody, type Obstacle, type Point, type ToyState } from '../fetch/dog-brain'

const GRAVITY = 14
export const BALL_RADIUS = 0.075

export interface Ball { x: number; y: number; z: number; velocityX: number; velocityY: number; velocityZ: number; state: ToyState; looseTime: number }
export const createBall = (): Ball => ({ x: 0, y: 0, z: 0, velocityX: 0, velocityY: 0, velocityZ: 0, state: 'held', looseTime: 0 })

/** Flight, bounce and roll for a thrown ball. */
export function rollBall(ball: Ball, floorAt: (x: number, z: number) => number, obstacles: readonly Obstacle[], delta: number) {
  if (ball.state !== 'loose') return
  ball.looseTime += delta
  ball.velocityY -= GRAVITY * delta
  ball.x += ball.velocityX * delta
  ball.y += ball.velocityY * delta
  ball.z += ball.velocityZ * delta
  const floor = floorAt(ball.x, ball.z) + BALL_RADIUS
  if (ball.y < floor) {
    ball.y = floor
    ball.velocityY = Math.abs(ball.velocityY) > 0.9 ? Math.abs(ball.velocityY) * 0.52 : 0
    const slopeX = floorAt(ball.x + 0.3, ball.z) - floorAt(ball.x - 0.3, ball.z)
    const slopeZ = floorAt(ball.x, ball.z + 0.3) - floorAt(ball.x, ball.z - 0.3)
    const drag = Math.exp(-1.5 * delta)
    ball.velocityX = (ball.velocityX - slopeX * GRAVITY * delta) * drag
    ball.velocityZ = (ball.velocityZ - slopeZ * GRAVITY * delta) * drag
  }
  for (const obstacle of obstacles) {
    const offsetX = ball.x - obstacle.x
    const offsetZ = ball.z - obstacle.z
    const distance = Math.hypot(offsetX, offsetZ)
    const minimum = obstacle.radius + BALL_RADIUS
    if (distance >= minimum || distance === 0) continue
    const normalX = offsetX / distance
    const normalZ = offsetZ / distance
    ball.x = obstacle.x + normalX * minimum
    ball.z = obstacle.z + normalZ * minimum
    const into = ball.velocityX * normalX + ball.velocityZ * normalZ
    if (into < 0) {
      ball.velocityX -= normalX * into * 1.5
      ball.velocityZ -= normalZ * into * 1.5
    }
  }
}

export interface Leader extends Point { heading: number; speed: number; /** Somewhere narrow, such as a bridge: follow in single file. */ isOnBridge?: boolean }
export type CompanionEvent = 'picked-up' | 'returned' | null

/** Winnie: stays close, chases the ball, brings it back, and catches up if left behind. */
export class Companion {
  readonly body: DogBody
  stillFor = 0
  private zoomies = 0

  constructor(start: Point) { this.body = { ...start, heading: Math.PI, speed: 0, lift: 0, liftSpeed: 0 } }

  startZoomies(seconds: number) { this.zoomies = seconds }
  get isZooming() { return this.zoomies > 0 }
  warp(place: Point) { Object.assign(this.body, { x: place.x, z: place.z, speed: 0, lift: 0, liftSpeed: 0 }) }

  update(leader: Leader, ball: Ball, ballHeight: number, obstacles: readonly Obstacle[], delta: number): CompanionEvent {
    const { body } = this
    this.zoomies = Math.max(0, this.zoomies - delta)
    // Walk at the left heel, slightly behind.
    const side = leader.heading + (leader.isOnBridge ? Math.PI : Math.PI / 2 + 0.55)
    const heel = { x: leader.x + Math.sin(side) * 1.15, z: leader.z + Math.cos(side) * 1.15 }
    if (this.isZooming) {
      const angle = this.zoomies * 2.3
      heel.x = leader.x + Math.cos(angle) * 4.2
      heel.z = leader.z + Math.sin(angle) * 4.2
    }
    const home = ball.state === 'carried' ? { x: leader.x + Math.sin(leader.heading) * 0.9, z: leader.z + Math.cos(leader.heading) * 0.9 } : heel
    const decision = decide(body, {
      toyState: ball.state, home, whistle: null, steer: null,
      toy: { x: ball.x, z: ball.z, height: ballHeight, velocityX: ball.velocityX, velocityY: ball.velocityY, velocityZ: ball.velocityZ },
    })
    const gap = Math.hypot(leader.x - body.x, leader.z - body.z)
    // Come to heel, then stay put until left behind, even if the leader turns on the spot.
    const isAtHeel = Math.hypot(heel.x - body.x, heel.z - body.z) < 0.55
    if (decision.mood === 'waiting' && !this.isZooming && leader.speed < 0.3 && gap < 2.1 && (isAtHeel || this.stillFor > 0.3)) decision.goal = null
    if (decision.mood !== 'chasing') decision.topSpeed = this.isZooming ? 9 : clamp(leader.speed * 1.05 + gap * 0.9, 2.2, 9)
    move(body, decision, obstacles, Math.atan2(leader.x - body.x, leader.z - body.z), delta)
    this.stillFor = body.speed < 0.25 ? this.stillFor + delta : 0

    if (decision.shouldPickUp && ball.looseTime > 0.45) {
      ball.state = 'carried'
      return 'picked-up'
    }
    if (ball.state === 'carried' && (decision.shouldDrop || gap < 1.3)) {
      ball.state = 'held'
      return 'returned'
    }
    return null
  }
}
