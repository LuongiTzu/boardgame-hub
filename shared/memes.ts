export const memeCatalog = Array.from({ length: 34 }, (_, index) => ({
  id: `meme-${index + 1}`, src: `/meme/meme (${index + 1}).jpg`, label: `Meme ${index + 1}`,
}));
const bingoAvatarNumbers = [1, 2, 4, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22, 24, 25, 30, 31, 32, 33];
export const bingoAvatars = bingoAvatarNumbers.map(number => memeCatalog[number - 1]);

export const MEME_DURATION = 7_000;
export const MEME_COOLDOWN = 10_000;
export type MemeEvent = { id: string; memeId: string; senderId: string; expiresAt: number; caption?: string };
export type MemeState = { enabled: boolean; events: MemeEvent[]; nextSendAt: Record<string, number> };
export function reactionMeme(seed: string) {
  let hash = 0; for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return memeCatalog[hash % memeCatalog.length].id;
}
export const morningImage = (deaths: number, victims?: string) => {
  if (deaths === 0) return '/art/roles/day.webp';
  if (victims) return memeCatalog.find(meme => meme.id === reactionMeme(`morning:${deaths}:${victims}`))!.src;
  return deaths === 1 ? '/meme/meme (5).jpg' : '/meme/meme (27).jpg';
};
