import { describe, expect, it } from 'vitest';
import { defaultSpySetup, suggestSpyCounts, type SpyRole } from '../../shared/games/spy-setup';
import { beginSpyVote, commitSpyVote, continueSpyReveal, createSpyGame, drawSpyFirst, drawSpyRoles, drawSpyWords,
  finishSpySpeaker, guessSpyWhite, settleSpySession, spyVoteQuota, startSpyClues, tieSpyVote, viewSpyCard, rollSpyWordPreview, rerollSpyWords,
  type SpyGame, type SpySession } from '../../shared/games/spy-moderator';

const first=()=>0;
function ready(count:number):SpyGame {
  const setup={...defaultSpySetup(),count,counts:suggestSpyCounts(count),wordMode:'custom' as const,civilianWord:'Cà phê',spyWord:'Trà sữa',scoring:true};
  const roster=Array.from({length:count},(_,i)=>({id:`p${i}`,name:`Người ${i+1}`,active:true,score:0}));
  let g=drawSpyFirst(drawSpyWords(drawSpyRoles(createSpyGame(setup,roster),first),first),first);
  for(const p of g.players)g=viewSpyCard(g,p.id);
  return startSpyClues(g);
}
function toVote(game:SpyGame):SpyGame {
  let g=game;while(g.phase==='clues')g=finishSpySpeaker(g,first);
  return beginSpyVote(g);
}
const roleIds=(g:SpyGame,role:SpyRole)=>g.players.filter(p=>p.role===role).map(p=>p.id);

describe('Undercover moderator game',()=>{
  it('shows a repeat-free preview and deals exactly the approved faction words',()=>{
    const setup={...defaultSpySetup(),wordPool:[['A','B'],['C','D']] as [string,string][]};
    const preview=rollSpyWordPreview(setup,first);
    expect(preview).toEqual({civilian:'A',spy:'B'});
    const second=rollSpyWordPreview({...setup,wordPreview:preview},first);
    expect(second).toEqual({civilian:'C',spy:'D'});
    const roster=Array.from({length:7},(_,i)=>({id:`p${i}`,name:`Name ${i}`,active:true,score:0}));
    const game=drawSpyRoles(createSpyGame({...setup,wordPreview:second},roster),first);
    const dealt=drawSpyWords(game,()=>{throw Error('must not reroll an approved pair');});
    expect(dealt.words).toEqual(second);
    const rerolled=rerollSpyWords(dealt,first);
    expect(rerolled.words).toEqual(preview);
    expect(rerolled.players).toEqual(dealt.players);
    expect(()=>rerollSpyWords(drawSpyFirst(rerolled,first))).toThrow('bước hiện tại');
    expect(rollSpyWordPreview({...setup,wordPool:[['A','B']],wordPreview:preview},first)).toEqual(preview);
  });
  it('distributes the exact counts, same faction words, and a non-white first speaker by default',()=>{
    for(let count=4;count<=20;count++){
      const g=ready(count);
      for(const role of ['civilian','spy','white'] as const)expect(g.players.filter(p=>p.role===role)).toHaveLength(g.setup.counts[role]);
      expect(g.players.find(p=>p.id===g.starter)?.role).not.toBe('white');
      expect(new Set(g.order).size).toBe(count);
      expect(g.words).toEqual({civilian:'Cà phê',spy:'Trà sữa'});
    }
  });
  it('can allow White to start, prevents premature starting and rerolling after a clue',()=>{
    const complete=ready(7),g={...complete,phase:'draw-first' as const,setup:{...complete.setup,allowWhiteFirst:true}};
    const whiteIndex=g.players.findIndex(p=>p.role==='white');
    let next=drawSpyFirst(g,()=>whiteIndex);
    expect(next.starter).toBe(g.players[whiteIndex].id);
    next.players[0].viewed=false;
    expect(()=>startSpyClues(next)).toThrow('tất cả');
    next=viewSpyCard(next,next.players[0].id);next=finishSpySpeaker(startSpyClues(next),first);
    expect(()=>drawSpyFirst(next)).toThrow('đã có người nói');
    expect(()=>drawSpyRoles(next)).toThrow('bước hiện tại');
  });
  it.each([4,5])('%i people speak twice before vote 1 and can win immediately by finding the spy',count=>{
    let g=ready(count);
    for(let i=0;i<count;i++)g=finishSpySpeaker(g,first);
    expect(g.phase).toBe('clues');expect(g.clueRound).toBe(2);
    g=toVote(g);expect(spyVoteQuota(g)).toBe(1);
    g=continueSpyReveal(commitSpyVote(g,roleIds(g,'spy')));
    expect(g.phase).toBe('ended');expect(g.result?.winner).toBe('civilian');
  });
  it.each([4,5])('%i people get one more clue round and only one more elimination after a miss',count=>{
    let g=toVote(ready(count));const civilians=roleIds(g,'civilian');
    g=continueSpyReveal(commitSpyVote(g,[civilians[0]]),first);
    expect(g.voteRound).toBe(2);expect(g.clueRound).toBe(3);expect(g.cluesBeforeVote).toBe(1);
    expect(g.order).not.toContain(civilians[0]);
    g=continueSpyReveal(commitSpyVote(toVote(g),[civilians[1]]));
    expect(g.phase).toBe('ended');expect(g.result?.winner).toBe('infiltrators');
  });
  it('over five players hide the first eliminated White and defer the guess until both votes finish',()=>{
    let g=toVote(ready(7));const white=roleIds(g,'white')[0],spies=roleIds(g,'spy'),civilian=roleIds(g,'civilian')[0];
    g=commitSpyVote(g,[white],first);
    expect(g.phase).toBe('clues');expect(g.clueRound).toBe(2);expect(g.order).not.toContain(white);
    expect(g.eliminations).toEqual([{id:white,round:1,revealed:false}]);expect(g.whiteQueue).toEqual([]);expect(g.result).toBeUndefined();
    expect(()=>guessSpyWhite(g,'Cà phê')).toThrow('bước hiện tại');
    g=toVote(g);expect(spyVoteQuota(g)).toBe(3);
    expect(()=>commitSpyVote(g,[white,...spies])).toThrow('đã bị loại');
    expect(()=>commitSpyVote(g,spies)).toThrow('đúng 3');
    g=commitSpyVote(g,[...spies,civilian]);expect(g.phase).toBe('reveal');
    expect(g.eliminations).toHaveLength(4);expect(g.eliminations.every(e=>e.revealed)).toBe(true);
    g=continueSpyReveal(g);expect(g.phase).toBe('white-guess');expect(g.whiteQueue).toEqual([white]);
    g=guessSpyWhite(g,'  CÀ   PHÊ  ');expect(g.result?.winner).toBe('white');
    expect(g.result?.awards.find(p=>p.id===white)?.points).toBe(5);
    expect(()=>guessSpyWhite(g,'Cà phê')).toThrow('bước hiện tại');
  });
  it('does not end early on faction parity, and uses the original spy plus White quota',()=>{
    let g=toVote(ready(6));const civilians=roleIds(g,'civilian');
    g=commitSpyVote(g,[civilians[0]],first);expect(g.phase).toBe('clues');
    g=commitSpyVote(toVote(g),[civilians[1],civilians[2]]);
    g=continueSpyReveal(g);expect(g.result?.winner).toBe('infiltrators');
    const spies=g.players.filter(p=>p.role==='spy');
    for(const p of spies)expect(g.result?.awards.find(a=>a.id===p.id)?.points).toBe(8);
    expect(g.result?.awards.find(a=>a.id===roleIds(g,'white')[0])?.points).toBe(5);
  });
  it('awards eliminated teammates, settles once, and undo snapshots can restore the pre-score totals',()=>{
    let g=toVote(ready(7));const civilians=roleIds(g,'civilian'),spies=roleIds(g,'spy'),white=roleIds(g,'white')[0];
    g=commitSpyVote(g,[civilians[0]],first);
    g=continueSpyReveal(commitSpyVote(toVote(g),[...spies,white]));
    g=guessSpyWhite(g,'Sai');expect(g.result?.winner).toBe('civilian');
    expect(g.result?.awards.find(a=>a.id===civilians[0])?.points).toBe(2);
    const state:SpySession={version:1,setup:g.setup,game:g,roster:g.players.map(p=>({id:p.id,name:p.name,active:true,score:10})),results:[],undo:[]};
    const scored=settleSpySession(state);expect(scored.roster.find(p=>p.id===civilians[0])?.score).toBe(12);
    expect(settleSpySession(structuredClone(scored))).toEqual(scored);expect(state.roster[0].score).toBe(10);
  });
  it('awards an eliminated spy when another intruder survives, and no points when scoring is off',()=>{
    let g=toVote(ready(7));const spy=roleIds(g,'spy')[0],civilians=roleIds(g,'civilian');
    g=commitSpyVote(g,[spy],first);g=continueSpyReveal(commitSpyVote(toVote(g),civilians.slice(0,3)));
    expect(g.result?.winner).toBe('infiltrators');expect(g.result?.awards.find(p=>p.id===spy)?.points).toBe(8);
    let noScore=toVote(ready(4));noScore.setup.scoring=false;
    noScore=continueSpyReveal(commitSpyVote(noScore,roleIds(noScore,'spy')));
    expect(noScore.result?.awards.every(p=>p.points===0)).toBe(true);
  });
  it('gives each eliminated White one turn to guess, without revealing the answer after a wrong guess',()=>{
    let g=toVote(ready(16));const whites=roleIds(g,'white'),spies=roleIds(g,'spy');
    g=commitSpyVote(g,[whites[0]],first);
    g=continueSpyReveal(commitSpyVote(toVote(g),[whites[1],...spies,roleIds(g,'civilian')[0]]));
    expect(g.whiteQueue).toEqual(whites);
    g=guessSpyWhite(g,'Sai');expect(g.phase).toBe('white-guess');expect(g.whiteQueue).toEqual([whites[1]]);
    expect(g.log.at(-1)).not.toContain('Cà phê');
    g=guessSpyWhite(g,'');expect(g.result?.winner).toBe('civilian');expect(g.whiteGuesses).toHaveLength(2);
  });
  it('ties add a clue round without eliminating anyone or consuming a vote round',()=>{
    const g=toVote(ready(7)),n=tieSpyVote(g,first);
    expect(n.phase).toBe('clues');expect(n.clueRound).toBe(2);expect(n.voteRound).toBe(1);
    expect(n.eliminations).toEqual([]);expect(n.players.every(p=>p.alive)).toBe(true);
    expect(()=>commitSpyVote(g,[g.players[0].id,g.players[0].id])).toThrow('đúng 1');
  });
});
