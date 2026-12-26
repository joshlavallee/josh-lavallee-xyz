import { Material, Mesh, Points, SkinnedMesh, Texture, type Object3D } from 'three'

/** Frees GPU memory held by everything under an object. */
export function disposeTree(root: Object3D) {
  const materials = new Set<Material>()
  root.traverse((child) => {
    if (!(child instanceof Mesh || child instanceof Points)) return
    child.geometry.dispose()
    if (child instanceof SkinnedMesh) child.skeleton.dispose()
    if ('dispose' in child && typeof child.dispose === 'function') child.dispose()
    const childMaterials = Array.isArray(child.material) ? child.material : [child.material]
    childMaterials.forEach((material: Material) => materials.add(material))
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) value.dispose()
    material.dispose()
  }
}
