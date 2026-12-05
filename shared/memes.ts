export const memeCatalog = Array.from({ length: 34 }, (_, index) => ({
  id: `meme-${index + 1}`, src: `/meme/meme (${index + 1}).jpg`, label: `Meme ${index + 1}`,
}));
export const MEME_DURATION = 4_000;
export const MEME_COOLDOWN = 10_000;
export type MemeEvent = { id: string; memeId: string; senderId: string; expiresAt: number };
export type MemeState = { enabled: boolean; events: MemeEvent[]; nextSendAt: Record<string, number> };
