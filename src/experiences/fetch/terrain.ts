import { BufferAttribute, DataTexture, HalfFloatType, DataUtils, LinearFilter, Mesh, MeshLambertMaterial, PlaneGeometry, RedFormat, Vector3, type Color } from 'three'
import { clamp, smoothstep } from '../../core/math'
import { createNoise2D } from '../../core/noise'

export const TERRAIN_SIZE = 100
export type HeightSource = (x: number, z: number) => number

/** Rolling ground that rises into a natural bowl, so thrown toys always come to rest in reach. */
export function rollingBowl(seed: number): HeightSource {
  const noise = createNoise2D(seed)
  return (x, z) => {
    const fromPlayer = Math.hypot(x, z - 11)
    const hills = noise(x * 0.045, z * 0.045) * 2.1 + noise(x * 0.12 + 9, z * 0.12) * 0.55
    const beyond = Math.max(0, Math.hypot(x, z) - 32)
    const rim = 7.5 * (1 - Math.exp(-beyond * beyond * 0.007))
    return hills * smoothstep(2.5, 14, fromPlayer) + rim
  }
}

/** A square of ground sampled from a height function, with fast lookups for everything that stands on it. */
export class Terrain {
  readonly heights: Float32Array // row (z) first
  readonly mesh: Mesh<PlaneGeometry, MeshLambertMaterial>
  readonly heightTexture: DataTexture

  constructor(source: HeightSource, readonly cells = 100, readonly size = TERRAIN_SIZE) {
    this.heights = new Float32Array((cells + 1) ** 2)
    for (let row = 0; row <= cells; row++) {
      for (let column = 0; column <= cells; column++) {
        this.heights[row * (cells + 1) + column] = source((column / cells - 0.5) * this.size, (row / cells - 0.5) * this.size)
      }
    }
    const geometry = new PlaneGeometry(this.size, this.size, this.cells, this.cells).rotateX(-Math.PI / 2)
    const positions = geometry.getAttribute('position') as BufferAttribute
    for (let index = 0; index < positions.count; index++) positions.setY(index, this.heights[index])
    geometry.computeVertexNormals()
    this.mesh = new Mesh(geometry, new MeshLambertMaterial())
    this.mesh.receiveShadow = true

    const texels = Uint16Array.from(this.heights, (height) => DataUtils.toHalfFloat(height))
    this.heightTexture = new DataTexture(texels, this.cells + 1, this.cells + 1, RedFormat, HalfFloatType)
    this.heightTexture.minFilter = LinearFilter
    this.heightTexture.magFilter = LinearFilter
    this.heightTexture.needsUpdate = true
  }

  /** The physics engine wants the same heights column (x) first. */
  physicsHeights() {
    const side = this.cells + 1
    const ordered = new Float32Array(side * side)
    for (let row = 0; row < side; row++) for (let column = 0; column < side; column++) ordered[column * side + row] = this.heights[row * side + column]
    return ordered
  }

  heightAt(x: number, z: number) {
    const column = clamp((x / this.size + 0.5) * this.cells, 0, this.cells - 0.001)
    const row = clamp((z / this.size + 0.5) * this.cells, 0, this.cells - 0.001)
    const left = Math.floor(column)
    const top = Math.floor(row)
    const alongX = column - left
    const alongZ = row - top
    const side = this.cells + 1
    const near = this.heights[top * side + left] * (1 - alongX) + this.heights[top * side + left + 1] * alongX
    const far = this.heights[(top + 1) * side + left] * (1 - alongX) + this.heights[(top + 1) * side + left + 1] * alongX
    return near * (1 - alongZ) + far * alongZ
  }

  normalAt(x: number, z: number, target: Vector3) {
    const gap = 0.5
    return target.set(this.heightAt(x - gap, z) - this.heightAt(x + gap, z), 2 * gap, this.heightAt(x, z - gap) - this.heightAt(x, z + gap)).normalize()
  }

  setColor(color: Color) { this.mesh.material.color.copy(color) }
}
