import { InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, OctahedronGeometry } from 'three'
import { PLACES, type House } from './layout'
import { SIGNS } from './profile'
import type { ShapeBuilder } from './shapes'
import { CAREER, plain, type Design } from './sign-designs'
import { SignKit } from './sign-kit'
import { LINKS } from './sign-links'
import { drawPlaque } from './sign-plaques'
import { signTop } from './sign-sizes'

export { signFootprint, signMiddle, signTop } from './sign-sizes'

const DESIGNS: Readonly<Record<string, Design>> = { ...CAREER, ...LINKS }

/**
 * Every sign is its own object, told apart by its outline before a word is read. Their solid parts
 * join the village mesh, and all their lettering shares one painted sheet and one draw call.
 */
export async function createSigns(shapes: ShapeBuilder, groundAt: (x: number, z: number) => number, plaques: readonly House[], isHigh = true) {
  await document.fonts.load("700 40px 'Geist Variable'").catch(() => {}) // the fallback font still reads fine
  const kit = new SignKit(shapes)
  for (const sign of SIGNS) kit.place(sign.x, groundAt(sign.x, sign.z), sign.z, sign.facing, () => (DESIGNS[sign.id] ?? plain)(kit, sign))
  for (const house of plaques) kit.place(house.x, groundAt(house.x, house.z), house.z, house.facing, () => drawPlaque(kit, house, PLACES.find((place) => place.id === house.place)!))
  const { texture, geometry } = kit.finish(isHigh)
  const faces = new Mesh(geometry, new MeshLambertMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 0.1 }))
  faces.receiveShadow = true

  // A small floating gem above each sign that has not been read yet.
  const markers = new InstancedMesh(new OctahedronGeometry(0.13).scale(0.75, 1.35, 0.75), new MeshBasicMaterial({ color: '#ffe27a' }), SIGNS.length)
  markers.frustumCulled = false
  const marker = new Object3D()
  const heights = SIGNS.map((sign) => groundAt(sign.x, sign.z) + signTop(sign.id) + 0.34)
  return {
    faces, markers,
    update(elapsed: number, read: ReadonlySet<string>) {
      SIGNS.forEach((sign, index) => {
        marker.position.set(sign.x, heights[index] + Math.sin(elapsed * 2.2 + index) * 0.07, sign.z)
        marker.rotation.y = elapsed * 1.3 + index
        marker.scale.setScalar(read.has(sign.id) ? 0 : 1)
        marker.updateMatrix()
        markers.setMatrixAt(index, marker.matrix)
      })
      markers.instanceMatrix.needsUpdate = true
    },
  }
}
