import './village.css'
import { create } from '../../ui/dom'
import { PLACES, type PlaceId } from './layout'
import { SIGNS, SKILLS, type SignLink } from './profile'

export function linkFor({ label, address }: SignLink) {
  return address.startsWith('/')
    ? create('a', { class: 'button', href: address, 'data-route': 'link' }, label)
    : create('a', { class: 'button', href: address, target: '_blank', rel: 'noreferrer' }, `${label} ↗`)
}

/** Newest work first, the way a résumé reads. */
const ORDER: readonly PlaceId[] = ['home', 'tree', 'lodge', 'shop', 'school', 'studio', 'plaza', 'workshop']
const NOT_PROFILE = new Set(['welcome', 'tunes'])

/** Everything on the signs as an ordinary document, for reading without walking. */
export function createProfileSections(visit?: (signId: string) => void) {
  const sections = ORDER.map((placeId) => {
    const place = PLACES.find((candidate) => candidate.id === placeId)!
    const signs = SIGNS.filter((sign) => sign.place === placeId && !NOT_PROFILE.has(sign.id)).reverse()
    if (placeId === 'home') signs.reverse()
    return create('section', {}, create('h3', {}, place.name), ...signs.map((sign) => create('article', {},
      create('h4', {}, sign.title, create('small', {}, sign.caption)),
      ...(sign.pages.length > 1 ? [create('ul', {}, ...sign.pages.map((page) => create('li', {}, page)))] : [create('p', {}, sign.pages[0])]),
      create('div', { class: 'village-actions' },
        ...(sign.link ? [linkFor(sign.link)] : []),
        ...(visit ? [create('button', { class: 'button', type: 'button', 'aria-label': `Go to the ${sign.title} sign, ${sign.caption}`, onclick: () => visit(sign.id) }, 'Go there')] : [])))))
  })
  sections.splice(1, 0, create('section', {}, create('h3', {}, 'Skills'), create('p', {}, SKILLS.map((skill) => skill.name).join(', '))))
  return sections
}

export function createPlainProfile() {
  return create('div', { class: 'village-plain surface' }, create('h2', {}, 'Josh Lavallee'), ...createProfileSections())
}

export function createJournal(options: { visit(signId: string): void; onClose(): void }) {
  const progress = create('p', { class: 'village-progress' })
  const closeButton = create('button', { class: 'button', type: 'button', onclick: () => dialog.close() }, 'Close')
  const dialog = create('dialog', { class: 'village-journal surface', 'aria-labelledby': 'journal-title', onclose: () => options.onClose() },
    create('header', {}, create('h2', { id: 'journal-title' }, 'Journal'), closeButton),
    progress,
    ...createProfileSections((signId) => { dialog.close(); options.visit(signId) }))
  return {
    dialog,
    get isOpen() { return dialog.open },
    open(readCount: number, foundNames: readonly string[]) {
      progress.textContent = `${readCount} of ${SIGNS.length} signs read. ${foundNames.length} of ${SKILLS.length} skills found${foundNames.length ? `: ${foundNames.join(', ')}` : ''}.`
      dialog.showModal()
      dialog.scrollTop = 0
    },
  }
}
