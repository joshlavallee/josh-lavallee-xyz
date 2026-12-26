import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { ROUTES } from './src/routes.ts'

/** Where the site will live. Link previews need full addresses. */
const SITE = 'https://joshlavallee.xyz'

/** Writes one HTML file per route, so static hosts such as S3 can serve every address directly. */
function routePages(): Plugin {
  return {
    name: 'route-pages',
    apply: 'build',
    async closeBundle() {
      const outputFolder = path.resolve(import.meta.dirname, 'dist')
      const template = await readFile(path.join(outputFolder, 'index.html'), 'utf8')
      for (const route of ROUTES) {
        // What LinkedIn, Slack and others show when someone shares the page.
        const preview = [
          ['og:type', 'website'], ['og:title', route.title], ['og:description', route.description], ['og:url', SITE + route.path],
          ['og:image', `${SITE}/previews/${route.id}.jpg`], ['og:image:width', '1200'], ['og:image:height', '630'],
        ].map(([property, content]) => `<meta property="${property}" content="${content}" />`).join('\n    ')
        const page = template
          .replace(/<title>.*?<\/title>/, `<title>${route.title}</title>`)
          .replace(/(<meta name="description" content=")[^"]*/, `$1${route.description}`)
          .replace('</title>', `</title>\n    ${preview}\n    <meta name="twitter:card" content="summary_large_image" />`)
        const folder = path.join(outputFolder, route.path)
        await mkdir(folder, { recursive: true })
        await writeFile(path.join(folder, 'index.html'), page)
      }
    },
  }
}

/**
 * The physics package carries its WebAssembly as text inside the script, which is a third larger and
 * has to be decoded before it can compile. Ship the real binary beside it instead.
 */
function physicsBinary(): Plugin {
  return {
    name: 'physics-binary',
    apply: 'build',
    async transform(code, id) {
      if (!id.endsWith('rapier3d-compat/dist/rapier.mjs')) return null
      const embedded = /\w+\.toByteArray\("[A-Za-z0-9+/=]{10000,}"\)\.buffer/
      if (!embedded.test(code)) this.error('The physics package no longer embeds its binary the way this build step expects.')
      const source = await readFile(path.join(path.dirname(id), 'rapier_wasm3d_bg.wasm'))
      const reference = this.emitFile({ type: 'asset', name: 'physics.wasm', source })
      return { code: code.replace(embedded, () => `new URL(import.meta.ROLLUP_FILE_URL_${reference}, import.meta.url)`), map: null }
    },
  }
}

export default defineConfig({
  plugins: [routePages(), physicsBinary()],
  server: { port: 3000 },
  build: { chunkSizeWarningLimit: 700 },
})
