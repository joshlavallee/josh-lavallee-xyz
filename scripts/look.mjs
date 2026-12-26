// Opens scenes in Chrome, saves screenshots and reports console errors and frame rate.
// Usage: node scripts/look.mjs <output folder> [paths, comma separated] [WxH] [base address]
import path from 'node:path'
import { chromium } from 'playwright-core'

const [outputFolder = '.', paths = '/,/fetch,/particlepeg,/lost-in-space', size = '1440x810', base = 'http://localhost:3000'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  for (const address of paths.split(',')) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, isMobile: width < 600 })
    const problems = []
    page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text().slice(0, 600)) })
    page.on('pageerror', (error) => problems.push(String(error.stack).slice(0, 600)))
    await page.goto(base + address)
    await page.waitForTimeout(3500)
    await page.mouse.move(width * 0.45, height * 0.5)
    await page.mouse.move(width * 0.6, height * 0.55, { steps: 15 })
    const framesPerSecond = await page.evaluate(() => new Promise((resolve) => {
      let frames = 0
      const start = performance.now()
      const count = () => { frames += 1; if (performance.now() - start < 1500) requestAnimationFrame(count); else resolve(Math.round((frames * 1000) / (performance.now() - start))) }
      requestAnimationFrame(count)
    }))
    const name = `${address.replace(/\W+/g, '_') || '_'}-${width}.png`
    await page.screenshot({ path: path.join(outputFolder, name) })
    const stats = await page.evaluate(() => window.engine?.stats)
    console.log(address, `${framesPerSecond} fps`, JSON.stringify(stats), problems.length ? problems : 'no console problems')
    await page.close()
  }
} finally {
  await browser.close()
}
