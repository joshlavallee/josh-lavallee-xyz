/** Three colours each: the foot, the middle and the top of the aurora. The water, the glow and the daylight take their tints from them. */
export const PALETTES = {
  aurora: { label: 'Aurora', colors: ['#21e0d4', '#8c3dc7', '#ff3399'] },
  ocean: { label: 'Ocean', colors: ['#19b3c9', '#2a62e0', '#7df0cf'] },
  ember: { label: 'Ember', colors: ['#ff8a1f', '#d42a1c', '#ffd933'] },
  noir: { label: 'Noir', colors: ['#8f8f9c', '#5a5a66', '#e6e6f0'] },
} as const
export type PaletteId = keyof typeof PALETTES
