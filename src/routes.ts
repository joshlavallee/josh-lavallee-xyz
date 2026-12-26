export type RouteId = 'home' | 'village' | 'fetch' | 'particlepeg' | 'space'

export interface RouteDefinition {
  id: RouteId
  path: string
  label: string
  title: string
  description: string
  hint: string
  /** Added to the hint for visitors with a keyboard. */
  keyboardHint?: string
}

/** Same addresses as the original site, so existing links keep working. */
export const ROUTES: readonly RouteDefinition[] = [
  {
    id: 'home', path: '/', label: 'Home', title: 'Josh Lavallee XYZ',
    description: 'Real-time graphics experiments by Josh Lavallee.',
    hint: 'Move to stir the surface. Press to drop a wave.',
  },
  {
    id: 'village', path: '/village', label: 'Winnie’s Woods', title: 'Winnie’s Woods · Josh Lavallee XYZ',
    description: 'Walk a forest village with Josh Lavallee and his dog Winnie. Every house is a chapter of his career.',
    hint: 'Walk up to a sign and read it. Throw the ball for Winnie.',
  },
  {
    id: 'fetch', path: '/fetch', label: 'Fetch', title: 'Fetch · Josh Lavallee XYZ',
    description: 'Throw a ball, frisbee or stick for Winnie, a goldendoodle who never gets tired.',
    hint: 'Drag back and let go to throw. Aim for the hoop, or tap the ground to whistle.',
  },
  {
    id: 'particlepeg', path: '/particlepeg', label: 'Particle Peg', title: 'Particle Peg · Josh Lavallee XYZ',
    description: 'Winnipeg landmarks built from thousands of particles.',
    hint: 'Sweep across the dots to scatter them. Click for the next landmark.',
  },
  {
    id: 'space', path: '/lost-in-space', label: 'Lost in Space', title: 'Lost in Space · Josh Lavallee XYZ',
    description: 'An astronaut tethered to a dark ship, above a planet of glowing green gas.',
    hint: 'Grab the astronaut and throw them. The tether swings them back.',
    keyboardHint: 'Arrow keys or WASD fire the thrusters.',
  },
]

export function routeForPath(path: string): RouteDefinition {
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path
  return ROUTES.find((route) => route.path === normalized) ?? ROUTES[0]
}
