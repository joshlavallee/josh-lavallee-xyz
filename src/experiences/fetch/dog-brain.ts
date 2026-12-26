import { clamp, damp, wrapAngle } from '../../core/math'

/** Pure decision and movement rules for the dog. No rendering, so they can be tested directly. */
export type DogMood = 'waiting' | 'chasing' | 'returning' | 'exploring'
export type ToyState = 'held' | 'loose' | 'carried'
export interface Point { x: number; z: number }
export interface Obstacle extends Point { radius: number }

export interface DogBody extends Point {
  heading: number
  speed: number
  /** Height above the ground while leaping. */
  lift: number
  liftSpeed: number
}

export interface DogSenses {
  toyState: ToyState
  toy: Point & { height: number; velocityX: number; velocityZ: number; velocityY: number }
  home: Point
  whistle: Point | null
  /** Direct control from the keyboard, or null. */
  steer: Point | null
}

export interface DogDecision {
  mood: DogMood
  goal: Point | null
  topSpeed: number
  shouldPickUp: boolean
  shouldDrop: boolean
  shouldLeap: boolean
}

const RUN_SPEED = 8.5
const TROT_SPEED = 5.2
const distanceBetween = (first: Point, second: Point) => Math.hypot(first.x - second.x, first.z - second.z)

export function decide(dog: DogBody, senses: DogSenses): DogDecision {
  const { toy, toyState, home, whistle, steer } = senses
  const toyDistance = distanceBetween(dog, toy)
  const reachable = toyState === 'loose' && toyDistance < 0.95 && Math.abs(toy.height - dog.lift) < 0.75
  const decision: DogDecision = { mood: 'waiting', goal: null, topSpeed: TROT_SPEED, shouldPickUp: reachable, shouldDrop: false, shouldLeap: false }

  if (toyState === 'carried' && distanceBetween(dog, home) < 0.7) decision.shouldDrop = true
  if (steer) {
    return { ...decision, mood: 'exploring', goal: { x: dog.x + steer.x * 4, z: dog.z + steer.z * 4 }, topSpeed: RUN_SPEED * 0.85 }
  }
  if (toyState === 'loose') {
    // Run to where the toy will be, not where it is.
    const lead = clamp(toyDistance / RUN_SPEED, 0, 0.9)
    const isAirborne = toy.height > 0.8
    const isCatchable = isAirborne && toy.height < 2.6 && toy.velocityY < 1 && toyDistance < 2.1
    return {
      ...decision, mood: 'chasing', topSpeed: RUN_SPEED,
      goal: { x: toy.x + toy.velocityX * lead, z: toy.z + toy.velocityZ * lead },
      shouldLeap: isCatchable && dog.lift === 0,
    }
  }
  if (toyState === 'carried') return { ...decision, mood: 'returning', goal: home, topSpeed: TROT_SPEED + 0.8 }
  if (whistle && distanceBetween(dog, whistle) > 0.6) return { ...decision, mood: 'exploring', goal: whistle }
  if (!whistle && distanceBetween(dog, home) > 0.5) return { ...decision, goal: home }
  return decision
}

/** Bends a direction of travel past anything in the way. */
export function steerAround(from: Point, towards: Point, distance: number, obstacles: readonly Obstacle[]): Point {
  let { x: towardsX, z: towardsZ } = towards
  for (const obstacle of obstacles) {
    const offsetX = obstacle.x - from.x
    const offsetZ = obstacle.z - from.z
    const ahead = offsetX * towardsX + offsetZ * towardsZ
    if (ahead < 0 || ahead > Math.min(4, distance)) continue
    const side = offsetX * -towardsZ + offsetZ * towardsX
    const clearance = obstacle.radius + 0.55
    if (Math.abs(side) >= clearance) continue
    const push = (1 - Math.abs(side) / clearance) * (1 - ahead / 5) * 1.6 * (side >= 0 ? -1 : 1)
    const sideX = -towardsZ * push
    const sideZ = towardsX * push
    towardsX += sideX
    towardsZ += sideZ
  }
  return { x: towardsX, z: towardsZ }
}

/** Moves the dog with limited acceleration and turning, steering around obstacles. */
export function move(dog: DogBody, decision: DogDecision, obstacles: readonly Obstacle[], restHeading: number, delta: number) {
  let desiredSpeed = 0
  let desiredHeading = restHeading
  if (decision.goal) {
    let towardsX = decision.goal.x - dog.x
    let towardsZ = decision.goal.z - dog.z
    const distance = Math.hypot(towardsX, towardsZ)
    if (distance > 0.05) {
      towardsX /= distance
      towardsZ /= distance
      const around = steerAround(dog, { x: towardsX, z: towardsZ }, distance, obstacles)
      towardsX = around.x
      towardsZ = around.z
      desiredHeading = Math.atan2(towardsX, towardsZ)
      // Brake for the goal unless chasing, where overshooting looks right.
      const braking = decision.mood === 'chasing' ? 12 : 3.2
      desiredSpeed = Math.min(decision.topSpeed, distance * braking + 0.4)
    }
  }

  const turn = wrapAngle(desiredHeading - dog.heading)
  const turnRate = dog.speed > 0.5 ? 7.5 : 5
  dog.heading = wrapAngle(dog.heading + clamp(turn * 9, -turnRate, turnRate) * delta)
  // Slow down for sharp corners.
  const cornering = clamp(1 - (Math.abs(turn) - 0.6) / 2, 0.15, 1)
  dog.speed = damp(dog.speed, desiredSpeed * cornering, desiredSpeed > dog.speed ? 3.4 : 6, delta)
  dog.x += Math.sin(dog.heading) * dog.speed * delta
  dog.z += Math.cos(dog.heading) * dog.speed * delta

  for (const obstacle of obstacles) {
    const offsetX = dog.x - obstacle.x
    const offsetZ = dog.z - obstacle.z
    const distance = Math.hypot(offsetX, offsetZ)
    const minimum = obstacle.radius + 0.3
    if (distance >= minimum || distance === 0) continue
    dog.x = obstacle.x + (offsetX / distance) * minimum
    dog.z = obstacle.z + (offsetZ / distance) * minimum
  }

  if (decision.shouldLeap) dog.liftSpeed = 5
  if (dog.lift > 0 || dog.liftSpeed > 0) {
    dog.liftSpeed -= 13 * delta
    dog.lift = Math.max(0, dog.lift + dog.liftSpeed * delta)
    if (dog.lift === 0) dog.liftSpeed = 0
  }
}
