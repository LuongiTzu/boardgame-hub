import { describe, expect, it, vi } from 'vitest';
import { builtInSpyWords, filterSpyWords, mergeSpyWords, pairSignature, validWordPair, wordLevels, wordTopics } from '../../shared/games/spy-words';
import { defaultSpySetup, spySetupWordPool, validateSpySetup } from '../../shared/games/spy-setup';
import { createSpyGame, drawSpyRoles, drawSpyWords, noteSpyClue } from '../../shared/games/spy-moderator';
import { generateSpyWords, generateProjectSpyWords } from '../../worker/spy-words';

const roster=Array.from({length:7},(_,i)=>({id:`p${i}`,name:`Người ${i}`,active:true,score:0}));
describe('Undercover word library and clue notes',()=>{
  it('has unique, explained pairs in every topic and difficulty',()=>{
    expect(builtInSpyWords).toHaveLength(337);
    expect(new Set(builtInSpyWords.map(pairSignature)).size).toBe(337);
    for(const pair of builtInSpyWords){expect(validWordPair(pair)).toBe(true);expect(pair.first.trim().split(/\s+/u).length).toBeLessThanOrEqual(3);expect(pair.second.trim().split(/\s+/u).length).toBeLessThanOrEqual(3);}
    for(const topic of Object.keys(wordTopics) as (keyof typeof wordTopics)[])
      for(const level of Object.keys(wordLevels) as (keyof typeof wordLevels)[]){
        const added={food:7,daily:22,travel:0,work:9,fun:0,social:11};
        expect(filterSpyWords(builtInSpyWords,topic,level)).toHaveLength(12+(level==='funny'?added[topic]:0));
      }
  });
  it('deduplicates reversed pairs, validates lengths, and searches normalized words',()=>{
    const original=builtInSpyWords[0],reversed={...original,id:'private',first:' BÚN BÒ ',second:' PHỞ ',source:'custom' as const};
    expect(mergeSpyWords([original],[reversed])).toHaveLength(1);
    expect(validWordPair({...original,second:' PHỞ '})).toBe(false);
    expect(validWordPair({...original,first:'a'.repeat(81)})).toBe(false);
    expect(validWordPair({...original,topic:'unknown'})).toBe(false);
    expect(filterSpyWords(builtInSpyWords,'food','easy',' BÚN ')).toEqual([original]);
  });
  it('draws only from the selected category or private pool, and rejects empty pools',()=>{
    const setup={...defaultSpySetup(),openingHint:'Liên quan đến đời sống',wordTopic:'travel' as const,wordLevel:'funny' as const};
    const pool=spySetupWordPool(setup);expect(pool).toHaveLength(12);
    let game=drawSpyRoles(createSpyGame(setup,roster),()=>0);game=drawSpyWords(game,()=>0);
    expect([game.words!.civilian,game.words!.spy]).toEqual(pool[0]);
    const customPool={...setup,wordPool:[['Từ riêng A','Từ riêng B']] as [string,string][]};
    game=drawSpyWords(drawSpyRoles(createSpyGame(customPool,roster),()=>0),()=>0);
    expect(game.words).toEqual({civilian:'Từ riêng A',spy:'Từ riêng B'});
    expect(validateSpySetup({...setup,wordPool:[]},roster).join(' ')).toContain('Bộ lọc chưa có');
  });
  it('keeps notes separate per player and round, and preserves old saves without notes',()=>{
    const original=createSpyGame({...defaultSpySetup(),openingHint:'Liên quan đến đời sống'},roster);
    const noted=noteSpyClue(original,'p0',1,'Món nóng');expect(original.clueNotes).toBeUndefined();
    const later=noteSpyClue({...noted,clueRound:2},'p0',2,'Có sợi');
    const another=noteSpyClue(later,'p1',2,'Ăn sáng');
    expect(another.clueNotes).toEqual({1:{p0:'Món nóng'},2:{p0:'Có sợi',p1:'Ăn sáng'}});
    expect(another.spoken).toEqual([]);expect(another.phase).toBe(original.phase);
    expect(()=>noteSpyClue(original,'p0',2,'Sai vòng')).toThrow();
    expect(()=>noteSpyClue(original,'p0',1,'a'.repeat(241))).toThrow();
  });
});

const key='test-key-not-a-real-credential';
const input={topic:'food',level:'easy',count:3,model:'gemini-3.5-flash-lite',extra:'món ăn Việt Nam'};
function success(pairs:unknown[]){return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({pairs})}]}}]});}
describe('Gemini word generation proxy',()=>{
  it('uses the project secret and model, ignoring client credentials and model overrides',async()=>{
    const fetcher=vi.fn().mockResolvedValue(success([builtInSpyWords[0]]));
    const pairs=await generateProjectSpyWords({...input,model:'gemini-client-override',apiKey:'untrusted-client-key'},
      {GEMINI_API_KEY:key,GEMINI_MODEL:'gemini-project-model'},fetcher);
    const [url,options]=fetcher.mock.calls[0];
    expect(url).toContain('/gemini-project-model:generateContent');
    expect(options.headers['x-goog-api-key']).toBe(key);
    expect(options.body).not.toContain('untrusted-client-key');
    expect(JSON.stringify(pairs)).not.toContain(key);
  });
  it('does not call Google when the project secret is missing, even if a client supplies a key',async()=>{
    const fetcher=vi.fn();
    await expect(generateProjectSpyWords({...input,apiKey:key},{},fetcher)).rejects.toMatchObject({status:503});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('uses a fixed host and header authentication, asks for structured pairs, and drops invalid or duplicate output',async()=>{
    const pair=builtInSpyWords[0];
    const fetcher=vi.fn().mockResolvedValue(success([pair,{...pair,first:pair.second,second:pair.first},{first:'Giống',second:'Giống',common:'x',difference:'x'}]));
    const pairs=await generateSpyWords(input,key,fetcher);
    expect(pairs).toHaveLength(1);expect(pairs[0].source).toBe('gemini');
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url,options]=fetcher.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(options.headers['x-goog-api-key']).toBe(key);expect(options.body).not.toContain(key);
    const body=JSON.parse(options.body);expect(body.generationConfig.responseMimeType).toBe('application/json');expect(body.generationConfig.maxOutputTokens).toBe(4096);
    expect(body.contents[0].parts[0].text).toContain('món ăn Việt Nam');
    expect(JSON.stringify(pairs)).not.toContain(key);
  });
  it('rejects missing keys, invalid categories, excessive output counts and arbitrary model URLs before calling Google',async()=>{
    const fetcher=vi.fn();
    await expect(generateSpyWords(input,'',fetcher)).rejects.toThrow('API key');
    await expect(generateSpyWords({...input,count:11},key,fetcher)).rejects.toThrow('1 đến 10');
    await expect(generateSpyWords({...input,topic:'__proto__'},key,fetcher)).rejects.toThrow('Chủ đề không hợp lệ');
    await expect(generateSpyWords({...input,model:'https://elsewhere.test'},key,fetcher)).rejects.toThrow('model');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([401,403,429,404,500])('sanitizes upstream status %i without returning credentials or raw errors',async status=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(`Secret: ${key}`,{status}));
    await expect(generateSpyWords(input,key,fetcher)).rejects.not.toThrow(key);
  });
  it('rejects truncated, malformed, blocked and oversized upstream responses',async()=>{
    for(const response of [new Response('bad json'),Response.json({candidates:[{finishReason:'MAX_TOKENS'}]}),Response.json({promptFeedback:{blockReason:'SAFETY'}}),new Response('x'.repeat(100_001))]){
      await expect(generateSpyWords(input,key,vi.fn().mockResolvedValue(response))).rejects.toThrow();
    }
  });
});
