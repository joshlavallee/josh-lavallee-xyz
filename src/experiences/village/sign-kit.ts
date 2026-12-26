import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, Euler, ExtrudeGeometry, Matrix4, Quaternion, Shape, ShapeUtils, SRGBColorSpace, Vector2, Vector3 } from 'three'
import { createRandom } from '../../core/math'
import { GRAIN } from './paint'
import type { ShapeBuilder } from './shapes'

/** A corner of a board's outline, in metres: x to the reader's right, y up. */
export type Point = readonly [number, number]
export type Triple = readonly [number, number, number]

/** The part of the sheet a face is painted on, in centimetres from the outline's own origin, y down. */
export interface Area { left: number; top: number; right: number; bottom: number; width: number; height: number }
export type Painter = (context: CanvasRenderingContext2D, area: Area) => void

export const WOOD = '#6b4423'
export const IRON = '#2e2a28'
export const STONE = '#9a968a'
/** How far posts and plinths reach below the ground, so a slope never leaves them hanging. */
export const SINK = 0.75

// --- Outlines ---------------------------------------------------------------

/** Points along part of a circle, both ends included. Angles in radians, anticlockwise from +x. */
export function arc(centerX: number, centerY: number, radius: number, from: number, to: number, steps = 8, radiusY = radius): Point[] {
  return Array.from({ length: steps + 1 }, (_, step) => {
    const angle = from + ((to - from) * step) / steps
    return [centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radiusY] as const
  })
}

export const rectangle = (width: number, height: number): Point[] => [[-width / 2, -height / 2], [width / 2, -height / 2], [width / 2, height / 2], [-width / 2, height / 2]]
export const circle = (radius: number, steps = 40): Point[] => arc(0, 0, radius, 0, Math.PI * 2 * (1 - 1 / steps), steps - 1)

export function rounded(width: number, height: number, radius: number, steps = 4): Point[] {
  const x = width / 2 - radius
  const y = height / 2 - radius
  return [...arc(x, -y, radius, -Math.PI / 2, 0, steps), ...arc(x, y, radius, 0, Math.PI / 2, steps), ...arc(-x, y, radius, Math.PI / 2, Math.PI, steps), ...arc(-x, -y, radius, Math.PI, Math.PI * 1.5, steps)]
}

/** Square corners below and a shallow bow across the top. `height` includes the `rise` of the bow. */
export function arched(width: number, height: number, rise: number, steps = 18): Point[] {
  const half = width / 2
  const radius = (half * half + rise * rise) / (2 * rise)
  const sweep = Math.asin(half / radius)
  return [[-half, -height / 2], [half, -height / 2], ...arc(0, height / 2 - radius, radius, Math.PI / 2 - sweep, Math.PI / 2 + sweep, steps)]
}

/** A board with a peak, like the end of a house. */
export const gabled = (width: number, height: number, rise: number): Point[] => [[-width / 2, -height / 2], [width / 2, -height / 2], [width / 2, height / 2 - rise], [0, height / 2], [-width / 2, height / 2 - rise]]

/** A rectangle whose corners are scooped out, the way shop signs are cut. */
export function scooped(width: number, height: number, radius: number, steps = 5): Point[] {
  const x = width / 2
  const y = height / 2
  return [...arc(x, -y, radius, Math.PI, Math.PI / 2, steps), ...arc(x, y, radius, -Math.PI / 2, -Math.PI, steps), ...arc(-x, y, radius, 0, -Math.PI / 2, steps), ...arc(-x, -y, radius, Math.PI / 2, 0, steps)]
}

/** A rectangle with extra points worked into its top and bottom edges: `top` runs right to left, `bottom` left to right. */
export const edged = (width: number, height: number, top: readonly Point[] = [], bottom: readonly Point[] = []): Point[] => [[-width / 2, -height / 2], ...bottom, [width / 2, -height / 2], [width / 2, height / 2], ...top, [-width / 2, height / 2]]

/** Evenly spaced points around an outline, for studs, bulbs and pegs. */
export function around(outline: readonly Point[], count: number): Point[] {
  const lengths = outline.map(([x, y], index) => Math.hypot(outline[(index + 1) % outline.length][0] - x, outline[(index + 1) % outline.length][1] - y))
  const stride = lengths.reduce((total, length) => total + length, 0) / count
  const spots: Point[] = []
  let travelled = 0
  outline.forEach(([x, y], index) => {
    const [nextX, nextY] = outline[(index + 1) % outline.length]
    for (let reach = spots.length * stride - travelled; reach < lengths[index] && spots.length < count; reach += stride) spots.push([x + ((nextX - x) * reach) / lengths[index], y + ((nextY - y) * reach) / lengths[index]])
    travelled += lengths[index]
  })
  return spots
}

export function bounds(outline: readonly Point[]) {
  let left = Infinity
  let right = -Infinity
  let low = Infinity
  let high = -Infinity
  for (const [x, y] of outline) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    low = Math.min(low, y)
    high = Math.max(high, y)
  }
  return { left, right, low, high }
}

// --- Painting ---------------------------------------------------------------

export const FONT = {
  plain: "'Geist Variable', system-ui, sans-serif",
  book: "Georgia, 'Times New Roman', serif",
  fine: "Didot, 'Bodoni MT', 'Palatino Linotype', Georgia, serif",
  roman: "Optima, Candara, 'Palatino Linotype', Georgia, serif",
  engraved: "Copperplate, 'Copperplate Gothic Bold', Georgia, serif",
  slab: "Rockwell, 'American Typewriter', 'Roboto Slab', Georgia, serif",
  type: "'American Typewriter', 'Courier New', Courier, monospace",
  code: "Menlo, Consolas, 'DejaVu Sans Mono', 'Courier New', monospace",
  chalk: "'Chalkboard SE', 'Comic Sans MS', 'Segoe Print', cursive",
  marker: "'Marker Felt', 'Bradley Hand', 'Comic Sans MS', 'Segoe Print', cursive",
  hand: "'Bradley Hand', 'Segoe Print', 'Comic Sans MS', cursive",
  poster: "Impact, Haettenschweiler, 'Arial Narrow', 'Geist Variable', sans-serif",
  round: "'Arial Rounded MT Bold', 'Trebuchet MS', 'Geist Variable', system-ui, sans-serif",
  stencil: "'Stencil', 'Arial Black', Impact, 'Geist Variable', sans-serif",
} as const

export interface Letters {
  /** Height of the type in centimetres. It shrinks to fit `width` when the words run long. */
  size: number
  width?: number
  family: string
  weight?: number
  italic?: boolean
  /** Extra room between letters, as a share of the size. */
  spacing?: number
  caps?: boolean
  /** One colour, or several to run from the top of the letters to the bottom. */
  fill: string | readonly string[]
  /** A second copy underneath: colour, then how far right and down as a share of the size. */
  shadow?: readonly [string, number, number]
  /** An outline: colour and thickness as a share of the size. */
  edge?: readonly [string, number]
  /** Leave the letters hollow, for pencil sketches. */
  hollow?: boolean
  turn?: number
  align?: CanvasTextAlign
}

/** Every font is set at this size and scaled to fit: a browser prepares each new size of a font afresh, which is slow. */
const EM = 48

/** Paints a line of lettering centred on a point. */
export function write(context: CanvasRenderingContext2D, text: string, x: number, y: number, letters: Letters) {
  const { family, weight = 700, italic = false, spacing = 0, caps = false, fill, shadow, edge, hollow = false, turn = 0, align = 'center' } = letters
  const shown = caps ? text.toUpperCase() : text
  context.save()
  context.font = `${italic ? 'italic ' : ''}${weight} ${EM}px ${family}`
  context.letterSpacing = `${spacing * EM}px`
  const natural = (context.measureText(shown).width * letters.size) / EM
  const size = letters.width && natural > letters.width ? (letters.size * letters.width) / natural : letters.size
  context.translate(x + (align === 'center' ? spacing * size * 0.5 : 0), y)
  context.rotate(turn)
  context.scale(size / EM, size / EM)
  context.textAlign = align
  context.textBaseline = 'middle'
  context.lineJoin = 'round'
  if (shadow) {
    context.fillStyle = shadow[0]
    context.fillText(shown, shadow[1] * EM, shadow[2] * EM)
  }
  if (edge) {
    context.strokeStyle = edge[0]
    context.lineWidth = edge[1] * EM
    context.strokeText(shown, 0, 0)
  }
  if (!hollow) {
    context.fillStyle = typeof fill === 'string' ? fill : fade(context, -EM * 0.42, EM * 0.42, fill)
    context.fillText(shown, 0, 0)
  }
  context.restore()
}

/** Starts a path around an outline. `inset` pulls it in from the edge by that many centimetres. */
export function trace(context: CanvasRenderingContext2D, outline: readonly Point[], inset = 0) {
  const { left, right, low, high } = bounds(outline)
  const middleX = (left + right) * 50
  const middleY = -(low + high) * 50
  const scaleX = 1 - (inset * 2) / ((right - left) * 100)
  const scaleY = 1 - (inset * 2) / ((high - low) * 100)
  context.beginPath()
  outline.forEach(([x, y], index) => {
    const pointX = middleX + (x * 100 - middleX) * scaleX
    const pointY = middleY + (-y * 100 - middleY) * scaleY
    if (index === 0) context.moveTo(pointX, pointY)
    else context.lineTo(pointX, pointY)
  })
  context.closePath()
}

/** Fills the whole face and a little beyond, so its edges never show the neighbouring paint. */
export function flood(context: CanvasRenderingContext2D, area: Area, fill: string | CanvasGradient) {
  context.fillStyle = fill
  context.fillRect(area.left - 4, area.top - 4, area.width + 8, area.height + 8)
}

let speckleTile: HTMLCanvasElement | undefined

/** Fine random flecks over the face: the tooth of stone, paper, felt or chalk dust. */
export function speckle(context: CanvasRenderingContext2D, area: Area, strength: number, coarseness = 0.5) {
  if (!speckleTile) {
    speckleTile = document.createElement('canvas')
    speckleTile.width = speckleTile.height = 128
    const tile = speckleTile.getContext('2d')!
    const flecks = tile.createImageData(128, 128)
    const random = createRandom(8)
    for (let texel = 0; texel < flecks.data.length; texel += 4) {
      const tone = random() < 0.5 ? 0 : 255
      flecks.data.set([tone, tone, tone, random() * random() * 255], texel)
    }
    tile.putImageData(flecks, 0, 0)
  }
  const pattern = context.createPattern(speckleTile, 'repeat')!
  pattern.setTransform(new DOMMatrix().scale(coarseness))
  context.save()
  context.globalAlpha = strength
  flood(context, area, pattern as unknown as string)
  context.restore()
}

/** Boards side by side with streaks of grain. `tone` is hue, saturation and lightness. */
export function planks(context: CanvasRenderingContext2D, area: Area, [hue, saturation, lightness]: Triple, count: number, random: () => number, upright = false) {
  const length = (upright ? area.height : area.width) + 8
  const across = (upright ? area.width : area.height) / count
  context.save()
  if (upright) context.transform(0, 1, 1, 0, 0, 0) // swap the axes, so the same strokes run up and down
  const startAlong = (upright ? area.top : area.left) - 4
  const startAcross = upright ? area.left : area.top
  for (let plank = 0; plank < count; plank++) {
    const edge = startAcross + plank * across
    context.fillStyle = `hsl(${hue + (random() - 0.5) * 6} ${saturation + (random() - 0.5) * 8}% ${lightness + (random() - 0.5) * 7}%)`
    context.fillRect(startAlong, edge - (plank === 0 ? 4 : 0), length, across + (plank === 0 || plank === count - 1 ? 4 : 0))
    for (let streak = 0; streak < 16; streak++) {
      context.fillStyle = random() < 0.75 ? `hsla(${hue - 6} ${saturation}% ${lightness * 0.45}% / ${0.06 + random() * 0.14})` : `hsla(${hue + 6} ${saturation}% ${Math.min(96, lightness * 1.35)}% / ${0.1 + random() * 0.12})`
      context.fillRect(startAlong + random() * length - 20, edge + random() * across, 20 + random() * length * 0.5, 0.25 + random() * 0.5)
    }
    if (plank > 0) {
      context.fillStyle = `hsla(${hue - 8} ${saturation}% ${lightness * 0.28}% / 0.7)`
      context.fillRect(startAlong, edge - 0.3, length, 0.6)
      context.fillStyle = `hsla(${hue} ${saturation}% ${Math.min(96, lightness * 1.3)}% / 0.35)`
      context.fillRect(startAlong, edge + 0.3, length, 0.35)
    }
  }
  context.restore()
}

/** A round dab of paint. */
export function dot(context: CanvasRenderingContext2D, x: number, y: number, radius: number, fill: string | CanvasGradient, radiusY = radius, turn = 0) {
  context.beginPath()
  context.ellipse(x, y, radius, radiusY, turn, 0, Math.PI * 2)
  context.fillStyle = fill
  context.fill()
}

export function line(context: CanvasRenderingContext2D, points: readonly Point[], colour: string, width: number) {
  context.beginPath()
  points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)))
  context.strokeStyle = colour
  context.lineWidth = width
  context.lineCap = context.lineJoin = 'round'
  context.stroke()
}

export function fade(context: CanvasRenderingContext2D, fromY: number, toY: number, stops: readonly string[]) {
  const gradient = context.createLinearGradient(0, fromY, 0, toY)
  stops.forEach((stop, index) => gradient.addColorStop(index / (stops.length - 1), stop))
  return gradient
}

// --- Building ---------------------------------------------------------------

interface Face { outline: readonly Point[]; matrix: Matrix4; paint: Painter; detail: number }
export interface PanelPlace { at: Triple; turn?: Triple; grain?: number; bevel?: number; mottle?: number; /** Sharpness of the paint next to other faces: plaques high on a wall need less. */ detail?: number }

const PADDING = 6
const UP = new Vector3(0, 1, 0)

/** What a sign is made with: solid parts go into the village mesh, painted faces onto one shared sheet. */
export class SignKit {
  readonly random = createRandom(14)
  private readonly faces: Face[] = []
  private frame = new Matrix4()

  constructor(readonly shapes: ShapeBuilder) {}

  /** Everything drawn inside stands at this spot, facing `heading`. */
  place(x: number, y: number, z: number, heading: number, draw: () => void) {
    this.frame = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, heading, 0)), new Vector3(1, 1, 1))
    this.shapes.within(x, y, z, heading, draw)
  }

  /** A flat painted surface cut to `outline`, facing +z before it is turned. */
  face(outline: readonly Point[], at: Triple, turn: Triple, paint: Painter, detail = 1) {
    const matrix = this.frame.clone().multiply(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1)))
    this.faces.push({ outline, matrix, paint, detail })
  }

  /** A board cut to `outline`. With `paint` its front is lettered. */
  panel(outline: readonly Point[], depth: number, colour: string, { at, turn = [0, 0, 0], grain = GRAIN.wood, bevel = 0, mottle = 0.05, detail = 1 }: PanelPlace, paint?: Painter) {
    const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)))
    const solid = new ExtrudeGeometry(shape, { depth, steps: 1, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }).translate(0, 0, -depth / 2)
    this.shapes.add(solid, colour, { at, turn, grain, mottle })
    if (!paint) return
    const lift = new Vector3(0, 0, depth / 2 + bevel + 0.005).applyEuler(new Euler(...turn))
    this.face(outline, [at[0] + lift.x, at[1] + lift.y, at[2] + lift.z], turn, paint, detail)
  }

  box(size: Triple, colour: string, at: Triple, turn: Triple = [0, 0, 0], grain: number = GRAIN.wood, mottle = 0.06) {
    this.shapes.add(new BoxGeometry(...size), colour, { at, turn, grain, mottle })
  }

  /** A straight bar between two points. */
  rod(from: Triple, to: Triple, radius: number, colour: string, grain: number = GRAIN.plain, endRadius = radius, sides = 6) {
    const along = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2])
    const turn = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(UP, along.clone().normalize()))
    this.shapes.add(new CylinderGeometry(endRadius, radius, along.length(), sides), colour, { at: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], turn: [turn.x, turn.y, turn.z], grain })
  }

  /** An upright post standing `height` above the ground and sunk well into it. */
  post(x: number, z: number, height: number, radius: number, colour = WOOD, lean = 0, grain: number = GRAIN.wood) {
    this.rod([x + Math.sin(lean) * SINK, -SINK, z], [x - Math.sin(lean) * height, height, z], radius, colour, grain, radius * 0.82, 7)
  }

  /** A squared timber post. */
  beam(x: number, z: number, height: number, side: number, colour = WOOD, grain: number = GRAIN.wood) {
    this.box([side, height + SINK, side], colour, [x, (height - SINK) / 2, z], [0, 0, 0], grain)
  }

  /** Paints every face onto one sheet and returns it with the mesh that shows it. */
  finish(isHigh: boolean) {
    const side = isHigh ? 4096 : 2048
    const sized = this.faces.map((face) => ({ face, ...bounds(face.outline) })).sort((first, second) => (second.high - second.low) * second.face.detail - (first.high - first.low) * first.face.detail)
    let density = isHigh ? 400 : 200 // texels to the metre
    let cells: { x: number; y: number; scale: number }[] = []
    let used = 0
    for (;;) {
      cells = []
      let x = 0
      let y = 0
      let shelf = 0
      for (const { face, left, right, low, high } of sized) {
        const scale = density * face.detail
        const width = Math.ceil((right - left) * scale) + PADDING * 2
        const height = Math.ceil((high - low) * scale) + PADDING * 2
        if (x + width > side) {
          x = 0
          y += shelf
          shelf = 0
        }
        cells.push({ x, y, scale })
        x += width
        shelf = Math.max(shelf, height)
      }
      used = y + shelf
      if (used <= side) break
      density *= 0.94
    }

    const canvas = document.createElement('canvas')
    canvas.width = side
    canvas.height = used
    const context = canvas.getContext('2d')!
    const positions: number[] = []
    const normals: number[] = []
    const coordinates: number[] = []
    const corner = new Vector3()
    const normal = new Vector3()
    sized.forEach(({ face, left, right, low, high }, index) => {
      const cell = cells[index]
      const area: Area = { left: left * 100, right: right * 100, top: -high * 100, bottom: -low * 100, width: (right - left) * 100, height: (high - low) * 100 }
      const width = (right - left) * cell.scale
      const height = (high - low) * cell.scale
      context.save()
      context.beginPath()
      context.rect(cell.x, cell.y, width + PADDING * 2, height + PADDING * 2)
      context.clip()
      context.translate(cell.x + PADDING, cell.y + PADDING)
      context.scale(cell.scale / 100, cell.scale / 100)
      context.translate(-area.left, -area.top)
      face.paint(context, area)
      context.restore()

      const contour = face.outline.map(([x, y]) => new Vector2(x, y))
      if (ShapeUtils.isClockWise(contour)) contour.reverse()
      normal.set(0, 0, 1).transformDirection(face.matrix)
      for (const triangle of ShapeUtils.triangulateShape(contour, [])) {
        for (const pointIndex of triangle) {
          const point = contour[pointIndex]
          corner.set(point.x, point.y, 0).applyMatrix4(face.matrix)
          positions.push(corner.x, corner.y, corner.z)
          normals.push(normal.x, normal.y, normal.z)
          coordinates.push((cell.x + PADDING + (point.x - left) * cell.scale) / side, 1 - (cell.y + PADDING + (high - point.y) * cell.scale) / used)
        }
      }
    })
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(coordinates), 2))
    this.faces.length = 0
    return { texture, geometry }
  }
}
