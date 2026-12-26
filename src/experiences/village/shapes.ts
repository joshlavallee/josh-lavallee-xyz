import { BufferAttribute, Color, Euler, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRandom } from '../../core/math'

type Triple = readonly [number, number, number]
export interface Placement {
  at?: Triple
  turn?: Triple
  scale?: Triple | number
  /** How much each facet's brightness varies. */
  mottle?: number
  /** Extra tint by height within the shape: 0 at its bottom, 1 at its top. */
  shade?: (up: number) => number
  /** Which painted surface it takes, for materials that read one: see GRAIN in paint.ts. */
  grain?: number
}

/** Collects painted shapes into one mesh, so a whole village costs a single draw call. */
export class ShapeBuilder {
  private readonly parts: BufferGeometry[] = []
  private readonly random = createRandom(101)
  private frame = new Matrix4()

  /** Everything added inside `draw` is placed relative to this spot. */
  within(x: number, y: number, z: number, heading: number, draw: () => void, scale = 1) {
    const outer = this.frame
    this.frame = outer.clone().multiply(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, heading, 0)), new Vector3(scale, scale, scale)))
    draw()
    this.frame = outer
  }

  add(source: BufferGeometry, color: string, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, mottle = 0.06, shade, grain = 0 }: Placement = {}) {
    const geometry = source.index ? source.toNonIndexed() : source.clone()
    for (const name of Object.keys(geometry.attributes)) if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name)
    const positions = geometry.getAttribute('position')
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox!
    const paint = new Color(color)
    const colors = new Float32Array(positions.count * 3)
    for (let corner = 0; corner < positions.count; corner += 3) {
      const variation = 1 + (this.random() - 0.5) * 2 * mottle
      for (let index = corner; index < corner + 3; index++) {
        const up = (positions.getY(index) - min.y) / Math.max(max.y - min.y, 1e-6)
        const light = variation * (shade ? shade(up) : 1)
        colors.set([paint.r * light, paint.g * light, paint.b * light], index * 3)
      }
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3))
    geometry.setAttribute('grain', new BufferAttribute(new Float32Array(positions.count).fill(grain), 1))
    const size: Triple = typeof scale === 'number' ? [scale, scale, scale] : scale
    geometry.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...size)))
    geometry.applyMatrix4(this.frame)
    this.parts.push(geometry)
    source.dispose()
    return this
  }

  build() {
    const merged = mergeGeometries(this.parts)
    this.parts.forEach((part) => part.dispose())
    this.parts.length = 0
    return merged
  }
}

/** Moves every point of a shape. Points that share a place move together, so no seams open. */
export function reshape<Shape extends BufferGeometry>(geometry: Shape, move: (point: Vector3) => void): Shape {
  const positions = geometry.getAttribute('position')
  const point = new Vector3()
  for (let index = 0; index < positions.count; index++) {
    move(point.fromBufferAttribute(positions, index))
    positions.setXYZ(index, point.x, point.y, point.z)
  }
  geometry.computeVertexNormals()
  return geometry
}
