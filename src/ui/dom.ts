type Attributes = Record<string, string | number | boolean | ((event: Event) => void) | undefined>

/** Tiny DOM builder: `on*` functions become listeners, everything else an attribute. */
export function create<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag, attributes: Attributes = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue
    if (typeof value === 'function') node.addEventListener(name.slice(2).toLowerCase(), value)
    else node.setAttribute(name, value === true ? '' : String(value))
  }
  node.append(...children)
  return node
}

/**
 * Returns a function that moves an element to a place on screen. Where the browser allows it, the same
 * few objects are reused on every call, so following something that moves every frame makes no garbage.
 */
export function mover(element: HTMLElement): (x: number, y: number) => void {
  if (!('attributeStyleMap' in element) || typeof CSSTranslate === 'undefined') {
    return (x, y) => { element.style.transform = `translate(${x}px, ${y}px)` }
  }
  const left = CSS.px(0)
  const top = CSS.px(0)
  const transform = new CSSTransformValue([new CSSTranslate(left, top)])
  return (x, y) => {
    left.value = x
    top.value = y
    element.attributeStyleMap.set('transform', transform)
  }
}

const ICON_PATHS = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  // A cog: the teeth are one dashed ring.
  settings: '<circle cx="12" cy="12" r="8.4" stroke-width="3" stroke-linecap="butt" stroke-dasharray="3.3 3.297" stroke-dashoffset="1.65"/><circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="2.3"/>',
  sliders: '<path d="M4 6h10m4 0h2M4 12h2m4 0h10M4 18h8m4 0h4"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>',
  // Motes drifting closer: pinpricks far off, large discs near by.
  particles: '<g fill="currentColor" stroke="none"><circle cx="14.6" cy="14.4" r="4.6"/><circle cx="6.6" cy="9.4" r="2.9"/><circle cx="14.2" cy="5" r="2"/><circle cx="6" cy="17.8" r="1.7"/><circle cx="20.4" cy="7.6" r="1.3"/><circle cx="8.4" cy="3.4" r="1"/><circle cx="2.4" cy="14" r="0.9"/><circle cx="10.4" cy="21.4" r="0.9"/><circle cx="21.4" cy="19.6" r="1"/></g>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5m0 15V22M4.9 4.9l1.8 1.8m10.6 10.6 1.8 1.8M2 12h2.5m15 0H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  moon: '<path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2z" stroke-linejoin="round"/>',
}

export function icon(name: keyof typeof ICON_PATHS) {
  const wrapper = create('span', { class: 'icon', 'aria-hidden': 'true' })
  wrapper.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${ICON_PATHS[name]}</svg>`
  return wrapper
}
