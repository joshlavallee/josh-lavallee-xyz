// Takes the pictures shown when someone shares a page: node scripts/previews.mjs [address]
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const site = process.argv[2] ?? 'http://localhost:3000'
const folder = path.resolve(import.meta.dirname, '../public/previews')
const PAGES = [
  { id: 'home', address: '/', mode: 'dark' },
  { id: 'village', address: '/village', mode: 'light' },
  { id: 'fetch', address: '/fetch', mode: 'light' },
  { id: 'particlepeg', address: '/particlepeg?photo=2', mode: 'dark' },
  { id: 'space', address: '/lost-in-space', mode: 'dark' },
]

await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  for (const { id, address, mode } of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })
    await page.addInitScript((colorMode) => localStorage.setItem('theme-color-mode', colorMode), mode)
    await page.goto(site + address)
    await page.waitForTimeout(6000)
    // Buttons mean nothing in a picture.
    await page.addStyleTag({ content: '.hint, .route-title, .scoreboard, .village-keys, #app button, #app header { visibility: hidden !important }' })
    await page.waitForTimeout(200)
    const picture = await page.screenshot()
    await sharp(picture).resize(1200, 630).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(folder, `${id}.jpg`))
    await page.close()
  }
} finally {
  await browser.close()
}
