import { describe, expect, it } from 'vitest';
import { addSpyPlayer, defaultSpySetup, suggestSpyCounts, validateSpySetup } from '../../shared/games/spy-setup';
describe('Undercover moderator setup',()=>{
  it('offers the requested distributions, always totaling the player count',()=>{
    expect(suggestSpyCounts(4)).toEqual({civilian:3,spy:1,white:0});
    expect(suggestSpyCounts(5)).toEqual({civilian:4,spy:1,white:0});
    expect(suggestSpyCounts(6)).toEqual({civilian:4,spy:1,white:1});
    expect(suggestSpyCounts(7)).toEqual({civilian:4,spy:2,white:1});
    for(let count=4;count<=20;count++){
      const counts=suggestSpyCounts(count);
      expect(counts.civilian+counts.spy+counts.white).toBe(count);
      expect(counts.civilian).toBeGreaterThan(counts.spy+counts.white);
    }
  });
  it('gives a joining player the actual minimum positive or negative group score',()=>{
    let roster=addSpyPlayer([],'An');roster[0].score=8;
    roster=addSpyPlayer(roster,'Bình');expect(roster[1].score).toBe(8);
    roster[1].score=-2;roster=addSpyPlayer(roster,'Chi');expect(roster[2].score).toBe(-2);
    expect(()=>addSpyPlayer(roster,' an ')).toThrow('đã có');
  });
  it('rejects invalid durations, words and incomplete or unbalanced rosters',()=>{
    const setup=defaultSpySetup();const roster=Array.from({length:7},(_,i)=>({id:String(i),name:`Người ${i}`,active:true,score:0}));
    expect(validateSpySetup(setup,roster)).toEqual([]);
    expect(validateSpySetup({...setup,defenseSeconds:0},roster)).toContain('Thời gian phải từ 1 giây đến 60 phút.');
    expect(validateSpySetup({...setup,wordMode:'custom',spyWord:setup.civilianWord},roster)).toContain('Nhập hai từ khóa khác nhau, mỗi từ tối đa 3 tiếng.');
    expect(validateSpySetup({...setup,wordMode:'custom',spyWord:'Một từ quá dài'},roster)).toContain('Nhập hai từ khóa khác nhau, mỗi từ tối đa 3 tiếng.');
    expect(validateSpySetup(setup,roster.slice(1))).toContain('Chọn đúng 7 người tham gia ván.');
    expect(validateSpySetup({...setup,counts:{civilian:3,spy:3,white:1}},roster).length).toBeGreaterThan(0);
    expect(validateSpySetup({...setup,wordPreview:{civilian:'X',spy:'x'}},roster).join(' ')).toContain('Cặp từ xem trước');
    expect(validateSpySetup({...setup,wordPreview:{civilian:'A'.repeat(81),spy:'B'}},roster).join(' ')).toContain('Cặp từ xem trước');
  });
});
