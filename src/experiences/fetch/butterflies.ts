import { InstancedMesh, Mesh, Object3D, Vector3, type Group, type MeshStandardMaterial } from 'three'
import { createRandom } from '../../core/math'
import type { Terrain } from './terrain'

interface Flyer { position: Vector3; velocity: Vector3; phase: number; home: Vector3 }

/** A loose flock that wanders between flowers and scatters when the dog runs through. */
export function createButterflies(model: Group, count: number, terrain: Terrain) {
  let source: Mesh | undefined
  model.traverse((child) => { if (child instanceof Mesh) source = child })
  if (!source) throw new Error('The butterfly model has no mesh')
  const time = { value: 0 }
  const material = source.material as MeshStandardMaterial
  // Lit from within a little, so they read against both bright grass and night sky.
  material.emissiveMap = material.map
  material.emissive.set('#ffffff')
  material.emissiveIntensity = 0.7
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    // Wings turn about the body; the further from the middle, the more they travel.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        float beat = sin(uTime * 17.0 + float(gl_InstanceID) * 2.4) * 0.85 + 0.25;
        float reach = max(abs(position.x) - 0.06, 0.0);
        transformed.x = sign(position.x) * (min(abs(position.x), 0.06) + reach * cos(beat));
        transformed.y += reach * sin(beat);`)
  }
  const mesh = new InstancedMesh(source.geometry, material, count)
  mesh.frustumCulled = false
  mesh.castShadow = true
  const random = createRandom(31)
  const flyers: Flyer[] = Array.from({ length: count }, () => {
    const home = new Vector3((random() - 0.5) * 15, 0, 6 - random() * 16)
    return { home, position: home.clone().setY(terrain.heightAt(home.x, home.z) + 1), velocity: new Vector3(), phase: random() * 100 }
  })
  const dummy = new Object3D()
  const away = new Vector3()

  return {
    mesh,
    update(delta: number, elapsed: number, dog: Vector3, dogSpeed: number) {
      time.value = elapsed
      flyers.forEach((flyer, index) => {
        const { position, velocity, phase, home } = flyer
        const cruise = terrain.heightAt(position.x, position.z) + 0.9 + Math.sin(elapsed * 0.7 + phase) * 0.35
        velocity.x += (Math.sin(elapsed * 0.9 + phase * 3) * 1.6 + (home.x - position.x) * 0.22) * delta
        velocity.z += (Math.cos(elapsed * 0.75 + phase * 5) * 1.6 + (home.z - position.z) * 0.22) * delta
        velocity.y += ((cruise - position.y) * 5 + Math.sin(elapsed * 9 + phase) * 1.8) * delta
        away.copy(position).sub(dog)
        const distance = away.length()
        if (distance < 2) velocity.addScaledVector(away.setY(Math.abs(away.y) + 0.6).normalize(), (2 - distance) * (1 + dogSpeed) * 3.2 * delta)
        velocity.multiplyScalar(Math.exp(-1.3 * delta))
        position.addScaledVector(velocity, delta)
        dummy.position.copy(position)
        dummy.rotation.set(-0.35, Math.atan2(velocity.x, velocity.z), -velocity.x * 0.08)
        dummy.scale.setScalar(0.17)
        dummy.updateMatrix()
        mesh.setMatrixAt(index, dummy.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
