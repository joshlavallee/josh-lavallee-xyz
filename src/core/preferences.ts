export type ColorMode = 'light' | 'dark'
export type SurfaceStyle = 'glass' | 'paper' | 'flat'

type Listener = () => void

function read(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
export function write(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* private browsing: keep it for this visit only */ }
}
export { read }

const storedStyle = read('theme-ui-style')
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)')
const listeners = new Set<Listener>()

export const preferences = {
  colorMode: (read('theme-color-mode') === 'light' ? 'light' : 'dark') as ColorMode,
  surfaceStyle: (storedStyle === 'paper' || storedStyle === 'flat' ? storedStyle : 'glass') as SurfaceStyle,
  get reducedMotion() { return motionQuery.matches },

  setColorMode(mode: ColorMode) {
    this.colorMode = mode
    document.documentElement.classList.toggle('dark', mode === 'dark')
    write('theme-color-mode', mode)
    notify()
  },
  setSurfaceStyle(style: SurfaceStyle) {
    this.surfaceStyle = style
    document.documentElement.dataset.style = style
    write('theme-ui-style', style)
    notify()
  },
  subscribe(listener: Listener) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
}

function notify() { listeners.forEach((listener) => listener()) }
motionQuery.addEventListener('change', notify)
