import { ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry } from 'three'
import { limb } from './forms'
import { BARK, MOSS } from './houses'
import { GRAIN } from './paint'
import type { Sign } from './profile'
import { arc, arched, dot, fade, flood, FONT, gabled, IRON, line, planks, rectangle, rounded, scooped, SINK, speckle, STONE, trace, WOOD, write, edged, type Area, type Point, type SignKit, type Triple } from './sign-kit'

/** The signs along the road through Josh's career, from the gate to the Great Tree. */
export type Design = (kit: SignKit, sign: Sign) => void

export const CREAM = '#f6ecd2'
const INK = '#2b1a0c'
const SKIP = '#f08019'
export const GOLD = ['#fff3b8', '#f0c452', '#c08a22'] as const

export function stone(kit: SignKit, x: number, z: number, size: number, colour = STONE) {
  kit.shapes.add(new DodecahedronGeometry(size, 0), colour, { at: [x, size * 0.12, z], scale: [1.25, 0.7, 1], turn: [0, x * 9 + z * 5, 0], mottle: 0.1 })
}

export function ball(kit: SignKit, at: Triple, radius: number, colour: string, scale: Triple | number = 1) {
  kit.shapes.add(new IcosahedronGeometry(radius, radius < 0.05 ? 0 : 1), colour, { at, scale, mottle: 0.03, grain: GRAIN.plain })
}

function acorn(kit: SignKit, [x, y, z]: Triple, size: number) {
  kit.shapes.add(new SphereGeometry(size, 10, 8), '#c98f4a', { at: [x, y + size * 0.9, z], scale: [1, 1.2, 1], mottle: 0.03, grain: GRAIN.plain })
  kit.shapes.add(new SphereGeometry(size * 1.12, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#5b3a1c', { at: [x, y + size * 1.25, z], mottle: 0.08, grain: GRAIN.bark })
  kit.shapes.add(new CylinderGeometry(size * 0.1, size * 0.14, size * 0.5, 5), '#5b3a1c', { at: [x, y + size * 2.5, z] })
}

/** A stem with pairs of leaves, for the corners of the fancier boards. */
export function sprig(context: CanvasRenderingContext2D, x: number, y: number, length: number, turn: number, colour: string, leaves = 4) {
  context.save()
  context.translate(x, y)
  context.rotate(turn)
  line(context, [[0, 0], [length, 0]], colour, length * 0.035)
  for (let leaf = 0; leaf < leaves; leaf++) {
    const along = ((leaf + 0.6) / leaves) * length
    for (const side of [-1, 1]) dot(context, along + length * 0.07, side * length * 0.09, length * 0.12, colour, length * 0.05, side * 0.6)
  }
  dot(context, length * 1.06, 0, length * 0.12, colour, length * 0.05)
  context.restore()
}

export function paw(context: CanvasRenderingContext2D, x: number, y: number, size: number, colour: string, turn = 0) {
  context.save()
  context.translate(x, y)
  context.rotate(turn)
  dot(context, 0, size * 0.25, size * 0.52, colour, size * 0.42)
  for (const [toeX, toeY] of [[-0.62, -0.2], [-0.23, -0.58], [0.23, -0.58], [0.62, -0.2]]) dot(context, toeX * size, toeY * size, size * 0.2, colour, size * 0.26)
  context.restore()
}

/** A written note of music: a slanted head, a stem and a flag. */
function note(context: CanvasRenderingContext2D, x: number, y: number, size: number, colour: string, isFlagged: boolean) {
  dot(context, x, y, size * 0.34, colour, size * 0.25, -0.4)
  line(context, [[x + size * 0.3, y - size * 0.05], [x + size * 0.3, y - size]], colour, size * 0.11)
  if (isFlagged) line(context, [[x + size * 0.3, y - size], [x + size * 0.62, y - size * 0.72], [x + size * 0.58, y - size * 0.42]], colour, size * 0.11)
}

// --- The gate and home ------------------------------------------------------

const welcome: Design = (kit, sign) => {
  const outline = arched(1.86, 1.36, 0.42)
  for (const side of [-1, 1]) {
    kit.post(side * 1.02, -0.03, 2.48, 0.115, BARK, 0, GRAIN.bark)
    acorn(kit, [side * 1.02, 2.46, -0.03], 0.14)
    stone(kit, side * 1.02 + 0.12, 0.16, 0.17)
    kit.box([0.1, 0.5, 0.07], WOOD, [side * 0.8, 0.78, -0.03], [0, 0, side * 0.75])
  }
  kit.box([2.24, 0.12, 0.13], '#5b3a1c', [0, 0.92, -0.03])
  kit.shapes.add(new IcosahedronGeometry(0.2, 1), MOSS, { at: [-0.62, 1.0, -0.01], scale: [1.5, 0.45, 0.6] })
  kit.panel(outline, 0.09, '#5a3414', { at: [0, 1.66, 0.03], bevel: 0.014 }, (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#44874f', '#2a5c38']))
    speckle(context, area, 0.14)
    context.strokeStyle = '#1d4229'
    context.lineWidth = 5
    trace(context, outline, 0)
    context.stroke()
    context.strokeStyle = '#f0c452'
    context.lineWidth = 1.7
    trace(context, outline, 6)
    context.stroke()
    context.strokeStyle = 'rgba(246,236,210,0.75)'
    context.lineWidth = 0.5
    trace(context, outline, 9)
    context.stroke()
    // A rising sun under the bow of the arch, with a spray of leaves to either side.
    for (let ray = 0; ray < 9; ray++) {
      const angle = Math.PI + ((ray + 0.5) / 9) * Math.PI
      line(context, [[Math.cos(angle) * 9.5, -37 + Math.sin(angle) * 9.5], [Math.cos(angle) * (ray % 2 ? 13 : 16), -37 + Math.sin(angle) * (ray % 2 ? 13 : 16)]], '#f0c452', 1)
    }
    context.beginPath()
    context.arc(0, -37, 7, Math.PI, 0)
    context.fillStyle = '#f0c452'
    context.fill()
    for (const side of [-1, 1]) {
      context.save()
      context.scale(side, 1)
      sprig(context, 21, -37, 26, 0.12, '#a9d77a', 4)
      sprig(context, 50, -33, 20, 0.5, '#a9d77a', 3)
      context.restore()
    }
    write(context, sign.title, 0, 0, { size: 50, width: 156, family: FONT.book, italic: true, fill: GOLD, shadow: ['#143020', 0.045, 0.06] })
    write(context, sign.caption, 0, 39, { size: 13, width: 84, family: FONT.book, caps: true, spacing: 0.24, fill: CREAM, shadow: ['#143020', 0.06, 0.08] })
    for (const side of [-1, 1]) {
      line(context, [[side * 54, 39], [side * 76, 39]], '#f0c452', 0.9)
      dot(context, side * 50, 39, 1.5, '#f0c452')
    }
  })
}

const about: Design = (kit, sign) => {
  const teal = '#3f8f80'
  kit.beam(-0.64, -0.02, 2.02, 0.11, '#efe6cf', GRAIN.brush)
  kit.shapes.add(new ConeGeometry(0.1, 0.12, 4), teal, { at: [-0.64, 2.08, -0.02], turn: [0, Math.PI / 4, 0] })
  kit.box([1.62, 0.09, 0.09], '#efe6cf', [0.1, 1.64, -0.02], [0, 0, 0], GRAIN.brush)
  kit.box([0.07, 0.5, 0.07], '#efe6cf', [-0.44, 1.44, -0.02], [0, 0, -0.78], GRAIN.brush)
  // The mailbox: a red loaf with its flag up and the post sticking out.
  kit.box([0.6, 0.2, 0.36], '#c8453b', [-0.3, 1.79, -0.02], [0, 0, 0], GRAIN.plain, 0.03)
  kit.shapes.add(new CylinderGeometry(0.18, 0.18, 0.6, 14, 1, false, 0, Math.PI), '#c8453b', { at: [-0.3, 1.89, -0.02], turn: [0, 0, Math.PI / 2], grain: GRAIN.plain, mottle: 0.03 })
  kit.box([0.012, 0.3, 0.33], '#a8362e', [0.005, 1.87, -0.02], [0, 0, 0], GRAIN.plain)
  kit.box([0.05, 0.19, 0.012], '#f6ecd2', [0.07, 1.9, 0.06], [0, 0, -0.5], GRAIN.plain)
  kit.box([0.025, 0.34, 0.02], '#e9c15a', [-0.2, 2.02, 0.17], [0, 0, 0], GRAIN.plain)
  kit.box([0.16, 0.11, 0.02], '#e9c15a', [-0.135, 2.14, 0.17], [0, 0, 0], GRAIN.plain)
  for (const side of [-0.42, 0.62]) kit.rod([side, 1.6, -0.02], [side, 1.5, -0.02], 0.012, IRON)
  const outline = rounded(1.3, 0.6, 0.07)
  kit.panel(outline, 0.05, '#e9dcbb', { at: [0.1, 1.2, -0.02], grain: GRAIN.brush, bevel: 0.008 }, (context, area) => {
    flood(context, area, '#f8f0dc')
    speckle(context, area, 0.08)
    context.strokeStyle = teal
    context.lineWidth = 2.4
    trace(context, outline, 3.2)
    context.stroke()
    context.lineWidth = 0.5
    trace(context, outline, 6)
    context.stroke()
    write(context, sign.title, 0, -7.5, { size: 22, width: 108, family: FONT.book, italic: true, fill: '#1f5d54', shadow: ['rgba(31,93,84,0.18)', 0.05, 0.06] })
    write(context, sign.caption, 0, 14.5, { size: 8.6, width: 104, family: FONT.plain, weight: 600, caps: true, spacing: 0.12, fill: '#4a3a2a' })
    for (const side of [-1, 1]) dot(context, side * 57, 0, 1.3, '#e9c15a')
  })
  stone(kit, -0.5, 0.14, 0.15)
  kit.shapes.add(new IcosahedronGeometry(0.2, 1), '#5d8733', { at: [-0.78, 0.04, 0.06], scale: [1.2, 0.5, 1] })
}

function bone(width: number, height: number): Point[] {
  const knob = height * 0.33
  const shaft = height * 0.32
  const knobX = width / 2 - knob
  const knobY = height / 2 - knob
  const inner = Math.PI - Math.asin((shaft - knobY) / knob) // where the shaft meets a knob
  const meet = Math.asin(knobY / knob) // where the two knobs of one end meet
  return [
    ...arc(knobX, -knobY, knob, -inner, meet, 9), ...arc(knobX, knobY, knob, -meet, inner, 9),
    ...arc(-knobX, knobY, knob, Math.PI - inner, Math.PI + meet, 9), ...arc(-knobX, -knobY, knob, Math.PI - meet, Math.PI + inner, 9),
  ]
}

const winnie: Design = (kit, sign) => {
  const pink = '#e0588f'
  const outline = bone(1.42, 0.58)
  for (const side of [-0.3, 0.3]) kit.post(side, -0.1, 0.62, 0.04, '#a87c48')
  kit.panel(outline, 0.07, '#e6d6b4', { at: [0, 0.86, 0], turn: [-0.24, 0, 0], grain: GRAIN.brush, bevel: 0.016 }, (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#fffaf0', '#f2e3c6']))
    speckle(context, area, 0.07)
    context.strokeStyle = '#d9c39a'
    context.lineWidth = 2.5
    trace(context, outline, 1.5)
    context.stroke()
    write(context, sign.title, 0, -5.5, { size: 23, width: 76, family: FONT.round, weight: 800, fill: pink, edge: ['#8f2a58', 0.09], shadow: ['rgba(143,42,88,0.35)', 0.05, 0.07] })
    write(context, sign.caption, 0, 11, { size: 8.6, width: 78, family: FONT.round, weight: 700, fill: '#6b4423' })
    for (const side of [-1, 1]) {
      paw(context, side * 54, -10, 7.5, '#c9a06a', side * 0.3)
      paw(context, side * 55, 12, 6, '#d9b98a', side * -0.25)
    }
  })
  // A paw on a stick behind, and her bowl.
  kit.post(0.5, -0.16, 1.16, 0.028, '#a87c48')
  kit.shapes.add(new CylinderGeometry(0.14, 0.14, 0.035, 14), pink, { at: [0.5, 1.2, -0.16], turn: [Math.PI / 2 - 0.1, 0, 0], scale: [1.15, 1, 0.92], grain: GRAIN.plain, mottle: 0.03 })
  for (const [toeX, toeY] of [[-0.17, 0.1], [-0.065, 0.21], [0.065, 0.21], [0.17, 0.1]]) kit.shapes.add(new CylinderGeometry(0.055, 0.055, 0.035, 10), pink, { at: [0.5 + toeX, 1.25 + toeY, -0.17], turn: [Math.PI / 2 - 0.1, 0, 0], scale: [1, 1, 1.25], grain: GRAIN.plain, mottle: 0.03 })
  kit.shapes.add(new CylinderGeometry(0.17, 0.22, 0.13 + SINK * 0.4, 14), pink, { at: [-0.72, 0.065 - SINK * 0.2, 0.28], grain: GRAIN.plain, mottle: 0.03 })
  kit.shapes.add(new CylinderGeometry(0.14, 0.14, 0.012, 14), '#7a4a2a', { at: [-0.72, 0.132, 0.28], grain: GRAIN.plain })
  for (const [kibbleX, kibbleZ] of [[-0.76, 0.26], [-0.68, 0.31], [-0.72, 0.22]]) ball(kit, [kibbleX, 0.15, kibbleZ], 0.035, '#a8703a')
}

// --- The studio -------------------------------------------------------------

const yoshigrams: Design = (kit, sign) => {
  const leather = '#2f2a27'
  const brass = '#c9a24a'
  for (const [footX, footZ] of [[-0.62, 0.36], [0.62, 0.36], [0, -0.7]]) {
    kit.rod([footX * 1.5, -SINK, footZ * 1.5], [footX * 0.12, 1, footZ * 0.12], 0.045, '#8a5a2e', GRAIN.wood, 0.035)
    kit.rod([footX * 0.52, 0.42, footZ * 0.52], [footX * 0.46, 0.5, footZ * 0.46], 0.055, brass)
  }
  kit.shapes.add(new CylinderGeometry(0.2, 0.14, 0.1, 10), brass, { at: [0, 0.98, 0], grain: GRAIN.plain })
  kit.box([1.46, 1.18, 0.5], leather, [0, 1.62, 0], [0, 0, 0], GRAIN.brush, 0.08)
  for (const band of [1.05, 2.19]) kit.box([1.5, 0.05, 0.54], brass, [0, band, 0], [0, 0, 0], GRAIN.plain, 0.04)
  // The lens looks straight at the reader.
  const lens = (radius: number, length: number, colour: string, forward: number) => kit.shapes.add(new CylinderGeometry(radius, radius, length, 20), colour, { at: [0, 1.88, forward], turn: [Math.PI / 2, 0, 0], grain: GRAIN.plain, mottle: 0.03 })
  lens(0.27, 0.16, brass, 0.3)
  lens(0.235, 0.2, '#1c1a19', 0.36)
  lens(0.2, 0.06, brass, 0.47)
  lens(0.17, 0.02, '#20364f', 0.5)
  ball(kit, [-0.06, 1.95, 0.5], 0.045, '#bfe0ff', [1, 1, 0.3])
  // On top: a viewfinder, the shutter and a flash dish.
  kit.box([0.34, 0.16, 0.24], leather, [-0.36, 2.29, 0], [0, 0, 0], GRAIN.brush)
  kit.box([0.2, 0.1, 0.01], '#20364f', [-0.36, 2.3, 0.125], [0, 0, 0], GRAIN.plain)
  kit.shapes.add(new CylinderGeometry(0.05, 0.06, 0.08, 10), '#c8453b', { at: [0.12, 2.25, 0.08], grain: GRAIN.plain })
  kit.rod([0.5, 2.2, 0], [0.56, 2.46, 0], 0.025, brass)
  kit.shapes.add(new SphereGeometry(0.2, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#d9dde0', { at: [0.56, 2.5, 0.02], turn: [-Math.PI / 2, 0, 0], scale: [1, 0.55, 1], grain: GRAIN.plain, mottle: 0.04 })
  ball(kit, [0.56, 2.5, 0.06], 0.07, '#fff6d6')
  const plate = rounded(1.3, 0.5, 0.04)
  kit.panel(plate, 0.02, brass, { at: [0, 1.33, 0.255], grain: GRAIN.plain }, (context, area) => {
    flood(context, area, '#f7efdc')
    speckle(context, area, 0.06)
    context.strokeStyle = '#c65a8a'
    context.lineWidth = 1.2
    trace(context, plate, 3)
    context.stroke()
    context.strokeStyle = '#2b2622'
    context.lineWidth = 0.4
    trace(context, plate, 4.6)
    context.stroke()
    write(context, sign.title, 0, -6, { size: 23, width: 112, family: FONT.fine, italic: true, fill: '#231b17' })
    write(context, sign.caption, 0, 13.5, { size: 9, width: 90, family: FONT.plain, weight: 600, spacing: 0.22, fill: '#a8386c' })
    for (const side of [-1, 1]) line(context, [[side * 30, 13.5], [side * 52, 13.5]], '#231b17', 0.4)
  })
}

/** Small painted views for the prints on the line: nobody's photographs, just weather. */
function view(kind: number): (context: CanvasRenderingContext2D, area: Area) => void {
  return (context, area) => {
    const { left, top, right, bottom, width, height } = area
    flood(context, area, '#fbf8ef')
    context.save()
    context.beginPath()
    context.rect(left + 3, top + 3, width - 6, height - 6)
    context.clip()
    const horizon = top + height * 0.62
    if (kind === 0) {
      flood(context, area, fade(context, top, horizon, ['#35518f', '#e98a5a', '#ffd98a']))
      dot(context, left + width * 0.6, horizon, height * 0.16, '#fff3c4')
      context.fillStyle = fade(context, horizon, bottom, ['#e9a56a', '#31456f'])
      context.fillRect(left, horizon, width, bottom - horizon)
      dot(context, left + width * 0.15, horizon, width * 0.4, '#27304f', height * 0.07)
    } else if (kind === 1) {
      flood(context, area, fade(context, top, bottom, ['#8cc4ee', '#e4f2fb']))
      for (const [peak, reach, shade] of [[0.3, 0.42, '#6f7f9a'], [0.68, 0.5, '#8493ab']] as const) {
        context.beginPath()
        context.moveTo(left + width * (peak - reach), bottom)
        context.lineTo(left + width * peak, top + height * 0.22)
        context.lineTo(left + width * (peak + reach), bottom)
        context.fillStyle = shade
        context.fill()
        dot(context, left + width * peak, top + height * 0.27, width * 0.06, '#ffffff', height * 0.05)
      }
      context.fillStyle = '#5d8733'
      context.fillRect(left, top + height * 0.78, width, height)
    } else if (kind === 2) {
      flood(context, area, fade(context, top, bottom, ['#0e1b3a', '#1d3a5a']))
      for (const [ribbon, shade] of [[0.25, 'rgba(110,240,170,0.75)'], [0.42, 'rgba(120,200,255,0.5)']] as const) line(context, [[left, top + height * (ribbon + 0.15)], [left + width * 0.35, top + height * ribbon], [left + width * 0.65, top + height * (ribbon + 0.12)], [right, top + height * (ribbon - 0.05)]], shade, height * 0.09)
      for (let tree = 0; tree < 7; tree++) {
        const trunk = left + (tree + 0.5) * (width / 7)
        const tall = height * (0.2 + ((tree * 7) % 5) * 0.035)
        context.beginPath()
        context.moveTo(trunk - width * 0.07, bottom)
        context.lineTo(trunk, bottom - tall - height * 0.12)
        context.lineTo(trunk + width * 0.07, bottom)
        context.fillStyle = '#08121f'
        context.fill()
      }
    } else {
      flood(context, area, fade(context, top, horizon, ['#4f9fe0', '#cfe9fa']))
      for (const [cloudX, cloudY, size] of [[0.3, 0.2, 0.13], [0.68, 0.34, 0.1]]) for (const puff of [-1, 0, 1]) dot(context, left + width * (cloudX + puff * size * 0.8), top + height * cloudY - (puff === 0 ? height * 0.04 : 0), width * size * 0.75, '#ffffff', height * size * 0.55)
      context.fillStyle = fade(context, horizon, bottom, ['#e9c15a', '#c9982f'])
      context.fillRect(left, horizon, width, bottom - horizon)
      context.fillStyle = '#4a6a3a'
      context.fillRect(left, horizon - height * 0.03, width, height * 0.035)
    }
    context.restore()
  }
}

const partners: Design = (kit, sign) => {
  const birch = '#d9c9a4'
  for (const side of [-1, 1]) {
    kit.post(side * 1.02, 0, 2.36, 0.045, birch, side * 0.03, GRAIN.bark)
    stone(kit, side * 0.95, 0.1, 0.12)
  }
  const sag = (x: number) => 2.28 - (1 - (x / 0.96) ** 2) * 0.24
  kit.shapes.add(limb([-0.96, -0.6, -0.2, 0.2, 0.6, 0.96].map((x) => [x, sag(x), 0] as const), 0.012, 0.012, 4, 14), '#e9dcbb', { grain: GRAIN.plain })
  // Four small prints pegged along the line, one hanging from each of the outer two.
  const prints = [[-0.76, 0.36, 0.44, 0.05, 0], [0.76, 0.44, 0.36, -0.06, 1], [-0.78, 0.42, 0.34, -0.04, 2], [0.76, 0.36, 0.42, 0.05, 3]] as const
  prints.forEach(([x, width, height, roll, kind], index) => {
    const isLower = index > 1
    const y = isLower ? 1.24 : sag(x) - height / 2 - 0.03
    kit.panel(rectangle(width, height), 0.015, '#3b2a1c', { at: [x, y, isLower ? 0.012 : 0.02], turn: [0, 0, roll], grain: GRAIN.plain }, view(kind))
    if (isLower) for (const thread of [-0.1, 0.1]) kit.rod([x + thread, y + height / 2, 0.012], [x + thread, 1.56, 0.02], 0.005, '#e9dcbb')
    else kit.box([0.035, 0.09, 0.03], '#c9a06a', [x, sag(x) - 0.02, 0.022], [0, 0, roll])
  })
  const frame = rectangle(1.04, 0.76)
  for (const thread of [-0.36, 0.36]) kit.rod([thread, 1.72, 0.02], [thread * 0.9, sag(thread * 0.9), 0], 0.006, '#e9dcbb')
  kit.panel(frame, 0.055, '#8a5a2e', { at: [0, 1.35, 0.02], bevel: 0.012 }, (context, area) => {
    planks(context, area, [28, 48, 38], 1, kit.random)
    context.fillStyle = '#5b3413'
    context.fillRect(-46.5, -32.5, 93, 65)
    context.fillStyle = '#fbf6e8'
    context.fillRect(-45, -31, 90, 62)
    context.strokeStyle = '#d9cdb0'
    context.lineWidth = 0.4
    context.strokeRect(-40.5, -26.5, 81, 53)
    write(context, sign.title, 0, -6, { size: 23, width: 74, family: FONT.fine, italic: true, fill: '#231b17' })
    line(context, [[-16, 7.5], [16, 7.5]], '#c65a8a', 0.6)
    write(context, sign.caption, 0, 16, { size: 8.2, width: 72, family: FONT.book, caps: true, spacing: 0.1, fill: '#4a3a2a' })
  })
}

// --- The schoolhouse --------------------------------------------------------

const rrc: Design = (kit, sign) => {
  const oak = '#b98a4e'
  for (const side of [-1, 1]) {
    kit.beam(side * 0.84, -0.06, 2.06, 0.08, oak)
    kit.box([0.1, 0.3, 0.74], oak, [side * 0.84, 0, -0.06])
  }
  kit.box([1.6, 0.06, 0.05], oak, [0, 0.45, -0.06])
  const outline = rectangle(1.78, 1.12)
  kit.panel(outline, 0.07, oak, { at: [0, 1.43, 0], turn: [-0.06, 0, 0], bevel: 0.01 }, (context, area) => {
    planks(context, area, [32, 50, 52], 1, kit.random)
    context.fillStyle = '#2c463c'
    context.fillRect(-82, -49, 164, 98)
    // Old lessons wiped away, and the dust they left.
    context.save()
    context.beginPath()
    context.rect(-82, -49, 164, 98)
    context.clip()
    for (let smear = 0; smear < 9; smear++) dot(context, -70 + kit.random() * 140, -40 + kit.random() * 80, 18 + kit.random() * 22, 'rgba(255,255,255,0.035)', 6 + kit.random() * 8, kit.random() * 0.6 - 0.3)
    speckle(context, area, 0.1, 0.35)
    context.restore()
    context.strokeStyle = 'rgba(0,0,0,0.35)'
    context.lineWidth = 1
    context.strokeRect(-82, -49, 164, 98)
    const chalk = 'rgba(250,248,240,0.95)'
    write(context, sign.title, 0, -11, { size: 31, width: 138, family: FONT.chalk, fill: chalk, shadow: ['rgba(250,248,240,0.25)', 0.03, 0.02] })
    line(context, [[-56, 8], [-20, 10.5], [22, 8.5], [58, 10.5]], 'rgba(250,248,240,0.8)', 1.1)
    write(context, sign.caption, 0, 25, { size: 15, width: 100, family: FONT.chalk, fill: '#ffe27a' })
    write(context, 'A+', -64, 30, { size: 13, family: FONT.chalk, fill: '#ff9a8a', turn: -0.2 })
    context.strokeStyle = '#ff9a8a'
    context.lineWidth = 0.8
    context.beginPath()
    context.ellipse(-64, 30, 12, 9, -0.2, 0.3, Math.PI * 2.1)
    context.stroke()
    write(context, '</>', 64, 31, { size: 12, family: FONT.chalk, fill: '#9fe0ff', turn: 0.1 })
  })
  kit.box([1.56, 0.035, 0.11], oak, [0, 0.84, 0.1])
  kit.rod([-0.3, 0.875, 0.11], [-0.2, 0.875, 0.1], 0.014, '#fbf8ef')
  kit.rod([-0.12, 0.875, 0.12], [-0.05, 0.875, 0.1], 0.014, '#ffe27a')
  kit.box([0.17, 0.05, 0.07], '#4a3a2a', [0.4, 0.88, 0.1], [0, 0.2, 0], GRAIN.plain)
  kit.box([0.17, 0.015, 0.07], '#c9c2b0', [0.4, 0.855, 0.1], [0, 0.2, 0], GRAIN.plain)
  // An apple for the teacher, and books by the leg.
  ball(kit, [0.56, 2.075, -0.02], 0.085, '#c8322e', [1, 0.9, 1])
  kit.rod([0.56, 2.14, -0.02], [0.575, 2.2, -0.02], 0.008, '#4a2f18')
  ball(kit, [0.6, 2.185, -0.02], 0.03, '#5d8733', [1.6, 0.4, 1])
  const books = [['#b8293d', 0.42, 0.1], ['#2f6f8f', 0.36, 0.08], ['#e9c15a', 0.3, 0.07]] as const
  let shelf = 0
  books.forEach(([colour, width, thick], index) => {
    kit.box([width, thick + (index ? 0 : SINK), 0.28], colour, [-0.52, shelf + thick / 2 - (index ? 0 : SINK / 2), 0.4], [0, 0.3 - index * 0.35, 0], GRAIN.plain, 0.03)
    kit.box([width + 0.005, thick * 0.6, 0.27], '#fbf6e8', [-0.5, shelf + thick / 2, 0.41], [0, 0.3 - index * 0.35, 0], GRAIN.plain, 0.02)
    shelf += thick
  })
}

// --- The shop ---------------------------------------------------------------

function crate(kit: SignKit, [x, y, z]: Triple, size: number, turn: number, sunk = 0) {
  kit.box([size, size + sunk, size], '#c39a5c', [x, y + size / 2 - sunk / 2, z], [0, turn, 0])
  for (const band of [-0.32, 0.32]) kit.box([size + 0.03, size * 0.16, size + 0.03], '#8a5a2e', [x, y + size / 2 + band * size, z], [0, turn, 0])
  for (const cornerX of [-1, 1]) for (const cornerZ of [-1, 1]) {
    const reach = size / 2
    kit.box([0.05, size, 0.05], '#8a5a2e', [x + (cornerX * Math.cos(turn) + cornerZ * Math.sin(turn)) * reach, y + size / 2, z + (cornerZ * Math.cos(turn) - cornerX * Math.sin(turn)) * reach], [0, turn, 0])
  }
}

const boldCoop: Design = (kit, sign) => {
  const outline = rounded(0.84, 1.16, 0.035)
  const lean = 0.25
  kit.box([0.84, 1.16, 0.035], '#27478f', [0.22, 0.76, -0.19], [lean, 0, 0], GRAIN.brush)
  for (const side of [-1, 1]) {
    for (const face of [-1, 1]) kit.rod([0.22 + side * 0.38, 0.3, face * 0.3], [0.22 + side * 0.38, -SINK, face * 0.52], 0.03, '#27478f', GRAIN.brush)
  }
  kit.box([0.88, 0.05, 0.1], IRON, [0.22, 1.335, 0], [0, 0, 0], GRAIN.plain)
  kit.panel(outline, 0.04, '#27478f', { at: [0.22, 0.76, 0.19], turn: [-lean, 0, 0], grain: GRAIN.brush }, (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#3a6ad0', '#27509f']))
    speckle(context, area, 0.1)
    context.strokeStyle = CREAM
    context.lineWidth = 1.6
    trace(context, outline, 4)
    context.stroke()
    const [first, ...rest] = sign.title.split(' ')
    write(context, first, 0, -32, { size: 36, width: 66, family: FONT.slab, weight: 800, fill: '#fffdf2', shadow: ['#162f6a', 0.05, 0.06] })
    write(context, rest.join(' '), 0, -5, { size: 17, width: 66, family: FONT.slab, fill: '#fffdf2', shadow: ['#162f6a', 0.05, 0.07] })
    line(context, [[-26, 9], [26, 9]], '#ffd95a', 0.9)
    // The caption rides a yellow ribbon, like a price ticket.
    context.fillStyle = '#ffd95a'
    context.beginPath()
    context.moveTo(-34, 19)
    context.lineTo(34, 19)
    context.lineTo(30, 27.5)
    context.lineTo(34, 36)
    context.lineTo(-34, 36)
    context.lineTo(-30, 27.5)
    context.fill()
    write(context, sign.caption, 0, 28, { size: 11.5, width: 54, family: FONT.plain, weight: 700, fill: '#1c2f66' })
    write(context, '↓', 0, 47, { size: 10, family: FONT.plain, fill: 'rgba(255,253,242,0.75)' })
  })
  // Stock waiting to go out.
  crate(kit, [-0.6, 0, -0.08], 0.5, 0.22, SINK)
  crate(kit, [-0.58, 0.5, -0.08], 0.38, -0.3)
  kit.box([0.3, 0.19, 0.22], '#c9a06a', [-0.56, 0.975, -0.06], [0, 0.5, 0], GRAIN.plain, 0.04)
  kit.box([0.31, 0.2, 0.03], '#fffdf2', [-0.56, 0.975, -0.06], [0, 0.5, 0], GRAIN.plain)
  kit.box([0.03, 0.2, 0.23], '#fffdf2', [-0.56, 0.975, -0.06], [0, 0.5, 0], GRAIN.plain)
}

const bold: Design = (kit, sign) => {
  kit.post(-0.84, 0, 2.78, 0.085, '#4a2f18')
  ball(kit, [-0.84, 2.8, 0], 0.1, '#e9c15a')
  stone(kit, -0.7, 0.16, 0.18)
  stone(kit, -1.0, -0.1, 0.13, '#a9a596')
  // Wrought iron: a bar, a brace that curls under it, and a curl at the tip.
  kit.box([1.78, 0.04, 0.04], IRON, [0.03, 2.5, 0], [0, 0, 0], GRAIN.plain)
  kit.shapes.add(limb([[-0.82, 1.92, 0], [-0.5, 2.06, 0], [-0.3, 2.34, 0], [-0.42, 2.46, 0]], 0.022, 0.018, 5, 10), IRON, { grain: GRAIN.plain })
  kit.shapes.add(new TorusGeometry(0.075, 0.018, 5, 14, Math.PI * 1.5), IRON, { at: [0.92, 2.575, 0], turn: [0, 0, -Math.PI / 2], grain: GRAIN.plain })
  kit.shapes.add(new TorusGeometry(0.09, 0.018, 5, 14), IRON, { at: [-0.62, 2.62, 0], grain: GRAIN.plain })
  const outline = scooped(1.36, 0.9, 0.11)
  for (const chain of [-0.36, 0.52]) kit.rod([chain, 2.5, 0], [chain, 2.34, 0], 0.014, IRON)
  kit.panel(outline, 0.06, '#223f86', { at: [0.08, 1.9, 0], grain: GRAIN.brush, bevel: 0.012 }, (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#3160c4', '#1f418f']))
    speckle(context, area, 0.1)
    context.strokeStyle = '#f0c452'
    context.lineWidth = 2
    trace(context, outline, 4.5)
    context.stroke()
    context.lineWidth = 0.5
    trace(context, outline, 7.5)
    context.stroke()
    write(context, sign.title, 0, -8, { size: 22, width: 112, family: FONT.book, caps: true, spacing: 0.04, fill: GOLD, shadow: ['#0f2452', 0.05, 0.07] })
    for (const side of [-1, 1]) line(context, [[side * 12, 9], [side * 50, 9]], '#f0c452', 0.6)
    context.save()
    context.translate(0, 9)
    context.rotate(Math.PI / 4)
    context.fillStyle = '#f0c452'
    context.fillRect(-2.4, -2.4, 4.8, 4.8)
    context.restore()
    write(context, sign.caption, 0, 24, { size: 13, width: 90, family: FONT.book, italic: true, fill: CREAM, shadow: ['#0f2452', 0.05, 0.07] })
  })
}

// --- Skip: four signs that grow with the job -------------------------------

const skipJunior: Design = (kit, sign) => {
  kit.post(0.02, -0.04, 1.36, 0.045, '#8a6a42', 0.07)
  const outline: Point[] = [[-0.5, -0.25], [0.49, -0.27], [0.51, 0.24], [-0.02, 0.27], [-0.49, 0.25]]
  kit.panel(outline, 0.035, '#c9a06a', { at: [-0.03, 0.98, 0.02], turn: [0, 0, 0.07] }, (context, area) => {
    planks(context, area, [34, 46, 66], 2, kit.random)
    for (const nail of [-9, 9]) dot(context, 2, nail, 1.3, '#3b2a1c')
    write(context, sign.title, -1, -8, { size: 27, width: 80, family: FONT.marker, fill: '#e06a10', edge: ['rgba(120,50,0,0.35)', 0.05], turn: -0.03 })
    write(context, sign.caption, 0, 13.5, { size: 9.5, width: 88, family: FONT.marker, weight: 400, fill: '#3b2412', turn: -0.02 })
  })
  kit.shapes.add(new IcosahedronGeometry(0.16, 1), '#5d8733', { at: [0.16, 0.03, 0.06], scale: [1.2, 0.5, 1] })
}

const skipIntermediate: Design = (kit, sign) => {
  for (const side of [-1, 1]) {
    kit.post(side * 0.6, -0.03, 1.86, 0.055, '#7a4f29')
    ball(kit, [side * 0.6, 1.9, -0.03], 0.075, SKIP)
  }
  const outline = gabled(1.34, 0.92, 0.2)
  kit.panel(outline, 0.055, '#8a5a2e', { at: [0, 1.34, 0.03], bevel: 0.01 }, (context, area) => {
    flood(context, area, '#fbf1d8')
    speckle(context, area, 0.07)
    context.strokeStyle = SKIP
    context.lineWidth = 3.2
    trace(context, outline, 3.5)
    context.stroke()
    context.strokeStyle = '#8a4a10'
    context.lineWidth = 0.5
    trace(context, outline, 7.5)
    context.stroke()
    dot(context, 0, -32, 3.2, SKIP)
    write(context, sign.title, 0, -5, { size: 34, width: 100, family: FONT.slab, weight: 800, fill: SKIP, edge: ['#7a3c08', 0.07], shadow: ['rgba(122,60,8,0.4)', 0.05, 0.06] })
    write(context, sign.caption, 0, 25, { size: 10.5, width: 108, family: FONT.slab, weight: 600, fill: '#3b2412' })
  })
}

const skipSenior: Design = (kit, sign) => {
  const stain = '#4a2f18'
  for (const side of [-1, 1]) {
    kit.beam(side * 0.88, -0.02, 2.42, 0.14, stain)
    kit.shapes.add(new ConeGeometry(0.135, 0.16, 4), SKIP, { at: [side * 0.88, 2.5, -0.02], turn: [0, Math.PI / 4, 0], grain: GRAIN.plain })
    kit.box([0.36, 0.5 + SINK, 0.36], STONE, [side * 0.88, 0.25 - SINK / 2, -0.02], [0, 0, 0], GRAIN.brush, 0.1)
    kit.box([0.09, 0.56, 0.1], stain, [side * 0.64, 2.02, -0.02], [0, 0, side * 0.78])
    kit.rod([side * 0.5, 2.18, 0], [side * 0.5, 2.02, 0], 0.016, IRON)
  }
  kit.box([2.2, 0.15, 0.18], stain, [0, 2.26, -0.02])
  kit.box([2.34, 0.05, 0.24], '#3a2412', [0, 2.36, -0.02])
  // The board is cut with a crest, and its letters are gilded.
  const outline = edged(1.46, 0.86, arc(0, 0.43, 0.3, 0.35, Math.PI - 0.35, 8, 0.2))
  kit.panel(outline, 0.07, '#3a2412', { at: [0, 1.58, 0], bevel: 0.014 }, (context, area) => {
    planks(context, area, [24, 46, 26], 3, kit.random)
    context.strokeStyle = '#f0c452'
    context.lineWidth = 1.2
    trace(context, outline, 4.5)
    context.stroke()
    context.strokeStyle = SKIP
    context.lineWidth = 2.6
    trace(context, outline, 8)
    context.stroke()
    for (const side of [-1, 1]) {
      context.save()
      context.scale(side, 1)
      sprig(context, 34, 6, 22, -0.25, '#d9a83a', 4)
      context.restore()
    }
    dot(context, 0, -42, 3.4, '#f0c452')
    write(context, sign.title, 0, -9, { size: 38, width: 62, family: FONT.book, fill: GOLD, shadow: ['#140a04', 0.05, 0.06] })
    write(context, sign.caption, 0, 23.5, { size: 10.5, width: 112, family: FONT.book, caps: true, spacing: 0.08, fill: '#f6dfa0', shadow: ['#140a04', 0.06, 0.08] })
  })
}

/** A lantern hanging from a point. Its glass is painted on the lettering sheet, so it glows after dark with the words. */
function lantern(kit: SignKit, x: number, y: number, z: number) {
  kit.rod([x, y, z], [x, y - 0.12, z], 0.008, IRON)
  kit.shapes.add(new ConeGeometry(0.11, 0.09, 4), IRON, { at: [x, y - 0.16, z], turn: [0, Math.PI / 4, 0], grain: GRAIN.plain })
  kit.box([0.12, 0.19, 0.12], '#ffd27a', [x, y - 0.3, z], [0, 0, 0], GRAIN.plain, 0.02)
  kit.box([0.15, 0.025, 0.15], IRON, [x, y - 0.405, z], [0, 0, 0], GRAIN.plain)
  for (const cornerX of [-1, 1]) for (const cornerZ of [-1, 1]) kit.box([0.016, 0.2, 0.016], IRON, [x + cornerX * 0.062, y - 0.3, z + cornerZ * 0.062], [0, 0, 0], GRAIN.plain)
  const glass = rectangle(0.108, 0.18)
  for (const side of [1, -1]) {
    kit.face(glass, [x, y - 0.3, z + side * 0.063], [0, side > 0 ? 0 : Math.PI, 0], (context, area) => {
      const flame = context.createRadialGradient(0, 2, 0.5, 0, 0, 11)
      flame.addColorStop(0, '#fffbe0')
      flame.addColorStop(0.45, '#ffd66e')
      flame.addColorStop(1, '#f0993a')
      flood(context, area, flame)
    })
  }
}

const skipLead: Design = (kit, sign) => {
  const honey = '#b9793a'
  const carved = '#9a5f2a'
  const bow = (x: number) => 1 - (x / 1.2) ** 2
  // A broad arch of carved timber on fieldstone feet: the top of the hill, and still climbing.
  for (const side of [-1, 1]) {
    kit.post(side * 0.96, -0.04, 2.42, 0.115, honey)
    kit.shapes.add(new CylinderGeometry(0.15, 0.15, 0.07, 10), carved, { at: [side * 0.96, 2.2, -0.04], grain: GRAIN.wood })
    kit.shapes.add(new CylinderGeometry(0.15, 0.15, 0.07, 10), carved, { at: [side * 0.96, 0.62, -0.04], grain: GRAIN.wood })
    kit.box([0.34, 0.3 + SINK, 0.34], '#a9a08a', [side * 0.96, 0.15 - SINK / 2, -0.04], [0, 0.3, 0], GRAIN.brush, 0.1)
    const fieldstones = [[0.2, 0.14, 0.2], [-0.2, 0.1, 0.17], [0.02, 0.22, 0.19], [0.22, -0.16, 0.16], [-0.16, -0.2, 0.18]] as const
    fieldstones.forEach(([stoneX, stoneZ, size], index) => kit.shapes.add(new DodecahedronGeometry(size, 0), index % 2 ? '#b5ad98' : '#9a9483', { at: [side * 0.96 + stoneX, 0.1 + (index % 3) * 0.07, -0.04 + stoneZ], scale: [1.15, 0.85, 1], turn: [index, index * 2, 0], mottle: 0.1 }))
    kit.box([0.1, 0.5, 0.1], carved, [side * 0.7, 2.14, -0.04], [0, 0, side * 0.8])
    lantern(kit, side * 1.22, 2.36, -0.04)
  }
  const lintel: Point[] = [...Array.from({ length: 15 }, (_, step): Point => [-1.38 + step * (2.76 / 14), 2.26 + bow(-1.38 + step * (2.76 / 14)) * 0.42]), ...Array.from({ length: 15 }, (_, step): Point => [1.38 - step * (2.76 / 14), 2.5 + bow(1.38 - step * (2.76 / 14)) * 0.5])]
  kit.panel(lintel, 0.2, honey, { at: [0, 0, -0.04], bevel: 0.015 })
  kit.panel(lintel.map(([x, y]): Point => [x * 0.9, 2.6 + (y - 2.6) * 0.5 + bow(x) * 0.115]), 0.03, carved, { at: [0, 0, 0.085] })
  // A compass over the middle, and a summit flag above it.
  kit.shapes.add(new CylinderGeometry(0.17, 0.17, 0.05, 20), '#f6ecd2', { at: [0, 2.84, 0.1], turn: [Math.PI / 2, 0, 0], grain: GRAIN.plain, mottle: 0.02 })
  kit.shapes.add(new TorusGeometry(0.175, 0.028, 6, 22), '#e9b84a', { at: [0, 2.84, 0.115], grain: GRAIN.plain })
  kit.shapes.add(new ConeGeometry(0.05, 0.15, 4), SKIP, { at: [0, 2.915, 0.135], scale: [1, 1, 0.3], grain: GRAIN.plain })
  kit.shapes.add(new ConeGeometry(0.05, 0.15, 4), '#4a2f18', { at: [0, 2.765, 0.135], turn: [0, 0, Math.PI], scale: [1, 1, 0.3], grain: GRAIN.plain })
  for (const side of [-1, 1]) kit.shapes.add(new ConeGeometry(0.035, 0.1, 4), '#4a2f18', { at: [side * 0.09, 2.84, 0.135], turn: [0, 0, -side * Math.PI / 2], scale: [1, 1, 0.3], grain: GRAIN.plain })
  kit.rod([0, 2.98, -0.04], [0, 3.5, -0.04], 0.018, '#e9dcbb', GRAIN.wood)
  kit.panel([[0, -0.11], [0.4, 0], [0, 0.11]], 0.012, SKIP, { at: [0.015, 3.37, -0.04], grain: GRAIN.plain, mottle: 0.03 })
  ball(kit, [0, 3.51, -0.04], 0.03, '#e9b84a')
  // Bunting in orange and cream under the arch.
  const sag = (x: number) => 2.2 - (1 - (x / 0.86) ** 2) * 0.1
  kit.shapes.add(limb([-0.86, -0.43, 0, 0.43, 0.86].map((x) => [x, sag(x), 0.1] as const), 0.008, 0.008, 4, 10), '#e9dcbb', { grain: GRAIN.plain })
  for (let flag = 0; flag < 9; flag++) {
    const x = -0.72 + flag * 0.18
    kit.panel([[-0.07, 0], [0.07, 0], [0, -0.17]], 0.008, flag % 2 ? '#f6ecd2' : SKIP, { at: [x, sag(x), 0.1], turn: [0, 0, x * 0.12], grain: GRAIN.plain, mottle: 0.03 })
  }
  // Flowers climbing one post and along the arch.
  const climb = [[-1.02, 0.5], [-0.9, 0.82], [-1.04, 1.12], [-0.9, 1.42], [-1.03, 1.72], [-0.92, 2.0], [-1.02, 2.3], [-0.84, 2.56], [-0.56, 2.76], [0.98, 0.45], [0.9, 0.7]] as const
  climb.forEach(([x, y], index) => {
    kit.shapes.add(new IcosahedronGeometry(0.1, 0), index % 2 ? '#5d8733' : '#6f9a3a', { at: [x, y, 0.08], scale: [1.2, 0.8, 0.7], turn: [0, 0, index] })
    ball(kit, [x + (index % 2 ? 0.07 : -0.06), y + 0.07, 0.15], 0.042, ['#fffaf0', '#ffb24a', '#ff8fb0'][index % 3])
    ball(kit, [x + (index % 2 ? 0.07 : -0.06), y + 0.07, 0.185], 0.016, '#e9c15a')
  })
  for (const chain of [-0.5, 0.5]) kit.rod([chain, 2.5, 0], [chain, 2.02, 0], 0.014, IRON)
  const outline = arched(1.58, 1.12, 0.22)
  kit.panel(outline, 0.07, carved, { at: [0, 1.56, 0], bevel: 0.014 }, (context, area) => {
    planks(context, area, [30, 58, 40], 4, kit.random)
    context.strokeStyle = '#f0c452'
    context.lineWidth = 1.8
    trace(context, outline, 4.5)
    context.stroke()
    context.strokeStyle = SKIP
    context.lineWidth = 2.4
    trace(context, outline, 8.5)
    context.stroke()
    // Peaks with a flag on the highest, under the bow of the board.
    context.beginPath()
    context.moveTo(-24, -28)
    context.lineTo(-10, -42)
    context.lineTo(-3, -36)
    context.lineTo(6, -47)
    context.lineTo(24, -28)
    context.fillStyle = '#f6dfa0'
    context.fill()
    line(context, [[6, -47], [6, -54]], '#f6ecd2', 0.6)
    context.beginPath()
    context.moveTo(6, -54)
    context.lineTo(14, -51.5)
    context.lineTo(6, -49)
    context.fillStyle = SKIP
    context.fill()
    for (const side of [-1, 1]) {
      context.save()
      context.scale(side, 1)
      sprig(context, 38, 2, 24, -0.3, '#ffd66e', 5)
      context.restore()
    }
    write(context, sign.title, 0, -4, { size: 44, width: 64, family: FONT.book, fill: GOLD, shadow: ['#2a1606', 0.05, 0.06] })
    context.fillStyle = SKIP
    context.fillRect(-44, 19, 88, 1.4)
    write(context, sign.caption, 0, 32.5, { size: 11, width: 122, family: FONT.book, caps: true, spacing: 0.1, fill: '#fff3d0', shadow: ['#2a1606', 0.06, 0.08] })
  })
}

// --- The Great Tree ---------------------------------------------------------

/** A small leaning stone beside a bigger one. */
function menhir(kit: SignKit, x: number, z: number, height: number, lean: number) {
  const reach = (height + SINK) / 2
  kit.shapes.add(new CylinderGeometry(height * 0.16, height * 0.3, height + SINK, 5, 2), '#6c7d70', { at: [x, (height - SINK) / 2, z], turn: [0, 0, lean], grain: GRAIN.brush, mottle: 0.12 })
  kit.shapes.add(new IcosahedronGeometry(height * 0.2, 1), MOSS, { at: [x - Math.sin(lean) * reach, (height - SINK) / 2 + Math.cos(lean) * reach, z], scale: [1.2, 0.4, 1] })
}

const tunes: Design = (kit, sign) => {
  // An old singing stone: crooked, green with moss, its carved notes still bright.
  const profile: Point[] = [[0.64, 0.34], [0.7, 0.82], [0.6, 1.24], [0.64, 1.62], [0.46, 1.98], [0.22, 2.14], [-0.02, 2.02], [-0.28, 1.92], [-0.4, 1.56], [-0.5, 1.12], [-0.63, 0.72], [-0.68, 0.3]]
  const face: Point[] = [[-0.66, 0.06], [0.62, 0.06], ...profile]
  const turn: Triple = [-0.1, 0, 0.09]
  kit.panel([[-0.64, -SINK], [0.6, -SINK], ...profile], 0.36, '#6c7d70', { at: [0, 0, -0.06], turn, grain: GRAIN.brush, bevel: 0.06, mottle: 0.12 })
  kit.face(face, [0, 0.014, 0.185], turn, (context, area) => {
    flood(context, area, fade(context, area.top, area.bottom, ['#75867a', '#56675c']))
    speckle(context, area, 0.3, 0.6)
    speckle(context, area, 0.18, 2.2)
    for (let lichen = 0; lichen < 16; lichen++) dot(context, -60 + kit.random() * 120, -205 + kit.random() * 190, 4 + kit.random() * 10, lichen % 3 ? 'rgba(214,206,120,0.3)' : 'rgba(110,150,80,0.38)', 3 + kit.random() * 7, kit.random() * 3)
    line(context, [[44, -196], [36, -166], [43, -142], [34, -122]], 'rgba(40,50,46,0.45)', 0.7)
    line(context, [[-52, -78], [-42, -58], [-47, -34]], 'rgba(40,50,46,0.4)', 0.7)
    // Moss creeping up from the ground and down from the crown.
    context.fillStyle = fade(context, -46, -4, ['rgba(93,135,51,0)', 'rgba(93,135,51,0.9)'])
    context.fillRect(-80, -46, 160, 46)
    for (let tuft = 0; tuft < 12; tuft++) dot(context, -62 + tuft * 11, -30 - kit.random() * 16, 6 + kit.random() * 6, 'rgba(105,150,58,0.55)', 5 + kit.random() * 5)
    for (let tuft = 0; tuft < 7; tuft++) dot(context, -24 + tuft * 12, -214 + Math.abs(tuft - 4) * 7 + kit.random() * 6, 9, 'rgba(105,150,58,0.7)', 7)
    const groove = '#22302c'
    const glow = '#c4fff0'
    // A coiled sign above the words, as old stones have.
    context.beginPath()
    for (let step = 0; step <= 50; step++) context.lineTo(14 + Math.cos(step * 0.3) * (1 + step * 0.22), -178 + Math.sin(step * 0.3) * (1 + step * 0.22))
    context.lineCap = 'round'
    context.strokeStyle = groove
    context.lineWidth = 3
    context.stroke()
    context.strokeStyle = glow
    context.lineWidth = 1.3
    context.stroke()
    const [first, ...rest] = sign.title.split(' ')
    const carved = { family: FONT.roman, spacing: 0.06, fill: glow, edge: [groove, 0.16] as const, turn: -0.03 }
    write(context, first, 8, -146, { ...carved, size: 25, width: 80 })
    write(context, rest.join(' '), 5, -123, { ...carved, size: 25, width: 92 })
    // Five notes climbing a wandering line: the flute has five.
    const heights = [0, -7, -15, -9, -20]
    line(context, heights.map((height, index) => [-40 + index * 21, -76 + height * 0.6 + 8] as const), groove, 2.2)
    line(context, heights.map((height, index) => [-40 + index * 21, -76 + height * 0.6 + 8] as const), glow, 0.9)
    heights.forEach((height, index) => {
      note(context, -41 + index * 21, -80 + height, 18, groove, index % 2 === 1)
      note(context, -41 + index * 21, -80 + height, 15, glow, index % 2 === 1)
    })
    write(context, sign.caption, 0, -55, { size: 9.6, width: 104, family: FONT.roman, italic: true, fill: glow, edge: [groove, 0.2] })
  })
  kit.shapes.add(new IcosahedronGeometry(0.34, 1), MOSS, { at: [-0.06, 2.02, -0.1], scale: [1.4, 0.38, 0.8], turn: [0, 0, -0.35] })
  kit.shapes.add(new IcosahedronGeometry(0.2, 1), MOSS, { at: [0.48, 1.7, -0.02], scale: [0.8, 1, 0.9] })
  menhir(kit, 0.98, -0.3, 0.95, -0.16)
  menhir(kit, -0.98, 0.1, 0.6, 0.22)
  stone(kit, -0.6, 0.3, 0.15, '#a3aaa0')
  kit.shapes.add(new IcosahedronGeometry(0.26, 1), MOSS, { at: [0.5, 0.03, 0.24], scale: [1.3, 0.4, 1] })
  // Toadstools at its foot, as the tree has.
  for (const [capX, capZ, size] of [[-0.42, 0.34, 0.1], [-0.26, 0.4, 0.07]]) {
    kit.rod([capX, -0.2, capZ], [capX, size * 1.6, capZ], size * 0.28, '#f6ecd2', GRAIN.plain)
    kit.shapes.add(new SphereGeometry(size, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#58c8c0', { at: [capX, size * 1.5, capZ], scale: [1, 0.75, 1], grain: GRAIN.plain, mottle: 0.04 })
  }
}

/** A plain plank board, for any sign that has no design of its own yet. */
export const plain: Design = (kit, sign) => {
  for (const side of [-1, 1]) kit.post(side * 0.52, -0.05, 1.9, 0.06)
  const outline = rectangle(1.55, 0.87)
  kit.panel(outline, 0.07, '#7d4f27', { at: [0, 1.32, 0], turn: [-0.06, 0, 0] }, (context, area) => {
    planks(context, area, [34, 46, 60], 3, kit.random)
    context.strokeStyle = '#5b3413'
    context.lineWidth = 4
    trace(context, outline, 2)
    context.stroke()
    write(context, sign.title, 0, -10, { size: 25, width: 130, family: FONT.plain, weight: 700, fill: INK })
    write(context, sign.caption, 0, 18, { size: 12, width: 130, family: FONT.plain, weight: 600, fill: INK })
  })
}

export const CAREER: Readonly<Record<string, Design>> = {
  welcome, about, winnie, yoshigrams, 'yoshigrams-partners': partners, rrc, 'bold-coop': boldCoop, bold,
  'skip-junior': skipJunior, 'skip-intermediate': skipIntermediate, 'skip-senior': skipSenior, 'skip-lead': skipLead, tunes,
}
