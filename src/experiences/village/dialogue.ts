import { preferences } from '../../core/preferences'
import { create } from '../../ui/dom'
import { linkFor } from './journal'
import type { Sign } from './profile'

const LETTERS_PER_SECOND = 62

/** The box a sign speaks through: one thought at a time, typed out. */
export function createDialogue(onTurn: () => void, onClose: () => void) {
  const title = create('h2')
  // The typed copy is for the eye. Screen readers get each page whole.
  const typed = create('p', { 'aria-hidden': 'true' })
  const spoken = create('p', { class: 'village-spoken', 'aria-live': 'polite' })
  const links = create('div', { class: 'village-actions' })
  const counter = create('span', { class: 'village-counter' })
  const nextButton = create('button', { class: 'button', type: 'button', onclick: () => next() })
  const box = create('section', { class: 'village-dialogue', role: 'group', 'aria-label': 'Sign', hidden: true }, title, typed, spoken, create('footer', {}, counter, links, nextButton))
  let sign: Sign | null = null
  let page = 0
  let letters = 0

  const showPage = () => {
    if (!sign) return
    const text = sign.pages[page]
    const isLast = page === sign.pages.length - 1
    letters = preferences.reducedMotion ? text.length : 0
    typed.textContent = text.slice(0, letters)
    spoken.textContent = text
    counter.textContent = sign.pages.length > 1 ? `${page + 1} / ${sign.pages.length}` : ''
    nextButton.textContent = isLast ? 'Close' : 'Next'
    links.replaceChildren(...(isLast && sign.link ? [linkFor(sign.link)] : []))
  }
  const close = () => {
    if (!sign) return
    sign = null
    box.hidden = true
    ;(document.activeElement as HTMLElement | null)?.blur()
    onClose()
  }
  const next = () => {
    if (!sign) return
    if (letters < sign.pages[page].length) { letters = sign.pages[page].length; typed.textContent = sign.pages[page]; return }
    if (page === sign.pages.length - 1) { close(); return }
    page += 1
    showPage()
    onTurn()
  }
  box.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'e') { event.stopPropagation(); if (!event.repeat) next() }
  })

  return {
    box, next, close,
    get sign() { return sign },
    open(opened: Sign) {
      sign = opened
      page = 0
      title.replaceChildren(opened.title, create('small', {}, opened.caption))
      box.hidden = false
      showPage()
      nextButton.focus({ preventScroll: true })
    },
    update(delta: number) {
      if (!sign || letters >= sign.pages[page].length) return
      letters = Math.min(sign.pages[page].length, letters + delta * LETTERS_PER_SECOND)
      typed.textContent = sign.pages[page].slice(0, Math.floor(letters))
    },
  }
}
