import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

// Keep full-resolution originals; halve atlas cells for small, high-DPI name tiles.
const assets = [
  ['fog', 'textures'], ['smoke', 'textures'], ['flare', 'textures'],
  ['light_shield_01', 'kanaworks'], ['dark_aura_01', 'kanaworks'],
];
for (const [name, group] of assets) {
  await mkdir(`public/art/effects/${group}`, { recursive: true });
  const input = sharp(`assets/source/realistic-vfx/${name}.png`);
  const metadata = await input.metadata();
  if (group === 'kanaworks') input.resize({ width: metadata.width / 2 });
  const info = await input.webp({ lossless: true, effort: 6 }).toFile(`public/art/effects/${group}/${name}.webp`);
  console.log(`${name}: ${info.width}x${info.height}, ${info.size} bytes`);
}
