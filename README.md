# josh-lavallee-xyz

A playground of real-time graphics, written directly in three.js. This is a rebuild of the React Three Fiber version, with the same addresses.

```sh
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests
npm run typecheck
npm run lint
npm run build      # static files in dist/
npm run preview    # serve the build
```

## The scenes

| Address | What it is |
|---|---|
| `/` | A sea you can stir, under northern lights or a dawn sky. The things floating on it open the other scenes. `?palette=` picks one of `aurora`, `ocean`, `ember`, `noir`. |
| `/village` | Winnie's Woods: a forest village that tells Josh's career. Walk with WASD, the arrow keys, a gamepad, a touch stick, or by tapping where to go. E reads signs, F throws the ball, Space jumps, Q plays the flute, J opens a journal with everything as plain text. `?at=` goes straight to a place or sign, such as `?at=lodge` or `?at=rrc`. |
| `/fetch` | Drag back to throw a ball, frisbee or stick, and Winnie brings it back. Score by throwing through the hoop, or knock down the crates. Tap the ground to whistle. Sounds can be turned off in the controls. Hold Space to charge a throw, left and right arrows to aim, WASD to run Winnie. `?biome=` picks one of `meadow`, `prairie`, `twilight`, `cherry`, `volcanic`. |
| `/particlepeg` | Winnipeg landmarks drawn as a grid of dots, bigger where the photo is brighter. Sweep across them and they burst out along your stroke, then settle; click, swipe or use the arrow keys for the next landmark. `?photo=0` to `7` picks one. |
| `/lost-in-space` | An astronaut floats on a tether beside a dark, faceted ship, in front of a planet of glowing green gas. Grab the astronaut and throw them: the tether pulls taut and swings them back, and the hull stops them. Arrow keys or WASD fire the thrusters. Controls push the astronaut off, reel them in, and switch to infrared, where the ship turns red and thousands of glowing particles bloom out of the planet and drift slowly past, from pinpricks in the distance to large soft discs close by. |

## How it is put together

- `src/core/`: the parts every scene shares. One renderer and one loop, input, saved settings, physics and model loading, and resolution that adapts to the device.
- `src/experiences/`: one folder per scene. Each is downloaded only when opened, and frees its memory when left.
- `src/ui/`: menu, settings and controls, in plain DOM.
- `src/routes.ts`: addresses, titles and hints.

To add a scene, write an `ExperienceFactory` (see `src/core/experience.ts`) and add it to `src/routes.ts` and `src/main.ts`.

## The village

Everything is in `src/experiences/village/`.

| To change | Edit |
|---|---|
| What signs, skills and links say | `profile.ts` |
| Where houses, paths and the pond are | `layout.ts` |
| How Winnie behaves | `companion.ts` |
| The lie of the land: hills, paths and their heights, bridges, where places stand | `layout.ts` |
| How each sign looks | `sign-designs.ts`, `sign-links.ts`, `sign-plaques.ts`, with sizes in `sign-sizes.ts` |
| How the village looks | `scenery.ts`, `ground.ts`, `places.ts`, `bridges.ts`, `water.ts`, `pond.ts` |
| Walking, and finding a way round banks after a tap | `walker.ts`, `route.ts` |

The Facebook sign has no address yet. Add a `link` to it in `profile.ts`.

### Bringing in Blender models

Josh, Winnie and the houses are built from code for now. Each has a slot in `MODELS`, at the top of `characters.ts`:

1. In Blender, stand the model on the ground at the origin. In the exported file it should face +Z, which is -Y in Blender.
2. For Josh and Winnie, name the animations `Idle`, `Walk`, `Run`, `Jump`, `Throw`, `Cheer`, `Pet`, `Read`, `Flute` and `Sit`. Only `Idle` and `Walk` are needed to start: anything missing falls back to `Idle`. Movement comes from the game, so animate in place.
3. Add an empty called `Grip` where the ball is held: Josh's right hand, Winnie's mouth.
4. Export as glTF Binary (.glb) into `public/models/`.
5. Name the file in `MODELS`, for example `winnie: { file: 'Winnie', height: 0.95 }`. The height is in metres, to the top of the head.

Houses and the Great Tree work the same way under `places`, without animations, and with the door facing +Z.

## Adding a photo

Put the original in a folder, run `npm run assets` (see the top of `scripts/prepare-photos.mjs`), then list the photo in `src/experiences/particlepeg/photos.ts`.

## Checking it in a browser

With the dev server running and Chrome installed:

```sh
node scripts/look.mjs <output folder>          # screenshots, frame rate and console problems
node scripts/play.mjs <output folder> Frisbee  # throws a toy and waits for the dog
node scripts/village.mjs <output folder>       # visits every part of the village
node scripts/previews.mjs                      # retakes the pictures shown when a page is shared
```

## Hosting

`dist/` is a static site with a page for each address. Every push to `main` builds it, copies it to S3 and clears the CloudFront cache (`.github/workflows/main.yml`). Serve `.wasm` files as `application/wasm` and compress them: the physics engine, used by Fetch, is by far the largest download.
