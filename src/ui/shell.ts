import { TRACKS, music } from '../core/audio'
import type { Experience } from '../core/experience'
import { preferences, type ColorMode, type SurfaceStyle } from '../core/preferences'
import { ROUTES, type RouteDefinition } from '../routes'
import { renderControl } from './controls'
import { create, icon } from './dom'

/** Everything that stays on screen between experiences: navigation, settings and the control panel. */
export function createShell(root: HTMLElement) {
  const title = create('span', { class: 'route-title', 'aria-live': 'polite' })
  const links = ROUTES.map((route) => create('a', { href: route.path, 'data-route': route.id, class: 'button' }, route.label))
  const menu = create('div', { id: 'menu', popover: 'auto', class: 'surface panel panel-menu' }, ...links)
  const navigation = create('nav', { class: 'corner top-left', 'aria-label': 'Main' },
    create('button', { class: 'surface square', type: 'button', popovertarget: 'menu', 'aria-label': 'Menu' }, icon('menu')), title, menu)
  menu.addEventListener('click', (event) => { if ((event.target as Element).closest('a')) menu.hidePopover() })

  const playButton = create('button', {
    class: 'button', type: 'button', 'aria-pressed': 'false',
    onclick: async () => {
      const toggled = music.toggle()
      showPlaying()
      await toggled
      showPlaying()
    },
  }, 'Play music')
  const showPlaying = () => {
    playButton.textContent = music.isPlaying ? 'Pause music' : 'Play music'
    playButton.setAttribute('aria-pressed', String(music.isPlaying))
  }

  const settings = create('div', { id: 'settings', popover: 'auto', class: 'surface panel panel-settings' },
    renderControl({
      kind: 'choice', label: 'Style', value: preferences.surfaceStyle,
      options: [{ value: 'glass', label: 'Glass' }, { value: 'paper', label: 'Paper' }, { value: 'flat', label: 'Flat' }],
      onChange: (value) => preferences.setSurfaceStyle(value as SurfaceStyle),
    }),
    renderControl({
      kind: 'choice', label: 'Music', value: music.track,
      options: TRACKS.map((track) => ({ value: track.id, label: track.label })),
      onChange: (value) => void music.setTrack(value),
    }),
    playButton,
    renderControl({ kind: 'range', label: 'Volume', min: 0, max: 1, step: 0.05, value: music.volume, onChange: (value) => music.setVolume(value) }))
  // Night and day, one press away. The icon shows what the press will bring.
  const themeColour = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  const modeButton = create('button', {
    class: 'surface square mode-toggle', type: 'button',
    onclick: () => preferences.setColorMode(preferences.colorMode === 'dark' ? 'light' : 'dark'),
  }, icon('sun'), icon('moon'))
  const showMode = () => {
    const next: ColorMode = preferences.colorMode === 'dark' ? 'light' : 'dark'
    modeButton.setAttribute('aria-label', `Switch to ${next} mode`)
    modeButton.title = `Switch to ${next} mode`
    themeColour?.setAttribute('content', next === 'dark' ? '#ececf1' : '#050508')
  }
  preferences.subscribe(showMode)
  showMode()
  const settingsCorner = create('div', { class: 'corner top-right' }, modeButton,
    create('button', { class: 'surface square', type: 'button', popovertarget: 'settings', 'aria-label': 'Settings' }, icon('settings')), settings)

  const panel = create('div', { id: 'controls', popover: 'auto', class: 'surface panel panel-controls' })
  const panelButton = create('button', { class: 'surface square', type: 'button', popovertarget: 'controls', 'aria-label': 'Scene controls' }, icon('sliders'))
  const controlsCorner = create('div', { class: 'corner bottom-right', hidden: true })

  const hint = create('p', { class: 'hint' })
  const overlay = create('main', { id: 'overlay' })
  root.append(overlay, hint, navigation, settingsCorner, controlsCorner)

  return {
    overlay,
    showRoute(route: RouteDefinition) {
      document.title = route.title
      title.textContent = route.id === 'home' ? '' : route.label
      hint.textContent = [route.hint, !matchMedia('(pointer: coarse)').matches && route.keyboardHint].filter(Boolean).join(' ')
      links.forEach((link) => {
        if (link.dataset.route === route.id) link.setAttribute('aria-current', 'page')
        else link.removeAttribute('aria-current')
      })
      overlay.replaceChildren()
      controlsCorner.hidden = true
      document.documentElement.dataset.route = route.id
    },
    /** Fills the bottom corner with the scene's one toggle, or with a button that opens its controls. */
    showControls({ controls, toggle }: Pick<Experience, 'controls' | 'toggle'>) {
      controlsCorner.hidden = !controls && !toggle
      if (toggle) {
        const toggleButton = create('button', {
          class: 'surface square scene-toggle', type: 'button', 'aria-pressed': 'false', 'aria-label': toggle.label, title: toggle.label,
          onclick: () => {
            const isOn = toggleButton.getAttribute('aria-pressed') !== 'true'
            toggleButton.setAttribute('aria-pressed', String(isOn))
            toggle.onChange(isOn)
          },
        }, icon('particles'))
        controlsCorner.replaceChildren(toggleButton)
        return
      }
      controlsCorner.replaceChildren(panelButton, panel)
      if (!controls) return
      panel.replaceChildren(...controls.items.map(renderControl))
      panelButton.setAttribute('aria-label', controls.title)
    },
    showError(message: string) {
      hint.textContent = ''
      overlay.replaceChildren(create('div', { class: 'surface notice', role: 'alert' }, message))
    },
  }
}
