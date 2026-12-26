// Plays Fetch in Chrome: throws every toy and waits for the dog to bring it back.
// Usage: node scripts/play.mjs <output folder> [toy] [light|dark] [WxH] [base address]
import path from 'node:path'
import { chromium } from 'playwright-core'

const [outputFolder = '.', toy = 'Ball', mode = 'light', size = '1440x810', base = 'http://localhost:3000'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width, height } })
  const problems = []
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text().slice(0, 400)) })
  page.on('pageerror', (error) => problems.push(String(error.stack).slice(0, 400)))
  await page.addInitScript((colorMode) => localStorage.setItem('theme-color-mode', colorMode), mode)
  await page.goto(`${base}/fetch`)
  await page.getByText('Fetched').waitFor()
  await page.waitForTimeout(1200)
  if (toy !== 'Ball') {
    await page.getByRole('button', { name: 'Fetch controls' }).click()
    await page.getByRole('button', { name: toy, exact: true }).click()
    await page.keyboard.press('Escape')
  }
  const fetched = () => page.locator('.scoreboard dd').first().innerText()
  const shoot = (name) => page.screenshot({ path: path.join(outputFolder, `play-${toy}-${mode}-${name}.png`) })
  await page.mouse.move(width * 0.5, height * 0.45)
  await page.mouse.down()
  await page.mouse.move(width * 0.52, height * 0.72, { steps: 8 })
  await page.waitForTimeout(200)
  await shoot('1-aim')
  await page.mouse.up()
  const start = Date.now()
  await page.waitForTimeout(1100)
  await shoot('2-chase')
  await page.waitForTimeout(1600)
  await shoot('3-later')
  while ((await fetched()) === '0' && Date.now() - start < 25000) await page.waitForTimeout(100)
  const seconds = ((Date.now() - start) / 1000).toFixed(1)
  await page.waitForTimeout(500)
  await shoot('4-back')
  const score = await page.locator('.scoreboard').innerText()
  console.log(toy, mode, (await fetched()) === '0' ? 'NOT RETURNED' : `returned in ${seconds}s`, score.replace(/\s+/g, ' '), problems.length ? problems : 'no console problems')
} finally {
  await browser.close()
}
