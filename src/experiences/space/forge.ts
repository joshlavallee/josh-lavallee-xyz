import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, IcosahedronGeometry, Matrix4, Quaternion, TorusGeometry, TubeGeometry, Vector3, type ColorRepresentation } from 'three'

const UP = new Vector3(0, 1, 0)
const ONE = new Vector3(1, 1, 1)

/** Builds a matrix from a place, an optional turn (Euler angles in X, Y, Z order) and an optional scale. */
export function place(x: number, y: number, z: number, turnX = 0, turnY = 0, turnZ = 0, scale: Vector3 = ONE) {
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), turnZ)
    .premultiply(new Quaternion().setFromAxisAngle(UP, turnY))
    .premultiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), turnX))
  return new Matrix4().compose(new Vector3(x, y, z), turn, scale)
}

/**
 * Collects many small shapes into one geometry, so a whole machine costs a single draw call. Shapes
 * carry only positions and a colour: the faceted look comes from flat shading, which needs no normals.
 */
export class Forge {
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly indices: number[] = []
  private readonly frames: Matrix4[] = [new Matrix4()]
  private readonly point = new Vector3()
  private readonly shade = new Color()

  /** Everything made inside `build` is placed relative to `frame`. */
  within(frame: Matrix4, build: () => void) {
    this.frames.push(this.frames[this.frames.length - 1].clone().multiply(frame))
    build()
    this.frames.pop()
  }

  /** Copies a geometry in, moved by `at`, painted one colour. The source is freed. */
  add(geometry: BufferGeometry, at: Matrix4 | null, color: ColorRepresentation) {
    const frame = this.frames[this.frames.length - 1]
    const source = geometry.getAttribute('position')
    const base = this.positions.length / 3
    this.shade.set(color)
    for (let vertex = 0; vertex < source.count; vertex++) {
      this.point.fromBufferAttribute(source, vertex)
      if (at) this.point.applyMatrix4(at)
      this.point.applyMatrix4(frame)
      this.positions.push(this.point.x, this.point.y, this.point.z)
      this.colors.push(this.shade.r, this.shade.g, this.shade.b)
    }
    const index = geometry.getIndex()
    if (index) for (let corner = 0; corner < index.count; corner++) this.indices.push(base + index.getX(corner))
    else for (let corner = 0; corner < source.count; corner++) this.indices.push(base + corner)
    geometry.dispose()
  }

  box(width: number, height: number, depth: number, at: Matrix4 | null, color: ColorRepresentation) {
    this.add(new BoxGeometry(width, height, depth), at, color)
  }

  /** A cylinder or cone with few sides, standing along its own Y axis. */
  prism(topRadius: number, bottomRadius: number, height: number, sides: number, at: Matrix4 | null, color: ColorRepresentation, isOpen = false) {
    this.add(new CylinderGeometry(topRadius, bottomRadius, height, sides, 1, isOpen), at, color)
  }

  ball(radius: number, detail: number, at: Matrix4 | null, color: ColorRepresentation) {
    this.add(new IcosahedronGeometry(radius, detail), at, color)
  }

  /** A ring lying in the XY plane, around the Z axis. `arc` below a full turn leaves it open. */
  hoop(radius: number, thickness: number, segments: number, sides: number, at: Matrix4 | null, color: ColorRepresentation, arc = Math.PI * 2) {
    this.add(new TorusGeometry(radius, thickness, sides, segments, arc), at, color)
  }

  /** A straight strut between two points. `sides` of 4 gives a square bar. */
  beam(from: Vector3, to: Vector3, thickness: number, color: ColorRepresentation, sides = 4, endThickness = thickness) {
    const span = from.distanceTo(to)
    if (span < 1e-6) return
    const turn = new Quaternion().setFromUnitVectors(UP, to.clone().sub(from).divideScalar(span))
    const at = new Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, ONE)
    this.add(new CylinderGeometry(endThickness, thickness, span, sides, 1, false), at, color)
  }

  /** A flat bar between two points, `width` across and `depth` thick, with its wide face towards `facing`. */
  slat(from: Vector3, to: Vector3, width: number, depth: number, facing: Vector3, color: ColorRepresentation) {
    const along = to.clone().sub(from)
    const span = along.length()
    along.divideScalar(span)
    const across = new Vector3().crossVectors(along, facing).normalize()
    const out = new Vector3().crossVectors(across, along)
    const at = new Matrix4().makeBasis(across, along, out).setPosition(from.clone().add(to).multiplyScalar(0.5))
    this.box(width, span, depth, at, color)
  }

  /** A hose or pipe bending smoothly through the given points. */
  pipe(points: Vector3[], radius: number, sides: number, color: ColorRepresentation, segments = points.length * 4) {
    this.add(new TubeGeometry(new CatmullRomCurve3(points), segments, radius, sides, false), null, color)
  }

  /** Raw triangles, for shapes no ready-made geometry covers. */
  mesh(points: number[], triangles: number[], color: ColorRepresentation) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
    geometry.setIndex(triangles)
    this.add(geometry, null, color)
  }

  get triangleCount() { return this.indices.length / 3 }

  build() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3))
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3))
    geometry.setIndex(this.positions.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(this.indices), 1) : new BufferAttribute(new Uint16Array(this.indices), 1))
    geometry.computeBoundingSphere()
    return geometry
  }
}
