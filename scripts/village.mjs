// Visits parts of the village in Chrome and saves screenshots, frame rate and console problems.
// Usage: node scripts/village.mjs <output folder> [places or signs, comma separated] [light|dark] [WxH] [base address]
import path from 'node:path'
import { chromium } from 'playwright-core'

const [outputFolder = '.', stops = 'title,gate,plaza,studio,school,shop,lodge,tree,workshop,home', mode = 'light', size = '1440x810', base = 'http://localhost:3000'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, isMobile: width < 600 })
  const problems = []
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text().slice(0, 700)) })
  page.on('pageerror', (error) => problems.push(String(error.stack).slice(0, 500)))
  await page.addInitScript((colorMode) => localStorage.setItem('theme-color-mode', colorMode), mode)
  for (const stop of stops.split(',')) {
    await page.goto(`${base}/village/${stop === 'title' ? '' : `?at=${stop}`}`)
    await page.locator(stop === 'title' ? '.village-title' : '.village-map').waitFor()
    await page.waitForTimeout(1500)
    const framesPerSecond = await page.evaluate(() => new Promise((resolve) => {
      let frames = 0
      const start = performance.now()
      const count = () => { frames += 1; if (performance.now() - start < 1000) requestAnimationFrame(count); else resolve(Math.round((frames * 1000) / (performance.now() - start))) }
      requestAnimationFrame(count)
    }))
    await page.screenshot({ path: path.join(outputFolder, `village-${stop}-${mode}-${width}.png`) })
    console.log(stop, `${framesPerSecond} fps`, JSON.stringify(await page.evaluate(() => window.engine?.stats)))
  }
  console.log(problems.length ? [...new Set(problems)] : 'no console problems')
} finally {
  await browser.close()
}
