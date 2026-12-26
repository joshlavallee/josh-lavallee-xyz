import '@fontsource-variable/geist/index.css'
import './styles.css'
import type { ExperienceFactory } from './core/experience'
import { Engine } from './core/engine'
import { preferences } from './core/preferences'
import { routeForPath, type RouteId } from './routes'
import { createShell } from './ui/shell'

/** Each experience is its own download, fetched only when visited. */
const factories: Record<RouteId, () => Promise<ExperienceFactory>> = {
  home: async () => (await import('./experiences/home')).createHome,
  village: async () => (await import('./experiences/village')).createVillage,
  fetch: async () => (await import('./experiences/fetch')).createFetch,
  particlepeg: async () => (await import('./experiences/particlepeg')).createParticlePeg,
  space: async () => (await import('./experiences/space')).createSpace,
}

const shell = createShell(document.querySelector<HTMLElement>('#app')!)
const fade = document.querySelector<HTMLElement>('#fade')!
const engine = startEngine()
let activeRoute: RouteId | null = null
let visit = 0

function startEngine() {
  try {
    return new Engine(document.querySelector<HTMLCanvasElement>('#stage')!)
  } catch {
    return null
  }
}

/** Tries again when a connection drops part-way, which is common on phones. */
async function load(id: RouteId, attemptsLeft = 2): Promise<ExperienceFactory> {
  try {
    return await factories[id]()
  } catch (error) {
    if (attemptsLeft === 0) throw error
    await new Promise((resolve) => setTimeout(resolve, 400))
    // Vite asks for each stylesheet only once, so any that failed are requested again here.
    const failed = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter((link) => !link.sheet)
    await Promise.all(failed.map((link) => new Promise((resolve) => {
      const replacement = document.createElement('link')
      replacement.rel = 'stylesheet'
      replacement.onload = replacement.onerror = resolve
      replacement.href = link.href
      link.replaceWith(replacement)
    })))
    return load(id, attemptsLeft - 1)
  }
}

async function openCurrentAddress() {
  const route = routeForPath(location.pathname)
  const search = new URLSearchParams(location.search)
  if (route.id === activeRoute) {
    engine?.addressChanged(search)
    return
  }
  const thisVisit = ++visit
  activeRoute = route.id
  fade.classList.add('is-covering')
  const loading = load(route.id)
  loading.catch(() => {}) // handled below; avoids an early unhandled rejection
  await new Promise((resolve) => setTimeout(resolve, 180))
  if (thisVisit !== visit) return

  shell.showRoute(route)
  if (!engine) {
    fade.classList.remove('is-covering')
    shell.showError('This page needs WebGL, which is turned off or not available in this browser.')
    // The village is also Josh's profile, so show that as plain text.
    if (route.id === 'village') shell.overlay.append((await import('./experiences/village/journal')).createPlainProfile())
    return
  }
  engine.clear()
  try {
    const createExperience = await loading
    if (thisVisit !== visit) return
    const experience = await createExperience({
      renderer: engine.renderer, canvas: engine.canvas, pointer: engine.pointer, tier: engine.tier, overlay: shell.overlay, navigate,
    })
    if (thisVisit !== visit) {
      experience.dispose()
      return
    }
    engine.show(experience)
    experience.addressChanged?.(search)
    shell.showControls(experience.controls)
    engine.start()
  } catch (error) {
    console.error(error)
    if (thisVisit !== visit) return
    activeRoute = null
    shell.showError('This scene could not be loaded. Check your connection and reload the page.')
  }
  fade.classList.remove('is-covering')
}

function navigate(address: string) {
  history.pushState(null, '', address)
  void openCurrentAddress()
}

document.addEventListener('click', (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-route]')
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (link.pathname !== location.pathname) navigate(link.href)
})
window.addEventListener('popstate', () => void openCurrentAddress())
preferences.subscribe(() => engine?.preferencesChanged())
if (import.meta.env.DEV) Object.assign(window, { engine })
void openCurrentAddress()
