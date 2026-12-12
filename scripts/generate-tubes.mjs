import { writeFileSync } from 'node:fs';
import { random, sizes } from '../shared/arena-games.ts';
import { tubeSolution, tubeMoveLowerBound } from './arena-players.mjs';

const bankSize = 32;
const bands = [[12, 19], [20, 26], [27, 45]];
const rand = random(0x72309ea1);

function candidate(colors) {
  const layers = Array.from({ length: colors * 4 }, (_, i) => Math.floor(i / 4));
  for (let i = layers.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [layers[i], layers[j]] = [layers[j], layers[i]];
  }
  return Array.from({ length: colors }, (_, i) => layers.slice(i * 4, i * 4 + 4));
}

const bank = sizes.tubes.map((colors, level) => {
  const layouts = new Set();
  const [min, max] = bands[level];
  for (let attempt = 0; attempt < 100000 && layouts.size < bankSize; attempt++) {
    const stacks = candidate(colors);
    if (stacks.some(stack => new Set(stack).size < (level === 0 ? 2 : 3))) continue;
    const board = [...stacks, [], []];
    if (tubeMoveLowerBound(board) < min) continue;
    const path = tubeSolution(board, level === 2 ? colors : undefined, max, 500);
    if (path) layouts.add(stacks.map(t => t.join('')).join(' '));
  }
  if (layouts.size !== bankSize) throw Error('Could not fill level ' + level);
  return [...layouts];
});

writeFileSync(new URL('../shared/tube-layouts.json', import.meta.url), JSON.stringify(bank, null, 2) + '\n');
