// Turns full-size source photos into the two files the site needs:
//   <name>.webp       640px greyscale, sampled into particles
//   <name>-full.webp  1920px, shown only when a visitor asks for the photo
// Usage: npm run assets -- <folder of source images>
import { readdir, mkdir } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const sourceFolder = process.argv[2]
if (!sourceFolder) {
  console.error('Usage: npm run assets -- <folder of source images>')
  process.exit(1)
}
const outputFolder = path.resolve(import.meta.dirname, '../public/photos')
await mkdir(outputFolder, { recursive: true })

const imageFiles = (await readdir(sourceFolder)).filter((fileName) => /\.(png|jpe?g|tiff?)$/i.test(fileName))
await Promise.all(
  imageFiles.map(async (fileName) => {
    const source = path.join(sourceFolder, fileName)
    const name = path.parse(fileName).name
    await sharp(source).resize({ width: 640 }).greyscale().webp({ quality: 72 }).toFile(path.join(outputFolder, `${name}.webp`))
    await sharp(source).resize({ width: 1920 }).webp({ quality: 78 }).toFile(path.join(outputFolder, `${name}-full.webp`))
  }),
)
console.log(`Prepared ${imageFiles.length} photos`)
