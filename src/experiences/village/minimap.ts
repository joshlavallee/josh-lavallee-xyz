import type { DataTexture } from 'three'
import { create } from '../../ui/dom'
import { BRIDGES, GREAT_TREE, HOUSES, LAND_SIZE, POND } from './layout'
import { SIGNS } from './profile'

const SIZE = 148
const SPAN = 124 // metres across

/** A small round map. The land is drawn once, and only the dots move. */
export function createMinimap(paint: DataTexture) {
  const scale = Math.min(devicePixelRatio, 2)
  const canvas = create('canvas', { class: 'village-map', width: SIZE * scale, height: SIZE * scale, 'aria-hidden': 'true' })
  const context = canvas.getContext('2d')!
  const { data, width, height } = paint.image as { data: Uint8Array; width: number; height: number }
  const pixels = new ImageData(width, height)
  for (let index = 0; index < data.length; index += 4) pixels.data.set([data[index], data[index + 1], data[index + 2], 255], index)
  const source = create('canvas', { width, height })
  source.getContext('2d')!.putImageData(pixels, 0, 0)

  const base = create('canvas', { width: canvas.width, height: canvas.height })
  const land = base.getContext('2d')!
  const place = (value: number) => (value / SPAN + 0.5) * canvas.width
  const dot = (target: CanvasRenderingContext2D, x: number, z: number, radius: number, color: string) => {
    target.fillStyle = color
    target.beginPath()
    target.arc(place(x), place(z), radius * scale, 0, Math.PI * 2)
    target.fill()
  }
  const crop = (SPAN / LAND_SIZE) * width
  land.drawImage(source, (width - crop) / 2, (height - crop) / 2, crop, crop, 0, 0, canvas.width, canvas.height)
  dot(land, POND.x, POND.z, (POND.radius / SPAN) * SIZE, '#3f8fa3')
  land.strokeStyle = '#a57743'
  land.lineWidth = 2.4 * scale
  for (const { from, to } of BRIDGES) {
    land.beginPath()
    land.moveTo(place(from[0]), place(from[1]))
    land.lineTo(place(to[0]), place(to[1]))
    land.stroke()
  }
  for (const house of HOUSES) { dot(land, house.x, house.z, 4.6, '#2f4a1c'); dot(land, house.x, house.z, 3.4, house.accent) }
  dot(land, GREAT_TREE.x, GREAT_TREE.z, 7, '#2f4a1c')
  dot(land, GREAT_TREE.x, GREAT_TREE.z, 5.6, '#6fa03c')

  return {
    canvas,
    draw(josh: { x: number; z: number; heading: number }, winnie: { x: number; z: number }, read: ReadonlySet<string>) {
      context.drawImage(base, 0, 0)
      for (const sign of SIGNS) if (!read.has(sign.id)) dot(context, sign.x, sign.z, 1.6, '#ffe27a')
      dot(context, winnie.x, winnie.z, 2.6, '#ffc27d')
      context.save()
      context.translate(place(josh.x), place(josh.z))
      context.rotate(Math.PI - josh.heading)
      context.scale(scale, scale)
      context.beginPath()
      context.moveTo(0, -6.5)
      context.lineTo(4.6, 5)
      context.lineTo(0, 2.6)
      context.lineTo(-4.6, 5)
      context.closePath()
      context.fillStyle = '#ffffff'
      context.strokeStyle = '#15202b'
      context.lineWidth = 1.5
      context.stroke()
      context.fill()
      context.restore()
    },
  }
}
