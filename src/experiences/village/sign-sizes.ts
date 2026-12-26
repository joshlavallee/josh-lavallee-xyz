/**
 * How much room each sign takes, in metres. Kept free of rendering so the map and its tests can ask.
 * `top` is the highest point above the ground, `middle` the height of the lettering, and `footprint`
 * the radius nobody can walk into.
 */
interface SignSize { top: number; middle: number; footprint: number }

const PLAIN: SignSize = { top: 1.95, middle: 1.32, footprint: 0.6 }

const SIZES: Readonly<Record<string, SignSize>> = {
  welcome: { top: 2.88, middle: 1.62, footprint: 1.1 },
  about: { top: 2.2, middle: 1.2, footprint: 0.85 },
  winnie: { top: 1.5, middle: 0.86, footprint: 0.75 },
  yoshigrams: { top: 2.72, middle: 1.33, footprint: 0.85 },
  'yoshigrams-partners': { top: 2.4, middle: 1.35, footprint: 1.1 },
  rrc: { top: 2.2, middle: 1.42, footprint: 1 },
  'bold-coop': { top: 1.42, middle: 0.82, footprint: 0.95 },
  bold: { top: 2.9, middle: 1.9, footprint: 0.95 },
  'skip-junior': { top: 1.4, middle: 0.98, footprint: 0.5 },
  'skip-intermediate': { top: 2, middle: 1.3, footprint: 0.8 },
  'skip-senior': { top: 2.62, middle: 1.58, footprint: 1.05 },
  'skip-lead': { top: 3.55, middle: 1.6, footprint: 1.1 },
  tunes: { top: 2.15, middle: 1.15, footprint: 1.1 },
  linkedin: { top: 2.62, middle: 1.4, footprint: 1 },
  instagram: { top: 2.8, middle: 1.02, footprint: 0.85 },
  github: { top: 2.7, middle: 1.25, footprint: 0.75 },
  facebook: { top: 2, middle: 1.4, footprint: 1.1 },
  'play-fetch': { top: 2.15, middle: 1.5, footprint: 0.65 },
  'play-peg': { top: 2.4, middle: 1.3, footprint: 0.9 },
  'play-space': { top: 2.6, middle: 1.55, footprint: 0.95 },
}

const sizeOf = (signId: string) => SIZES[signId] ?? PLAIN

/** Height above the ground of the top of a sign, where its gem hovers. */
export const signTop = (signId: string) => sizeOf(signId).top
/** Height above the ground of the middle of a sign's lettering. */
export const signMiddle = (signId: string) => sizeOf(signId).middle
/** How close anyone can walk to the middle of a sign. */
export const signFootprint = (signId: string) => sizeOf(signId).footprint
