import { ConeGeometry, CylinderGeometry, TorusGeometry } from 'three'
import type { House, Place, PlaceId } from './layout'
import { GRAIN } from './paint'
import { ball, CREAM, GOLD, paw, sprig } from './sign-designs'
import { arc, dot, edged, fade, flood, FONT, IRON, line, planks, speckle, trace, write, type Painter, type Point, type SignKit } from './sign-kit'

/** The name boards over the doors. Each is cut and painted for the trade inside. */
const WIDTH = 2.1
const HEIGHT = 1.1
const TOP = HEIGHT / 2
type Plaque = (hang: (outline: readonly Point[], colour: string, paint: Painter) => void, place: Place, house: House, random: () => number) => void

const border = (context: CanvasRenderingContext2D, outline: readonly Point[], colour: string, width: number, inset: number) => {
  context.strokeStyle = colour
  context.lineWidth = width
  trace(context, outline, inset)
  context.stroke()
}

const studio: Plaque = (hang, place, house) => {
  const outline = edged(WIDTH, HEIGHT, arc(0, TOP - 0.06, 0.4, 0.15, Math.PI - 0.15, 12))
  hang(outline, '#1c1a19', (context, area) => {
    flood(context, area, '#211e1c')
    speckle(context, area, 0.08)
    // Sprocket holes, as on a strip of film.
    context.beginPath()
    for (let hole = -11; hole <= 11; hole++) for (const edge of [-47, 47]) if (edge > 0 || Math.abs(hole) > 4) context.roundRect(hole * 8.6 - 2.4, edge - 2.6, 4.8, 5.2, 1)
    context.fillStyle = CREAM
    context.fill()
    context.beginPath()
    for (const [ring, colour] of [[26, '#c9a24a'], [22, '#151312'], [15, house.accent], [11, '#20364f']] as const) dot(context, 0, -66, ring, colour)
    dot(context, -4, -70, 3, 'rgba(255,255,255,0.7)')
    write(context, place.name, 0, -8, { size: 27, width: 176, family: FONT.fine, italic: true, fill: '#fffaf0' })
    line(context, [[-40, 12], [40, 12]], house.accent, 0.8)
    write(context, place.caption, 0, 26, { size: 12, width: 170, family: FONT.plain, weight: 600, caps: true, spacing: 0.14, fill: '#f0a8c8' })
  })
}

const school: Plaque = (hang, place, house, random) => {
  const outline = edged(WIDTH, HEIGHT, [[0.5, TOP], [0.5, TOP + 0.14], [0, TOP + 0.44], [-0.5, TOP + 0.14], [-0.5, TOP]])
  hang(outline, '#8a5a2e', (context, area) => {
    planks(context, area, [30, 50, 46], 1, random)
    context.fillStyle = '#2c463c'
    context.fillRect(-98, -48, 196, 96)
    context.save()
    context.beginPath()
    context.rect(-98, -48, 196, 96)
    context.clip()
    speckle(context, area, 0.1, 0.4)
    context.restore()
    border(context, outline, house.accent, 2.4, 1.6)
    // The school bell in its gable.
    context.beginPath()
    context.moveTo(-13, -62)
    context.quadraticCurveTo(-11, -84, 0, -86)
    context.quadraticCurveTo(11, -84, 13, -62)
    context.fillStyle = '#e9c15a'
    context.fill()
    dot(context, 0, -60, 3.4, '#e9c15a')
    line(context, [[-16, -62], [16, -62]], '#e9c15a', 2)
    write(context, place.name, 0, -9, { size: 30, width: 178, family: FONT.chalk, fill: '#faf8f0' })
    line(context, [[-60, 10], [-10, 12], [60, 10]], 'rgba(250,248,240,0.8)', 1)
    write(context, place.caption, 0, 28, { size: 14, width: 176, family: FONT.chalk, fill: '#ffe27a' })
  })
}

const shop: Plaque = (hang, place, house) => {
  const outline = edged(WIDTH, HEIGHT, [[0.72, TOP], [0.72, TOP + 0.12], [0.5, TOP + 0.12], [0.5, TOP + 0.3], [-0.5, TOP + 0.3], [-0.5, TOP + 0.12], [-0.72, TOP + 0.12], [-0.72, TOP]])
  hang(outline, '#223f86', (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#3463c8', '#1f418f']))
    speckle(context, area, 0.1)
    // A valance in the awning's stripes along the foot of the board.
    for (let stripe = 0; stripe < 15; stripe++) {
      context.fillStyle = stripe % 2 ? CREAM : house.accent
      context.fillRect(-105 + stripe * 14, 42, 14, 20)
      dot(context, -98 + stripe * 14, 42, 7, stripe % 2 ? CREAM : '#f0c452')
    }
    border(context, outline, '#f0c452', 2, 3)
    for (const side of [-1, 1]) sprig(context, side * 12, -70, 26, side > 0 ? 0 : Math.PI, '#f0c452', 3)
    dot(context, 0, -70, 4, '#f0c452')
    write(context, place.name, 0, -18, { size: 30, width: 180, family: FONT.book, caps: true, spacing: 0.05, fill: GOLD, shadow: ['#0f2452', 0.05, 0.07] })
    write(context, place.caption, 0, 14, { size: 13.5, width: 178, family: FONT.book, italic: true, fill: CREAM, shadow: ['#0f2452', 0.05, 0.07] })
  })
}

const lodge: Plaque = (hang, place, house, random) => {
  const reach = WIDTH / 2
  const outline: Point[] = [[-reach - 0.34, -TOP], [reach + 0.34, -TOP], [reach + 0.14, 0], [reach + 0.34, TOP], [0.3, TOP], [0, TOP + 0.26], [-0.3, TOP], [-reach - 0.34, TOP], [-reach - 0.14, 0]]
  hang(outline, '#4a2f18', (context, area) => {
    planks(context, area, [24, 48, 30], 3, random)
    border(context, outline, house.accent, 2.4, 4)
    // Pines burnt into each end, and a peak over the middle.
    for (const side of [-1, 1]) for (const [treeX, tall] of [[100, 34], [88, 24]]) {
      for (let tier = 0; tier < 3; tier++) {
        context.beginPath()
        context.moveTo(side * treeX, 16 - tall + tier * tall * 0.24)
        context.lineTo(side * treeX - tall * (0.2 + tier * 0.07), 16 - tall * 0.42 + tier * tall * 0.24)
        context.lineTo(side * treeX + tall * (0.2 + tier * 0.07), 16 - tall * 0.42 + tier * tall * 0.24)
        context.fillStyle = '#f0b060'
        context.fill()
      }
    }
    dot(context, 0, -62, 5, house.accent)
    write(context, place.name, 0, -12, { size: 34, width: 150, family: FONT.slab, weight: 800, fill: '#ffe9c0', edge: ['#1c0f05', 0.1], shadow: ['#1c0f05', 0.05, 0.07] })
    write(context, place.caption, 0, 24, { size: 13.5, width: 150, family: FONT.slab, weight: 600, fill: '#ffb866', shadow: ['#1c0f05', 0.06, 0.08] })
  })
}

const workshop: Plaque = (hang, place, house, random) => {
  const cog = Array.from({ length: 23 }, (_, step): Point => {
    const angle = (step / 22) * Math.PI
    const reach = Math.floor((step + 1) / 2) % 2 ? 0.46 : 0.36
    return [Math.cos(angle) * reach, TOP - 0.04 + Math.sin(angle) * reach]
  })
  const outline = edged(WIDTH, HEIGHT, cog)
  hang(outline, '#4a3f7a', (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#6a5aa8', '#463a80']))
    speckle(context, area, 0.14, 0.4)
    for (let streak = 0; streak < 14; streak++) {
      context.fillStyle = 'rgba(255,255,255,0.05)'
      context.fillRect(-105, -50 + random() * 100, 210, 0.6 + random())
    }
    border(context, outline, '#2a2250', 2, 1)
    for (const [rivetX, rivetY] of [[-97, -47], [97, -47], [-97, 47], [97, 47], [0, 47], [-50, 47], [50, 47]]) {
      dot(context, rivetX + 0.5, rivetY + 0.6, 2.5, 'rgba(0,0,0,0.4)')
      dot(context, rivetX, rivetY, 2.3, '#c9c2e6')
    }
    dot(context, 0, -51, 19, '#ffe27a')
    dot(context, 0, -51, 12, '#463a80')
    dot(context, 0, -51, 5, house.accent)
    write(context, place.name, 0, -6, { size: 31, width: 172, family: FONT.poster, weight: 400, caps: true, spacing: 0.08, fill: '#ffffff', shadow: ['#221a48', 0.05, 0.06] })
    write(context, place.caption, 0, 26, { size: 12.5, width: 172, family: FONT.plain, weight: 700, caps: true, spacing: 0.12, fill: '#ffe27a' })
  })
}

const home: Plaque = (hang, place, house) => {
  const outline = edged(WIDTH, HEIGHT, [...arc(0.2, TOP, 0.22, 0, Math.PI, 8), ...arc(-0.2, TOP, 0.22, 0, Math.PI, 8)])
  hang(outline, '#e6d6b4', (context, area) => {
    flood(context, area, '#ecdfc0')
    speckle(context, area, 0.07)
    border(context, outline, house.accent, 3, 2.5)
    // A heart over the door.
    for (const side of [-1, 1]) dot(context, side * 8.5, -62, 10.5, '#d9486a')
    context.beginPath()
    context.moveTo(-18.2, -57)
    context.lineTo(0, -37)
    context.lineTo(18.2, -57)
    context.fillStyle = '#d9486a'
    context.fill()
    for (const side of [-1, 1]) paw(context, side * 88, 30, 6, 'rgba(79,157,140,0.45)', side * 0.3)
    write(context, place.name, 0, -8, { size: 26, width: 180, family: FONT.book, italic: true, fill: '#1f5d54' })
    write(context, place.caption, 0, 24, { size: 12.5, width: 150, family: FONT.round, weight: 700, fill: '#6b4423' })
  })
}

const tree: Plaque = (hang, place) => {
  const reach = WIDTH / 2
  const outline: Point[] = [[-reach, -TOP], [reach, -TOP], [reach + 0.3, 0], [reach, TOP], ...arc(0, TOP, 0.26, 0, Math.PI, 8), [-reach, TOP], [-reach - 0.3, 0]]
  hang(outline, '#2a5c38', (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#44874f', '#2a5c38']))
    speckle(context, area, 0.12)
    border(context, outline, '#f0c452', 1.8, 4.5)
    dot(context, 0, -62, 8, '#c98f4a', 10)
    context.beginPath()
    context.arc(0, -66, 9.5, Math.PI, 0)
    context.fillStyle = '#5b3a1c'
    context.fill()
    for (const side of [-1, 1]) sprig(context, side * 78, 0, 28, side > 0 ? 0 : Math.PI, '#a9d77a', 4)
    write(context, place.name, 0, -10, { size: 28, width: 140, family: FONT.book, italic: true, fill: GOLD, shadow: ['#143020', 0.05, 0.07] })
    write(context, place.caption, 0, 22, { size: 12.5, width: 150, family: FONT.book, caps: true, spacing: 0.1, fill: CREAM, shadow: ['#143020', 0.06, 0.08] })
  })
}

const PLAQUES: Readonly<Partial<Record<PlaceId, Plaque>>> = { studio, school, shop, lodge, workshop, home }

/** Draws a house's name board in the house's own space, over the board the house itself puts up. */
export function drawPlaque(kit: SignKit, house: House, place: Place) {
  const reach = house.radius * 1.02 + 0.645
  const hang = (outline: readonly Point[], colour: string, paint: Painter) => kit.panel(outline, 0.05, colour, { at: [0, 2.62, reach], turn: [0.12, 0, 0], grain: GRAIN.brush, detail: 0.62 }, paint)
  const draw = PLAQUES[house.place] ?? tree
  draw(hang, place, house, kit.random)
  // Each hangs from the eaves on a pair of iron hooks, and carries something of its own on top.
  for (const side of [-1, 1]) kit.shapes.add(new TorusGeometry(0.05, 0.012, 4, 10), IRON, { at: [side * 0.86, 3.2, reach + 0.07], turn: [0.12, Math.PI / 2, 0], grain: GRAIN.plain })
  if (house.place === 'school') {
    kit.shapes.add(new ConeGeometry(0.1, 0.16, 10, 1, true), '#e9c15a', { at: [0, 3.72, reach + 0.14], grain: GRAIN.plain })
    ball(kit, [0, 3.62, reach + 0.14], 0.035, '#b8862e')
  } else if (house.place === 'studio') {
    kit.shapes.add(new TorusGeometry(0.25, 0.03, 6, 22), '#c9a24a', { at: [0, 3.27, reach + 0.11], turn: [0.12, 0, 0], grain: GRAIN.plain })
  } else if (house.place === 'workshop') {
    kit.shapes.add(new CylinderGeometry(0.07, 0.07, 0.06, 12), '#c9c2e6', { at: [0, 3.13, reach + 0.1], turn: [Math.PI / 2 + 0.12, 0, 0], grain: GRAIN.plain })
  }
}
