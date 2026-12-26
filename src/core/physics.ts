import type RapierModule from '@dimforge/rapier3d-compat'

export type Rapier = typeof RapierModule
let loading: Promise<Rapier> | null = null

/** Loads the physics engine once, and only for the scenes that use it. */
export function loadPhysics() {
  loading ??= import('@dimforge/rapier3d-compat').then(async (module) => {
    await module.default.init()
    return module.default
  })
  loading.catch(() => { loading = null })
  return loading
}
