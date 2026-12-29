/**
 * Build the link-share picture, the app icons and the small board picture from the game's own art.
 *
 *   npx tsx scripts/make-share-images.ts
 *
 * Writes public/share.jpg, public/icon-192.png, public/icon-512.png, src/app/icon.png,
 * src/app/apple-icon.png and public/board/island-preview.jpg.
 */
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '..');
const data = (file: string, type: string) => `data:${type};base64,${readFileSync(resolve(root, file)).toString('base64')}`;
const art = (name: string) => data(`public/art/${name}.png`, 'image/png');
const font = data('node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2', 'font/woff2');
const base = `<style>@font-face{font-family:Fredoka;src:url(${font});font-weight:300 700}*{margin:0;box-sizing:border-box}body{font-family:Fredoka;overflow:hidden}</style>`;

const share = `${base}<style>
body{width:1200px;height:630px;position:relative;background:url(${data('public/board/island.jpg', 'image/jpeg')}) 50% 38%/1200px auto}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgb(12 24 60/.12) 30%,rgb(12 24 60/.9) 78%)}
.cast{position:absolute;right:44px;bottom:36px;display:flex;align-items:flex-end;}
.cast img{height:215px;margin-left:-14px;filter:drop-shadow(0 6px 10px rgb(0 0 0/.5))}
.text{position:absolute;left:52px;bottom:46px;color:#fff}
h1{font-size:74px;line-height:1;font-weight:700}h1 b{color:#ffd35c}
p{font-size:31px;line-height:1.2;margin-top:14px;font-weight:500}
</style><div class="shade"></div><div class="text"><h1>Kingdom of<br><b>Four Gems</b></h1><p>Free online board game<br>for 2–4 players</p></div>
<div class="cast">${['red-king', 'blue-queen', 'purple-witch', 'green-knight'].map((n) => `<img src="${art(n)}">`).join('')}</div>`;

/** One cut gem as flat facets, so the icon still reads at 16 px. */
const gem = (x: number, y: number, light: string, mid: string, dark: string) =>
  `<g transform="translate(${x} ${y})"><path d="M0-94 88 0 0 94-88 0Z" fill="${mid}"/><path d="M0-94 0 0-88 0Z" fill="${light}"/><path d="M0 94 0 0 88 0Z" fill="${dark}"/></g>`;
const icon = `${base}<svg width="512" height="512" viewBox="0 0 512 512" style="display:block"><rect width="512" height="512" fill="#1d2a5e"/>${gem(256, 132, '#ff8a7a', '#e0322d', '#a51522')}${gem(132, 256, '#8fd0ff', '#2b86e0', '#1a55a8')}${gem(380, 256, '#8ff0b4', '#23a463', '#127040')}${gem(256, 380, '#ffffff', '#cfe4ff', '#93b4e6')}</svg>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const shoot = async (html: string, width: number, height: number) => {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot();
  await page.close();
  return png;
};

await sharp(await shoot(share, 1200, 630)).jpeg({ quality: 82, mozjpeg: true }).toFile(resolve(root, 'public/share.jpg'));
const iconPng = await shoot(icon, 512, 512);
for (const [file, size] of [['public/icon-512.png', 512], ['public/icon-192.png', 192], ['src/app/icon.png', 96], ['src/app/apple-icon.png', 180]] as const)
  await sharp(iconPng).resize(size, size).png({ palette: true }).toFile(resolve(root, file));
await sharp(resolve(root, 'public/board/island.jpg')).resize(960).jpeg({ quality: 76, mozjpeg: true }).toFile(resolve(root, 'public/board/island-preview.jpg'));
await browser.close();
