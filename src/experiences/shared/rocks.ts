import { IcosahedronGeometry, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRandom } from '../../core/math'
import { createNoise2D } from '../../core/noise'

/** A boulder about one unit in radius: dented sphere with facets kept slightly soft. */
export function createRockGeometry(seed: number, detail = 3) {
  const source = new IcosahedronGeometry(1, detail)
  source.deleteAttribute('uv')
  source.deleteAttribute('normal')
  const geometry = mergeVertices(source, 1e-4)
  const noise = createNoise2D(seed)
  const random = createRandom(seed)
  const cuts = Array.from({ length: 7 }, () => ({
    normal: new Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize(),
    distance: 0.62 + random() * 0.25,
  }))
  const positions = geometry.getAttribute('position')
  const point = new Vector3()
  for (let index = 0; index < positions.count; index++) {
    point.fromBufferAttribute(positions, index)
    for (const cut of cuts) {
      const excess = point.dot(cut.normal) - cut.distance
      if (excess > 0) point.addScaledVector(cut.normal, -excess * 0.85)
    }
    const bump = noise(point.x * 2.2 + point.z, point.y * 2.2 - point.z) * 0.13 + noise(point.x * 5 - point.y, point.z * 5) * 0.05
    point.multiplyScalar(1 + bump)
    positions.setXYZ(index, point.x, point.y, point.z)
  }
  geometry.computeVertexNormals()
  return geometry
}
