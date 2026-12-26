import { Mesh, type Material } from 'three'
import { ShapeBuilder } from './shapes'

/**
 * Still shapes gathered by district instead of into one mesh for the whole village, so that
 * whatever lies behind the camera, or outside the patch that casts shadows, is never drawn.
 */
export class Chunks {
  private readonly builders = new Map<string, ShapeBuilder>()

  /** `size` is the width of a district in metres. */
  constructor(private readonly size = 41) {}

  /** The builder for whatever stands at this spot. */
  at(x: number, z: number) {
    const key = `${Math.floor(x / this.size)} ${Math.floor(z / this.size)}`
    let builder = this.builders.get(key)
    if (!builder) this.builders.set(key, builder = new ShapeBuilder())
    return builder
  }

  build<Painted extends Material>(material: Painted, castsShadow: boolean) {
    return [...this.builders.values()].map((builder) => {
      const mesh = new Mesh(builder.build(), material)
      mesh.castShadow = castsShadow
      mesh.receiveShadow = true
      return mesh
    })
  }
}
