import { describe, it, expect } from 'vitest';
import { morningImage, memeCatalog, reactionMeme } from '../../shared/memes';
import { removeGreenScreen } from '../../src/components/online/WolfVictory';
describe('werewolf visual reactions',()=>{
  it('selects the morning art from the announced death count',()=>{
    expect(morningImage(0)).toBe('/art/roles/day.webp');
    expect(morningImage(1)).toBe('/meme/meme (5).jpg');
    expect(morningImage(2)).toBe('/meme/meme (27).jpg');
    expect(morningImage(8)).toBe('/meme/meme (27).jpg');
  });
  it('changes the moderator morning meme with the people who died',()=>{
    expect(morningImage(0, 'day:player-1')).toBe('/art/roles/day.webp');
    expect(morningImage(1, 'day:player-1')).toBe(morningImage(1, 'day:player-1'));
    const images = Array.from({length:20},(_,i)=>morningImage(1, `day:player-${i}`));
    expect(new Set(images).size).toBeGreaterThan(1);
    expect(images.every(src=>memeCatalog.some(meme=>meme.src===src))).toBe(true);
  });
  it('uses stable varied images from the catalog',()=>{
    const ids=Array.from({length:100},(_,i)=>reactionMeme(`vote:${i}`));
    expect(new Set(ids).size).toBeGreaterThan(10);
    expect(ids.every(id=>memeCatalog.some(p=>p.id===id))).toBe(true);
    expect(reactionMeme('same')).toBe(reactionMeme('same'));
  });
  it('removes green pixels while preserving neutral fur and dark pixels',()=>{
    const rgba=new Uint8ClampedArray([0,190,0,255,100,105,100,255,10,10,10,255]);
    removeGreenScreen(rgba);expect(rgba[3]).toBe(0);expect(rgba[7]).toBe(255);expect(rgba[11]).toBe(255);
  });
});
