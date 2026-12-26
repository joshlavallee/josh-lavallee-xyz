import { clamp, smoothstep } from '../../core/math'

export interface GreyImage { width: number; height: number; /** 0 to 1, row by row from the top. */ values: Float32Array }

export interface DotGrid {
  columns: number
  rows: number
  count: number
  /** column, row (from the top) and tone of each dot that was kept, in reading order. */
  dots: Float32Array
}

/** Tones below this are left out, as in a photo where anything darker than 34 of 255 is empty. */
export const EMPTY_BELOW = 34 / 255

/**
 * Lays a regular grid over the image, one dot per cell. A cell's tone is the average of the pixels
 * under it, and cells darker than `threshold` get no dot. The grid keeps the image's proportions.
 */
export function sampleGrid(image: GreyImage, columns: number, threshold = EMPTY_BELOW): DotGrid {
  const { width, height, values } = image
  const gridColumns = clamp(Math.round(columns), 1, width)
  const gridRows = clamp(Math.round((gridColumns * height) / width), 1, height)
  const sums = new Float32Array(gridColumns * gridRows)
  const weights = new Uint16Array(gridColumns * gridRows)
  for (let pixelRow = 0; pixelRow < height; pixelRow++) {
    const gridRow = Math.min(Math.floor(((pixelRow + 0.5) / height) * gridRows), gridRows - 1)
    for (let pixelColumn = 0; pixelColumn < width; pixelColumn++) {
      const gridColumn = Math.min(Math.floor(((pixelColumn + 0.5) / width) * gridColumns), gridColumns - 1)
      sums[gridRow * gridColumns + gridColumn] += values[pixelRow * width + pixelColumn]
      weights[gridRow * gridColumns + gridColumn] += 1
    }
  }
  const dots = new Float32Array(sums.length * 3)
  let count = 0
  for (let cell = 0; cell < sums.length; cell++) {
    const tone = sums[cell] / weights[cell]
    if (tone < threshold) continue
    dots[count * 3] = cell % gridColumns
    dots[count * 3 + 1] = Math.floor(cell / gridColumns)
    dots[count * 3 + 2] = tone
    count += 1
  }
  return { columns: gridColumns, rows: gridRows, count, dots: dots.subarray(0, count * 3) }
}

export async function loadGreyImage(address: string): Promise<GreyImage> {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`${address} returned ${response.status}`)
  const bitmap = await createImageBitmap(await response.blob())
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(bitmap, 0, 0)
  const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height)
  bitmap.close()
  const values = new Float32Array(width * height)
  for (let index = 0; index < values.length; index++) values[index] = data[index * 4] / 255
  return { width, height, values }
}

/** A softened copy (two box blurs), used for gentle relief and for finding where the picture sits. */
export function blurImage(image: GreyImage, radius: number): GreyImage {
  const { width, height } = image
  let values = image.values
  for (let pass = 0; pass < 2; pass++) {
    const across = new Float32Array(values.length)
    for (let row = 0; row < height; row++) {
      let sum = 0
      for (let column = -radius; column <= radius; column++) sum += values[row * width + clamp(column, 0, width - 1)]
      for (let column = 0; column < width; column++) {
        across[row * width + column] = sum / (radius * 2 + 1)
        sum += values[row * width + Math.min(column + radius + 1, width - 1)] - values[row * width + Math.max(column - radius, 0)]
      }
    }
    const down = new Float32Array(values.length)
    for (let column = 0; column < width; column++) {
      let sum = 0
      for (let row = -radius; row <= radius; row++) sum += across[clamp(row, 0, height - 1) * width + column]
      for (let row = 0; row < height; row++) {
        down[row * width + column] = sum / (radius * 2 + 1)
        sum += across[Math.min(row + radius + 1, height - 1) * width + column] - across[Math.max(row - radius, 0) * width + column]
      }
    }
    values = down
  }
  return { width, height, values }
}

export interface Bounds { left: number; right: number; top: number; bottom: number }

/** The part of the frame that holds nearly all of the picture, as fractions from the top left. */
export function contentBounds(image: GreyImage, trim = 0.012): Bounds {
  const { width, height, values } = image
  const columns = new Float64Array(width)
  const rows = new Float64Array(height)
  let total = 0
  for (let index = 0; index < values.length; index++) {
    // Dim parts count nearly as much as bright ones: what matters is that something is there.
    const presence = Math.min(values[index] * 6, 1)
    columns[index % width] += presence
    rows[Math.floor(index / width)] += presence
    total += presence
  }
  if (total === 0) return { left: 0, right: 1, top: 0, bottom: 1 }
  const span = (sums: Float64Array): [number, number] => {
    let start = 0
    let end = sums.length - 1
    for (let covered = sums[0]; covered < total * trim && start < end;) covered += sums[++start]
    for (let covered = sums[end]; covered < total * trim && end > start;) covered += sums[--end]
    return [start / sums.length, (end + 1) / sums.length]
  }
  const [left, right] = span(columns)
  const [top, bottom] = span(rows)
  return { left, right, top, bottom }
}

/** Marks with 1 the dark pixels that can be reached from the edge of the image without crossing anything lit. */
export function openDark(image: GreyImage, threshold = EMPTY_BELOW): Uint8Array {
  const { width, height, values } = image
  const reached = new Uint8Array(values.length)
  const queue = new Int32Array(values.length)
  let queued = 0
  const visit = (pixel: number) => {
    if (reached[pixel] || values[pixel] >= threshold) return
    reached[pixel] = 1
    queue[queued++] = pixel
  }
  for (let column = 0; column < width; column++) { visit(column); visit((height - 1) * width + column) }
  for (let row = 0; row < height; row++) { visit(row * width); visit(row * width + width - 1) }
  for (let next = 0; next < queued; next++) {
    const pixel = queue[next]
    const column = pixel % width
    if (column > 0) visit(pixel - 1)
    if (column < width - 1) visit(pixel + 1)
    if (pixel >= width) visit(pixel - width)
    if (pixel < values.length - width) visit(pixel + width)
  }
  return reached
}

/**
 * How much ink each part of the picture takes on white paper, from 0 to 1. Lit surfaces stay bare
 * paper. Shadows and dark openings inside the landmark take the most, and so does a line round its
 * edge; beyond that a faint wash thins out into nothing, so the empty black around the picture stays
 * white. `near` and `far` are a slightly and a heavily blurred copy of the image.
 */
export function inkWash(image: GreyImage, near: GreyImage, far: GreyImage, washStrength = 0.3): GreyImage {
  const values = new Float32Array(image.values.length)
  const outside = openDark(image)
  for (let index = 0; index < values.length; index++) {
    const closeness = outside[index] ? Math.max(smoothstep(0.06, 0.3, near.values[index]), washStrength * smoothstep(0.02, 0.2, far.values[index])) : 1
    values[index] = (1 - image.values[index]) * closeness
  }
  return { width: image.width, height: image.height, values }
}

/**
 * The source pictures carry a small four-pointed mark in the bottom right corner. When it stands on
 * its own, with empty picture all round it, it is taken out; anything that reaches into that corner
 * is part of the landmark and is left alone.
 */
export function removeCornerMark(image: GreyImage, threshold = EMPTY_BELOW): GreyImage {
  const { width, height } = image
  const left = Math.floor(width * 0.935)
  const right = Math.min(Math.ceil(width * 0.985), width - 1)
  const top = Math.floor(height * 0.885)
  const bottom = Math.min(Math.ceil(height * 0.968), height - 1)
  for (let column = left; column <= right; column++) {
    if (image.values[top * width + column] >= threshold || image.values[bottom * width + column] >= threshold) return image
  }
  for (let row = top; row <= bottom; row++) {
    if (image.values[row * width + left] >= threshold || image.values[row * width + right] >= threshold) return image
  }
  const values = image.values.slice()
  for (let row = top; row <= bottom; row++) values.fill(0, row * width + left, row * width + right + 1)
  return { width, height, values }
}
