import { Box3, Group, Vector3, type AnimationClip } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/** Loads a model and rescales it to a known height, standing on y = 0. */
export async function loadModel(name: string, height: number): Promise<{ model: Group; animations: AnimationClip[] }> {
  const { scene, animations } = await new GLTFLoader().loadAsync(`/models/${name}.glb`)
  scene.updateMatrixWorld(true)
  const bounds = new Box3().setFromObject(scene, true)
  const size = bounds.getSize(new Vector3())
  const center = bounds.getCenter(new Vector3())
  const scale = height / size.y
  const model = new Group()
  scene.position.sub(new Vector3(center.x, bounds.min.y, center.z)).multiplyScalar(scale)
  scene.scale.multiplyScalar(scale)
  model.add(scene)
  return { model, animations }
}
