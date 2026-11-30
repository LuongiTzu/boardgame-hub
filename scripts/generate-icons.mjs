import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
await mkdir(new URL('../public/icons/', import.meta.url), { recursive: true });
const svg = await readFile(new URL('../public/favicon.svg', import.meta.url));
await Promise.all([
  ...[192, 512].map(size => sharp(svg).resize(size, size).png().toFile(new URL(`../public/icons/icon-${size}.png`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'))),
  sharp(svg).resize(180, 180).png().toFile(new URL('../public/icons/apple-touch-icon.png', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')),
  sharp(svg).resize(350, 350).extend({ top: 81, bottom: 81, left: 81, right: 81, background: '#c5f277' }).png().toFile(new URL('../public/icons/maskable-512.png', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')),
]);
