import { CatmullRomCurve3, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Path, Shape, Vector3, type BufferGeometry } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { mix } from '../../core/math'
import { createNoise2D } from '../../core/noise'
import { reshape } from './shapes'

const barkNoise = createNoise2D(33)

/** Joins points that share a place and rounds the shading across them, so curved shapes show no seam. */
export function smooth<Shape extends BufferGeometry>(geometry: Shape) {
  geometry.deleteAttribute('uv')
  geometry.deleteAttribute('normal')
  const joined = mergeVertices(geometry, 1e-4)
  joined.computeVertexNormals()
  geometry.dispose()
  return joined
}

/** A stump with a flared foot and ridged bark. */
export function trunkShape(radius: number, height: number, flare: number, sides = 22, levels = 8, topRadius = radius * 0.9, lean = 0) {
  return smooth(reshape(new CylinderGeometry(topRadius, radius, height, sides, levels, true).translate(0, height / 2, 0), (point) => {
    const angle = Math.atan2(point.z, point.x)
    const up = point.y / height
    const foot = (1 - up) ** 5
    const ridge = 1 + barkNoise(Math.cos(angle) * 3.4 + 5, Math.sin(angle) * 3.4 + up * 1.2) * 0.09
    const spread = ridge * (1 + foot * flare * (0.55 + 0.45 * Math.cos(angle * 5 + 0.6)))
    point.x = point.x * spread + Math.sin(up * 2.6) * lean
    point.z = point.z * spread + Math.sin(up * 1.9 + 1) * lean * 0.6
  }))
}

/** A ragged skirt of leaves for a roof. */
export function leafMound(radius: number, height: number, sides: number, seed: number, levels = 5) {
  return smooth(reshape(new ConeGeometry(radius, height, sides, levels, true), (point) => {
    const angle = Math.atan2(point.z, point.x)
    const down = 0.5 - point.y / height
    const ragged = 1 + Math.sin(angle * 9 + seed) * 0.05 * (down + 0.5) + barkNoise(Math.cos(angle) * 2 + seed, Math.sin(angle) * 2 + down * 2) * 0.16
    point.x *= ragged
    point.z *= ragged
    // The skirt bells outwards and its edge dips between the leaf tips.
    point.y -= Math.max(0, down) ** 2 * height * 0.22 * (1 + Math.sin(angle * 9 + seed) * 0.5) - Math.sin(Math.min(1, down + 0.5) * Math.PI) * height * 0.08
  }))
}

/** A tapering branch, root or rope that follows a line of points. */
export function limb(points: readonly (readonly [number, number, number])[], startRadius: number, endRadius: number, sides = 7, pieces = 8) {
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)))
  const place = new Vector3()
  const along = new Vector3()
  const across = new Vector3()
  const over = new Vector3()
  return smooth(reshape(new CylinderGeometry(1, 1, 1, sides, pieces, true), (point) => {
    const amount = point.y + 0.5
    curve.getPoint(amount, place)
    curve.getTangent(amount, along)
    across.set(0, 0, 1)
    if (Math.abs(along.z) > 0.9) across.set(1, 0, 0)
    across.cross(along).normalize()
    over.crossVectors(along, across)
    const { x, z } = point
    const radius = mix(startRadius, endRadius, amount) * (1 + barkNoise(x * 2 + amount * 5, z * 2) * 0.12)
    point.copy(place).addScaledVector(across, x * radius).addScaledVector(over, z * radius)
  }))
}

function archOutline<Outline extends Path>(outline: Outline, halfWidth: number, shoulder: number) {
  outline.moveTo(-halfWidth, 0)
  outline.lineTo(-halfWidth, shoulder)
  outline.absarc(0, shoulder, halfWidth, Math.PI, 0, true)
  outline.lineTo(halfWidth, 0)
  outline.closePath()
  return outline
}

/** A round-topped slab standing on the ground, facing +z. `opening` leaves a doorway through it. */
export function archShape(halfWidth: number, shoulder: number, depth: number, opening = 0) {
  const outline = archOutline(new Shape(), halfWidth, shoulder)
  if (opening > 0) outline.holes.push(archOutline(new Path(), opening, shoulder))
  return new ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 9 })
}
