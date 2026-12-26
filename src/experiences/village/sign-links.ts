import { ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry } from 'three'
import { limb } from './forms'
import { BARK } from './houses'
import { GRAIN } from './paint'
import { ball, CREAM, stone, type Design } from './sign-designs'
import { around, circle, dot, fade, flood, FONT, IRON, line, planks, rectangle, rounded, SINK, speckle, trace, write, type Point } from './sign-kit'

/** The signs that lead somewhere else: four at the crossroads and three outside the workshop. */

// --- The crossroads ---------------------------------------------------------

const linkedin: Design = (kit, sign) => {
  const timber = '#7a4f29'
  for (const side of [-1, 1]) {
    kit.beam(side * 0.83, -0.03, 2.2, 0.1, timber)
    // A little shingled roof keeps the rain off the papers.
    kit.box([1.16, 0.06, 0.6], '#8a3f2c', [side * 0.5, 2.36, 0], [0, 0, side * -0.42], GRAIN.scales)
    kit.box([1.2, 0.03, 0.64], '#5b2a1c', [side * 0.5, 2.325, 0], [0, 0, side * -0.42], GRAIN.plain)
    stone(kit, side * 0.86, 0.14, 0.15)
  }
  kit.rod([0, 2.6, -0.32], [0, 2.6, 0.32], 0.045, '#5b2a1c', GRAIN.wood)
  kit.box([1.76, 0.08, 0.08], timber, [0, 2.12, -0.03])
  const outline = rectangle(1.56, 1.04)
  kit.panel(outline, 0.06, timber, { at: [0, 1.4, 0.03] }, (context, area) => {
    planks(context, area, [28, 46, 36], 1, kit.random)
    context.fillStyle = '#c99a5e'
    context.fillRect(-72, -46, 144, 92)
    context.save()
    context.beginPath()
    context.rect(-72, -46, 144, 92)
    context.clip()
    speckle(context, area, 0.3, 0.5)
    speckle(context, area, 0.16, 1.6)
    context.restore()
    context.strokeStyle = 'rgba(60,30,10,0.5)'
    context.lineWidth = 1
    context.strokeRect(-72, -46, 144, 92)
    const paper = (x: number, y: number, width: number, height: number, turn: number, colour: string, pin: string, draw: () => void) => {
      context.save()
      context.translate(x, y)
      context.rotate(turn)
      context.fillStyle = 'rgba(40,20,5,0.28)'
      context.fillRect(-width / 2 + 0.8, -height / 2 + 1.2, width, height)
      context.fillStyle = colour
      context.fillRect(-width / 2, -height / 2, width, height)
      draw()
      dot(context, 0.4, -height / 2 + 3.6, 2, 'rgba(40,20,5,0.3)')
      dot(context, 0, -height / 2 + 3, 2, pin)
      dot(context, -0.6, -height / 2 + 2.4, 0.7, 'rgba(255,255,255,0.7)')
      context.restore()
    }
    const scribble = (fromY: number, rows: number, width: number, colour: string) => {
      for (let row = 0; row < rows; row++) line(context, [[-width / 2, fromY + row * 4.2], [width / 2 - ((row * 7) % 5) * 2.2, fromY + row * 4.2]], colour, 0.7)
    }
    paper(-55, 22, 26, 34, -0.07, '#cfe6f4', '#e9c15a', () => scribble(-8, 5, 18, 'rgba(40,70,110,0.55)'))
    paper(54, 23, 30, 30, 0.08, '#fbf8ef', '#3f6fd1', () => {
      // A small map with a route across it.
      line(context, [[-10, 8], [-4, 1], [3, 4], [10, -5]], '#c8453b', 0.9)
      dot(context, 10, -5, 1.5, '#c8453b')
      scribble(9.5, 1, 20, 'rgba(60,60,60,0.5)')
    })
    paper(0, -12, 102, 46, -0.02, '#fdfbf3', '#c8453b', () => {
      write(context, sign.title, 0, 2, { size: 30, width: 90, family: FONT.type, fill: '#1d2a3a' })
      line(context, [[-40, 18], [40, 18]], '#1d2a3a', 0.5)
    })
    paper(0, 30, 62, 17, 0.03, '#ffe27a', '#4f9d8c', () => write(context, sign.caption, 0, 1.5, { size: 11, width: 54, family: FONT.marker, weight: 400, fill: '#3b2412' }))
  })
}

const instagram: Design = (kit, sign) => {
  // A crook cut from a branch, with the picture swinging from its tip.
  kit.shapes.add(limb([[-0.74, -SINK, -0.02], [-0.76, 0.9, -0.02], [-0.7, 1.9, -0.02], [-0.5, 2.5, -0.02], [-0.16, 2.72, -0.02], [0.1, 2.64, -0.02], [0.14, 2.48, -0.02]], 0.085, 0.03, 7, 22), BARK, { grain: GRAIN.bark })
  kit.shapes.add(limb([[-0.72, 1.6, -0.02], [-0.92, 1.86, -0.02], [-0.98, 2.1, -0.02]], 0.035, 0.015, 5, 6), BARK, { grain: GRAIN.bark })
  kit.shapes.add(new IcosahedronGeometry(0.11, 1), '#6f9a3a', { at: [-1.0, 2.16, -0.02], scale: [1, 0.7, 0.6] })
  stone(kit, -0.62, 0.12, 0.17)
  const roll = -0.045
  kit.rod([0.14, 2.5, -0.02], [0.14, 2.2, 0], 0.007, CREAM)
  kit.box([0.05, 0.12, 0.05], '#c9a06a', [0.14, 2.2, 0.01], [0, 0, roll])
  const outline = rectangle(1.1, 1.42)
  kit.panel(outline, 0.03, '#e6dfd0', { at: [0.1, 1.5, 0], turn: [0, 0, roll], grain: GRAIN.plain, mottle: 0.03 }, (context, area) => {
    flood(context, area, '#fbf8f0')
    speckle(context, area, 0.05)
    // The print: a prairie afternoon. A painting, not a photograph.
    context.save()
    context.beginPath()
    context.rect(-48, -64, 96, 90)
    context.clip()
    flood(context, area, fade(context, -64, 4, ['#3f8fdc', '#bfe2f7']))
    for (const [cloudX, cloudY, size] of [[-22, -42, 9], [24, -30, 7], [-34, -18, 5]]) for (const puff of [-1, 0, 1]) dot(context, cloudX + puff * size * 0.9, cloudY - (puff === 0 ? size * 0.35 : 0), size, '#ffffff', size * 0.62)
    dot(context, 30, -50, 6, '#fff1a8')
    context.fillStyle = '#3f6a3a'
    context.fillRect(-48, 0, 96, 5)
    for (let tree = 0; tree < 9; tree++) dot(context, -44 + tree * 11 + ((tree * 5) % 3), 0, 4 + ((tree * 3) % 4), '#356034', 3 + (tree % 3))
    context.fillStyle = fade(context, 4, 26, ['#f0cc62', '#c9952a'])
    context.fillRect(-48, 4, 96, 22)
    for (let furrow = 0; furrow < 8; furrow++) line(context, [[-6 + furrow * 2, 4], [-78 + furrow * 22, 26]], 'rgba(150,100,20,0.35)', 0.5)
    context.restore()
    context.strokeStyle = 'rgba(0,0,0,0.18)'
    context.lineWidth = 0.5
    context.strokeRect(-48, -64, 96, 90)
    write(context, sign.title, 0, 41, { size: 21, width: 92, family: FONT.marker, weight: 400, fill: '#2a2a33', turn: -0.02 })
    write(context, sign.caption, 0, 58.5, { size: 10, width: 86, family: FONT.marker, weight: 400, fill: '#c2456f', turn: -0.02 })
  })
}

const github: Design = (kit, sign) => {
  // A post that branches and joins again, the way work on code does.
  const pole = '#5a5f6b'
  const tip = (x: number, y: number, colour: string) => ball(kit, [x, y, -0.05], 0.085, colour)
  kit.rod([0, -SINK, -0.05], [0, 2.5, -0.05], 0.05, pole, GRAIN.plain, 0.04, 8)
  kit.shapes.add(limb([[0, 1.72, -0.05], [0.3, 1.86, -0.05], [0.5, 2.1, -0.05], [0.52, 2.34, -0.05]], 0.04, 0.035, 6, 10), pole, { grain: GRAIN.plain })
  kit.shapes.add(limb([[0, 2.0, -0.05], [-0.26, 2.1, -0.05], [-0.42, 2.3, -0.05], [-0.42, 2.62, -0.05]], 0.04, 0.035, 6, 10), pole, { grain: GRAIN.plain })
  kit.shapes.add(limb([[0.52, 2.34, -0.05], [0.44, 2.56, -0.05], [0.2, 2.66, -0.05], [0, 2.5, -0.05]], 0.035, 0.035, 6, 8), pole, { grain: GRAIN.plain })
  tip(0, 1.72, '#f6f2e6')
  tip(0, 2.0, '#f6f2e6')
  tip(0, 2.52, '#5fcf80')
  tip(0.52, 2.34, '#a98bf0')
  tip(-0.42, 2.62, '#ffb24a')
  stone(kit, 0.16, 0.12, 0.16, '#8f8c7e')
  const outline = rounded(1.38, 0.78, 0.09)
  kit.panel(outline, 0.06, '#1d2128', { at: [0, 1.25, 0.03], grain: GRAIN.plain, bevel: 0.012 }, (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#2b313b', '#1b1f26']))
    speckle(context, area, 0.08)
    context.strokeStyle = '#5a6272'
    context.lineWidth = 1
    trace(context, outline, 3.5)
    context.stroke()
    // The same branching, drawn small down the side.
    line(context, [[-56, -28], [-56, 28]], '#8b95a7', 1)
    line(context, [[-56, 16], [-47, 8], [-47, -8], [-56, -16]], '#a98bf0', 1)
    for (const [commitX, commitY, colour] of [[-56, 26, '#f6f2e6'], [-56, 16, '#f6f2e6'], [-47, 0, '#a98bf0'], [-56, -16, '#5fcf80'], [-56, -27, '#5fcf80']] as const) dot(context, commitX, commitY, 2.3, colour)
    write(context, sign.title, 6, -8, { size: 27, width: 98, family: FONT.code, fill: '#f6f8fa' })
    write(context, sign.caption, 6, 17, { size: 11.5, width: 98, family: FONT.code, weight: 600, fill: '#6fe08c' })
  })
}

const facebook: Design = (kit, sign) => {
  const fresh = '#d9b98a'
  const blue = '#2f7fd0'
  for (const side of [-1, 1]) kit.post(side * 0.7, -0.03, 1.98, 0.05, fresh)
  const outline = rectangle(1.6, 0.82)
  // Where the brush has got to so far: a ragged edge a little past the middle.
  const edge: Point[] = [[14, -41], [20, -30], [12, -24], [24, -14], [15, -6], [27, 4], [17, 12], [25, 22], [13, 30], [19, 45]]
  kit.panel(outline, 0.05, fresh, { at: [0, 1.4, 0.03] }, (context, area) => {
    planks(context, area, [36, 50, 74], 3, kit.random)
    const title = { size: 30, width: 138, family: FONT.round, weight: 800 }
    write(context, sign.title, 0, 0, { ...title, fill: '', hollow: true, edge: ['rgba(70,60,50,0.75)', 0.035] })
    line(context, [[-72, 17], [72, 17]], 'rgba(70,60,50,0.3)', 0.3)
    line(context, [[-72, -15], [72, -15]], 'rgba(70,60,50,0.3)', 0.3)
    context.save()
    context.beginPath()
    context.moveTo(-90, -50)
    edge.forEach(([x, y]) => context.lineTo(x, y))
    context.lineTo(-90, 50)
    context.clip()
    flood(context, area, fade(context, area.top, area.bottom, ['#3d90e0', '#2a72c0']))
    for (let stroke = 0; stroke < 22; stroke++) {
      context.fillStyle = stroke % 2 ? 'rgba(255,255,255,0.09)' : 'rgba(10,40,90,0.1)'
      context.fillRect(-84 + kit.random() * 30, -41 + stroke * 3.8, 60 + kit.random() * 60, 1 + kit.random() * 1.6)
    }
    write(context, sign.title, 0, 0, { ...title, fill: '#ffffff', shadow: ['#1c4f8f', 0.04, 0.05] })
    context.restore()
    // Streaks where the bristles ran dry.
    edge.slice(1, -1).forEach(([x, y], index) => line(context, [[x - 3, y + 1], [x + 5 + (index % 3) * 3, y + 1.5]], 'rgba(47,127,208,0.6)', 1.2))
  })
  // Drips off the bottom edge, and one long run.
  for (const [dripX, length] of [[-0.62, 0.07], [-0.38, 0.16], [-0.3, 0.05], [-0.05, 0.1], [0.1, 0.04]]) {
    kit.rod([dripX, 1.0, 0.045], [dripX, 0.99 - length, 0.045], 0.012, blue)
    ball(kit, [dripX, 0.985 - length, 0.045], 0.019, blue)
  }
  const tag = rectangle(0.66, 0.22)
  for (const thread of [-0.2, 0.2]) kit.rod([0.4 + thread, 1.0, 0.03], [0.4 + thread, 0.9, 0.045], 0.005, '#e9dcbb')
  kit.panel(tag, 0.012, CREAM, { at: [0.4, 0.8, 0.05], turn: [0, 0, -0.05], grain: GRAIN.plain }, (context, area) => {
    flood(context, area, '#fdfbf3')
    context.strokeStyle = '#c8322e'
    context.lineWidth = 0.8
    trace(context, tag, 1.6)
    context.stroke()
    write(context, sign.caption, 0, 0.6, { size: 11.5, width: 56, family: FONT.marker, weight: 400, fill: '#c8322e' })
  })
  // The painter's stool, pot and brush.
  for (const leg of [0.4, 2.5, 4.6]) kit.rod([-1.0 + Math.sin(leg) * 0.24, -SINK, 0.34 + Math.cos(leg) * 0.24], [-1.0 + Math.sin(leg) * 0.1, 0.46, 0.34 + Math.cos(leg) * 0.1], 0.025, '#8a5a2e', GRAIN.wood)
  kit.shapes.add(new CylinderGeometry(0.21, 0.21, 0.05, 12), '#a87c48', { at: [-1.0, 0.48, 0.34], grain: GRAIN.wood })
  kit.shapes.add(new CylinderGeometry(0.12, 0.11, 0.2, 14), '#c9ccd0', { at: [-1.02, 0.605, 0.34], grain: GRAIN.plain, mottle: 0.03 })
  kit.shapes.add(new CylinderGeometry(0.105, 0.105, 0.01, 14), blue, { at: [-1.02, 0.707, 0.34], grain: GRAIN.plain, mottle: 0.02 })
  kit.box([0.03, 0.12, 0.012], blue, [-0.98, 0.64, 0.455], [0, 0, 0], GRAIN.plain)
  kit.shapes.add(new TorusGeometry(0.125, 0.006, 4, 12, Math.PI), IRON, { at: [-1.02, 0.7, 0.34], turn: [0.5, 0.4, 0], grain: GRAIN.plain })
  kit.rod([-1.2, 0.725, 0.4], [-0.98, 0.725, 0.3], 0.014, '#d9b98a', GRAIN.wood)
  kit.box([0.06, 0.02, 0.05], '#c9ccd0', [-0.955, 0.725, 0.289], [0, 0.43, 0], GRAIN.plain)
  kit.box([0.07, 0.022, 0.055], blue, [-0.9, 0.722, 0.264], [0, 0.43, 0], GRAIN.plain)
}

// --- The workshop -----------------------------------------------------------

const fetch: Design = (kit, sign) => {
  const felt = '#cfe03c'
  kit.post(0, -0.06, 1.3, 0.055, '#a87c48')
  const outline = circle(0.63, 44)
  kit.shapes.add(new SphereGeometry(0.62, 20, 10), felt, { at: [0, 1.5, -0.05], scale: [1, 1, 0.16], grain: GRAIN.brush, mottle: 0.04 })
  kit.panel(outline, 0.1, felt, { at: [0, 1.5, 0], grain: GRAIN.brush, bevel: 0.02 }, (context, area) => {
    const shine = context.createRadialGradient(-18, -22, 6, 0, 0, 70)
    shine.addColorStop(0, '#e6f24e')
    shine.addColorStop(1, '#bccd2e')
    flood(context, area, shine)
    speckle(context, area, 0.22, 0.35)
    // The seam of a tennis ball, above and below the words.
    for (const side of [-1, 1]) {
      context.beginPath()
      context.arc(0, side * 100, 64, 0, Math.PI * 2)
      context.strokeStyle = 'rgba(120,135,20,0.5)'
      context.lineWidth = 6.4
      context.stroke()
      context.strokeStyle = '#fbfbf0'
      context.lineWidth = 4.6
      context.stroke()
    }
    write(context, sign.title, 0, -6, { size: 35, width: 96, family: FONT.round, weight: 800, fill: '#2f5a1e', shadow: ['rgba(255,255,255,0.4)', 0.03, 0.045] })
    write(context, sign.caption, 0, 18, { size: 9.6, width: 100, family: FONT.round, weight: 700, fill: '#2f5a1e' })
  })
  // The rest of the toy box: a frisbee against the post and a well-chewed stick.
  kit.shapes.add(new CylinderGeometry(0.25, 0.27, 0.035, 18), '#e5533c', { at: [0.2, 0.22, 0.1], turn: [Math.PI / 2 - 0.4, 0, 0], grain: GRAIN.plain, mottle: 0.03 })
  kit.shapes.add(new TorusGeometry(0.15, 0.012, 4, 18), '#fbf1d8', { at: [0.2, 0.2295, 0.1225], turn: [-0.4, 0, 0], grain: GRAIN.plain })
  kit.shapes.add(limb([[-0.55, 0.05, 0.3], [-0.3, 0.07, 0.22], [-0.05, 0.05, 0.26]], 0.03, 0.022, 5, 5), '#8a5a2e', { grain: GRAIN.bark })
}

const peg: Design = (kit, sign) => {
  const hues = ['#58e0cf', '#ff6fb0', '#ffe27a', '#f6f2e6']
  for (const side of [-1, 1]) kit.rod([side * 0.52, -SINK, -0.03], [side * 0.52, 1.0, -0.03], 0.028, '#8b95a7', GRAIN.plain)
  const outline = rounded(1.5, 0.86, 0.12, 5)
  kit.panel(outline, 0.06, '#161c36', { at: [0, 1.3, 0], grain: GRAIN.plain, bevel: 0.01 }, (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#232c55', '#141a36']))
    for (let column = -9; column <= 9; column++) for (let row = -5; row <= 5; row++) dot(context, column * 7.6, row * 7.6, 0.45, 'rgba(160,180,255,0.16)')
    // A loose skyline along the bottom, made of the same dots.
    const towers = [2, 3, 2, 5, 4, 7, 5, 3, 6, 4, 2, 3, 5, 3, 2, 4, 2]
    towers.forEach((tall, tower) => {
      for (let floor = 0; floor < tall; floor++) dot(context, -56 + tower * 7 + ((floor * 3) % 2) * 0.8, 36 - floor * 3.2, 1.05, hues[(tower + floor) % 3] + (floor > 4 ? '99' : 'cc'))
    })
    for (let mote = 0; mote < 40; mote++) dot(context, -66 + kit.random() * 132, -36 + kit.random() * 40, 0.4 + kit.random() * 0.9, hues[mote % 4] + '88')
    const title = { size: 23, width: 122, family: FONT.plain, weight: 800 }
    write(context, sign.title, -0.7, -12.5, { ...title, fill: '#58e0cf' })
    write(context, sign.title, 0.7, -11.5, { ...title, fill: '#ff6fb0' })
    write(context, sign.title, 0, -12, { ...title, fill: '#ffffff' })
    write(context, sign.caption, 0, 8.5, { size: 9.6, width: 116, family: FONT.plain, weight: 600, spacing: 0.06, fill: '#ffe27a' })
  })
  // Pegs all round the rim, and a few that have come loose.
  around(outline, 30).forEach(([x, y], index) => ball(kit, [x * 1.02, 1.3 + y * 1.03, 0.03], 0.042, hues[index % 4]))
  const loose = [[0.86, 1.86, 0.05], [0.98, 2.06, 0.042], [0.82, 2.2, 0.036], [1.02, 2.3, 0.028], [0.66, 1.98, 0.03]] as const
  loose.forEach(([x, y, size], index) => {
    kit.rod([0.66, 1.66, -0.03], [x, y, -0.03], 0.006, '#8b95a7')
    ball(kit, [x, y, -0.03], size, hues[index % 4])
  })
}

/** A round world with a ring through it, cut from one board. */
function ringed(radius: number, reach: number, thickness: number, tilt: number, steps = 96): Point[] {
  return Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * Math.PI * 2
    const ring = (reach * thickness) / Math.hypot(thickness * Math.cos(angle - tilt), reach * Math.sin(angle - tilt))
    return [Math.cos(angle) * Math.max(radius, ring), Math.sin(angle) * Math.max(radius, ring)] as const
  })
}

const space: Design = (kit, sign) => {
  const tilt = 0.2
  const outline = ringed(0.64, 1.06, 0.27, tilt)
  kit.rod([0, -SINK, -0.04], [0, 1.2, -0.04], 0.04, '#8b95a7', GRAIN.plain, 0.035, 8)
  kit.panel(outline, 0.07, '#191530', { at: [0, 1.55, 0], grain: GRAIN.plain }, (context, area) => {
    flood(context, area, '#141228')
    const ring = (inner: number) => {
      context.beginPath()
      context.ellipse(0, 0, 106, 27, 0, 0, Math.PI * 2)
      context.ellipse(0, 0, 106 * inner, 27 * inner * 0.62, 0, 0, Math.PI * 2)
      context.fillStyle = fade(context, -27, 27, ['#b98a3a', '#f2d27a', '#fff0b8'])
      context.fill('evenodd')
      for (const band of [0.94, 0.86]) {
        context.beginPath()
        context.ellipse(0, 0, 106 * band, 27 * band * 0.8, 0, 0, Math.PI * 2)
        context.strokeStyle = 'rgba(120,70,20,0.4)'
        context.lineWidth = 0.6
        context.stroke()
      }
    }
    context.save()
    context.rotate(-tilt)
    ring(0.72)
    context.restore()
    // The planet, banded with storms.
    context.save()
    context.beginPath()
    context.arc(0, 0, 64, 0, Math.PI * 2)
    context.clip()
    const globe = context.createRadialGradient(-22, -26, 8, 0, 0, 72)
    globe.addColorStop(0, '#8f7df0')
    globe.addColorStop(0.6, '#4f3fa8')
    globe.addColorStop(1, '#2a2170')
    flood(context, area, globe)
    context.rotate(-tilt)
    for (const [bandY, thick, shade] of [[-50, 7, 'rgba(255,255,255,0.1)'], [30, 9, 'rgba(20,10,70,0.35)'], [44, 5, 'rgba(255,255,255,0.1)'], [54, 8, 'rgba(20,10,70,0.3)']] as const) dot(context, 0, bandY, 80, shade, thick)
    context.restore()
    for (const [starX, starY, size] of [[-38, -40, 1], [30, -47, 0.8], [47, -24, 1.1], [-50, -14, 0.7]]) dot(context, starX, starY, size, '#ffffff')
    const [last, ...first] = sign.title.split(' ').reverse()
    write(context, first.reverse().join(' '), 0, -34, { size: 17, width: 86, family: FONT.poster, weight: 400, caps: true, spacing: 0.12, fill: '#ffe27a', shadow: ['#1a1250', 0.06, 0.07] })
    write(context, last, 0, -9, { size: 34, width: 112, family: FONT.poster, weight: 400, caps: true, spacing: 0.08, fill: '#ffffff', shadow: ['#1a1250', 0.05, 0.06] })
    // The near side of the ring passes in front, and carries the warning.
    context.save()
    context.rotate(-tilt)
    context.beginPath()
    context.rect(-120, 0, 240, 40)
    context.clip()
    ring(0.72)
    write(context, sign.caption, 0, 20.5, { size: 9.2, width: 76, family: FONT.plain, weight: 800, caps: true, spacing: 0.1, fill: '#3a2408' })
    context.restore()
  })
  // A rocket on a wire, and the rocks to mind.
  kit.shapes.add(limb([[-0.3, 2.0, -0.05], [-0.52, 2.3, -0.05], [-0.74, 2.42, -0.05]], 0.008, 0.008, 4, 6), '#8b95a7', { grain: GRAIN.plain })
  kit.shapes.within(-0.8, 2.46, -0.05, 0, () => {
    const lean: [number, number, number] = [0, 0, 0.9]
    kit.shapes.add(new CylinderGeometry(0.075, 0.075, 0.24, 10), '#f6f2e6', { turn: lean, grain: GRAIN.plain, mottle: 0.03 })
    kit.shapes.add(new ConeGeometry(0.075, 0.16, 10), '#e5533c', { at: [-0.157, 0.124, 0], turn: lean, grain: GRAIN.plain })
    kit.shapes.add(new ConeGeometry(0.13, 0.14, 4), '#e5533c', { at: [0.07, -0.056, 0], turn: lean, scale: [1, 1, 0.25], grain: GRAIN.plain })
    kit.shapes.add(new ConeGeometry(0.05, 0.14, 8), '#ffb24a', { at: [0.15, -0.119, 0], turn: [0, 0, 0.9 + Math.PI], grain: GRAIN.plain })
    ball(kit, [-0.03, 0.03, 0.07], 0.03, '#58c0e0')
  })
  const rocks = [[0.78, 2.2, 0.1], [0.98, 2.36, 0.07], [0.62, 2.42, 0.05]] as const
  rocks.forEach(([x, y, size]) => {
    kit.rod([0.4, 2.02, -0.05], [x, y, -0.05], 0.006, '#8b95a7')
    kit.shapes.add(new DodecahedronGeometry(size, 0), '#8f8c7e', { at: [x, y, -0.05], turn: [x * 7, y * 5, 0], mottle: 0.12 })
  })
  kit.shapes.add(new DodecahedronGeometry(0.2, 0), '#8f8c7e', { at: [0.4, 0.06, 0.16], scale: [1.2, 0.7, 1], mottle: 0.12 })
  kit.shapes.add(new DodecahedronGeometry(0.12, 0), '#7d7a6e', { at: [-0.34, 0.04, 0.1], mottle: 0.12 })
}

export const LINKS: Readonly<Record<string, Design>> = { linkedin, instagram, github, facebook, 'play-fetch': fetch, 'play-peg': peg, 'play-space': space }
