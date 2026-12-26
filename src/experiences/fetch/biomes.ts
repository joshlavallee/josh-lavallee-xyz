export type BiomeId = 'meadow' | 'prairie' | 'twilight' | 'cherry' | 'volcanic'

/** Small things carried on the air: seeds, chaff, spores, petals or embers. */
export interface Weather {
  colorA: string
  colorB: string
  /** Metres per second: x, y (negative falls), z. */
  drift: readonly [number, number, number]
  /** How far each one wanders off its path, in metres. */
  sway: number
  /** Point size in metres. */
  size: number
  /** Share of the particles in use, 0 to 1. */
  amount: number
  /** 0 is a matte fleck, 1 is a light. */
  glow: number
  /** 0 is round, 1 is a tumbling petal. */
  petal: number
}

export interface Biome {
  id: BiomeId
  name: string
  // Grass and ground
  base: string
  tip: string
  flowerA: string
  flowerB: string
  ground: string
  dirt: string
  grassHeight: number
  flowers: number
  /** Share of flowers that take the first colour. */
  flowerSplit: number
  /** 0 is a small bloom at the tip, 1 is a long seed head. */
  head: number
  /** How much colour and height vary from patch to patch. */
  patch: number
  glow: number
  wind: number
  // Sky, by day and by night
  hazeDay: string
  hazeNight: string
  zenithDay: string
  zenithNight: string
  cloud: number
  cloudDay: string
  cloudNight: string
  aurora: number
  // Light
  sun: readonly [number, number, number]
  sunColor: string
  sunGlow: string
  skyLight: string
  /** How bright the thrower's lamp is by day, for biomes that are dim even then. It is always lit at night. */
  lamp: number
  fog: readonly [number, number]
  // Far hills: nearest first
  ridges: readonly [number, number, number]
  /** 0 is rolling, 1 is jagged. */
  jagged: number
  ridgeDay: string
  ridgeNight: string
  peak: { height: number; width: number; crater: number; cap: string; capNight: string; capLine: number } | null
  /** Colour of the light behind the far peak, or null. */
  ember: string | null
  weather: Weather
  butterflies: number
}

export const BIOMES: readonly Biome[] = [
  {
    id: 'meadow', name: 'Enchanted Meadow',
    base: '#2a6a1c', tip: '#8fd44e', flowerA: '#c07af0', flowerB: '#fff6c8', ground: '#35561f', dirt: '#8a6a42',
    grassHeight: 0.8, flowers: 0.1, flowerSplit: 0.5, head: 0, patch: 0.7, glow: 0.5, wind: 1,
    hazeDay: '#cfe6f5', hazeNight: '#16234a', zenithDay: '#1f6fd6', zenithNight: '#040a22', cloud: 0.46, cloudDay: '#ffffff', cloudNight: '#33406e', aurora: 0,
    sun: [-0.62, 0.55, 0.3], sunColor: '#fff0cf', sunGlow: '#ffd9a0', skyLight: '#bcdcff', lamp: 0, fog: [26, 105],
    ridges: [15, 22, 31], jagged: 0.1, ridgeDay: '#3f7a48', ridgeNight: '#0d1c33', peak: null, ember: null,
    weather: { colorA: '#ffffff', colorB: '#fff3c4', drift: [0.55, 0.06, 0.2], sway: 0.6, size: 0.04, amount: 0.22, glow: 0.3, petal: 0 },
    butterflies: 9,
  },
  {
    id: 'prairie', name: 'Golden Prairie',
    base: '#7a6a1c', tip: '#ecd27a', flowerA: '#f2cf63', flowerB: '#e0472e', ground: '#6d5c24', dirt: '#a8854c',
    grassHeight: 1.05, flowers: 0.34, flowerSplit: 0.96, head: 1, patch: 0.5, glow: 0, wind: 1.4,
    hazeDay: '#ffecc0', hazeNight: '#1c1f3f', zenithDay: '#2f7fe8', zenithNight: '#05081d', cloud: 0.36, cloudDay: '#fff1d8', cloudNight: '#2b3157', aurora: 0.55,
    sun: [-0.72, 0.3, -0.62], sunColor: '#ffd08f', sunGlow: '#ffb45c', skyLight: '#ffe9c2', lamp: 0, fog: [34, 135],
    ridges: [13.5, 16, 19], jagged: 0, ridgeDay: '#b09a52', ridgeNight: '#131a36', peak: null, ember: null,
    weather: { colorA: '#e8c66a', colorB: '#f6e2a0', drift: [2.6, -0.1, 0.9], sway: 0.35, size: 0.045, amount: 0.3, glow: 0, petal: 1 },
    butterflies: 5,
  },
  {
    id: 'twilight', name: 'Twilight Grove',
    base: '#12493a', tip: '#3fc79a', flowerA: '#34f0ff', flowerB: '#f05cff', ground: '#173b30', dirt: '#3d4a52',
    grassHeight: 0.9, flowers: 0.09, flowerSplit: 0.5, head: 0, patch: 0.8, glow: 1, wind: 0.7,
    hazeDay: '#f0a58f', hazeNight: '#0c2b38', zenithDay: '#2a2f7a', zenithNight: '#03081a', cloud: 0.4, cloudDay: '#ff9c8a', cloudNight: '#1d3552', aurora: 1,
    sun: [-0.3, 0.2, -0.93], sunColor: '#ffb58c', sunGlow: '#ff8a5c', skyLight: '#9aa3ff', lamp: 0.45, fog: [18, 78],
    ridges: [17, 25, 36], jagged: 0.75, ridgeDay: '#2c3a66', ridgeNight: '#081a2a', peak: null, ember: null,
    weather: { colorA: '#2fd8f0', colorB: '#e060f0', drift: [0.1, 0.22, 0.05], sway: 0.9, size: 0.07, amount: 0.45, glow: 1, petal: 0 },
    butterflies: 4,
  },
  {
    id: 'cherry', name: 'Cherry Blossom',
    base: '#2f6a2a', tip: '#a8d672', flowerA: '#ff7ab8', flowerB: '#fff2f6', ground: '#47602f', dirt: '#8f7a5c',
    grassHeight: 0.62, flowers: 0.17, flowerSplit: 0.55, head: 0, patch: 0.5, glow: 0.6, wind: 0.8,
    hazeDay: '#ffdcea', hazeNight: '#241634', zenithDay: '#3f8ae6', zenithNight: '#090720', cloud: 0.34, cloudDay: '#fff4f8', cloudNight: '#3c3460', aurora: 0,
    sun: [0.62, 0.5, 0.28], sunColor: '#fff0e2', sunGlow: '#ffc7d6', skyLight: '#d8e4ff', lamp: 0, fog: [26, 100],
    ridges: [14, 19, 24], jagged: 0.2, ridgeDay: '#4a6fa0', ridgeNight: '#141230', peak: { height: 47, width: 0.2, crater: 0.06, cap: '#ffffff', capNight: '#8d9ad6', capLine: 35 }, ember: null,
    weather: { colorA: '#ff6fae', colorB: '#ffb7d3', drift: [0.7, -0.75, 0.3], sway: 0.8, size: 0.085, amount: 1, glow: 0.15, petal: 1 },
    butterflies: 8,
  },
  {
    id: 'volcanic', name: 'Volcanic Ashlands',
    base: '#2a1a16', tip: '#b8451c', flowerA: '#ff5a1c', flowerB: '#ffd23e', ground: '#2b2220', dirt: '#100d0d',
    grassHeight: 0.55, flowers: 0.07, flowerSplit: 0.5, head: 0, patch: 0.6, glow: 0.9, wind: 0.5,
    hazeDay: '#e8a271', hazeNight: '#3b1408', zenithDay: '#4d4a5c', zenithNight: '#0a0406', cloud: 0.66, cloudDay: '#5c4a48', cloudNight: '#2a100b', aurora: 0,
    sun: [-0.5, 0.34, -0.72], sunColor: '#ffb07c', sunGlow: '#ff7a3c', skyLight: '#d9b9a8', lamp: 0.3, fog: [20, 88],
    ridges: [15, 21, 26], jagged: 0.9, ridgeDay: '#4a3b3c', ridgeNight: '#160a0a', peak: { height: 45, width: 0.22, crater: 0.3, cap: '#ff6a1c', capNight: '#ff7a24', capLine: 34.5 }, ember: '#ff5a1c',
    weather: { colorA: '#ff7a24', colorB: '#ffd23e', drift: [0.3, 0.85, 0.1], sway: 0.7, size: 0.05, amount: 0.75, glow: 1, petal: 0 },
    butterflies: 0,
  },
]
