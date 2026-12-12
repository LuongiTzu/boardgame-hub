import { random, shuffle } from '../../shared/arena-games';
import { allRoles, roleLabel } from '../../shared/games/werewolf-moderator';

export const tileUrl = '/art/arena-role-tiles.webp?v=2';
export const tileSize = 96;
export const singleRoles = [...allRoles].sort();
export const tileNames = [...singleRoles.map(role => roleLabel[role]), 'Thợ săn và Phù thủy', 'Sói và Dân làng'];

export function roleFaces(seed: number, count: number) {
  const singles = shuffle(singleRoles.map((_, i) => i), random(seed));
  return count <= singles.length ? singles.slice(0, count) : [...singles, singles.length, singles.length + 1];
}

let pending: Promise<HTMLImageElement> | undefined;
export function loadRoleTiles() {
  if (!pending) {
    const img = new Image();
    img.src = tileUrl;
    pending = img.decode().then(() => img).catch(error => {
      pending = undefined;
      throw error;
    });
  }
  return pending;
}
