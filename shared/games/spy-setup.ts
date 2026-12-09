import { isShortSpyWord, builtInSpyWords, filterSpyWords, type WordTopic, type WordLevel } from './spy-words';

export type SpyRole = 'civilian' | 'spy' | 'white';
export const spyRoleLabel: Record<SpyRole,string> = {civilian:'Dân thường',spy:'Gián điệp',white:'Kẻ Trắng'};
export type SpyCounts = Record<SpyRole,number>;
export type SpyRosterPlayer = {id:string;name:string;score:number;active:boolean};
export type SpySetup = {
  count:number; counts:SpyCounts; discussionSeconds:number; defenseSeconds:number;
  civilianWord:string; spyWord:string; scoring:boolean; hostName:string; notes:string;
  wordMode:'random'|'custom'; allowWhiteFirst:boolean;
  clueRoundLimit?:1|2|3;
  wordTopic?:WordTopic|'all';wordLevel?:WordLevel|'all';wordPool?:[string,string][];
  wordPreview?:{civilian:string;spy:string};
  openingHint?:string;
};
export const spyWordPairs: readonly [string,string][] = builtInSpyWords.map(p=>[p.first,p.second]);
export function spySetupWordPool(setup:SpySetup):[string,string][] {
  return setup.wordPool??filterSpyWords(builtInSpyWords,setup.wordTopic,setup.wordLevel).map(p=>[p.first,p.second]);
}
export function suggestSpyCounts(count:number): SpyCounts {
  if(!Number.isInteger(count)||count<4||count>20)throw Error('Chọn từ 4 đến 20 người chơi.');
  const spy=count<=6?1:count<=11?2:count<20?3:4;
  const white=count<=5?0:count<16?1:2;
  return {civilian:count-spy-white,spy,white};
}
export function defaultSpySetup():SpySetup {
  return {count:7,counts:suggestSpyCounts(7),discussionSeconds:120,defenseSeconds:30,
    civilianWord:spyWordPairs[0][0],spyWord:spyWordPairs[0][1],scoring:true,hostName:'',notes:'',wordMode:'random',allowWhiteFirst:false,clueRoundLimit:3};
}
export function validateSpySetup(setup:SpySetup, players:SpyRosterPlayer[]):string[] {
  const errors:string[]=[];
  if(setup.clueRoundLimit!==undefined&&![1,2,3].includes(setup.clueRoundLimit))errors.push('Số lượt gợi ý tối đa phải là 1, 2 hoặc 3.');
  if(setup.wordPreview && (typeof setup.wordPreview.civilian!=='string'||typeof setup.wordPreview.spy!=='string'||
    !isShortSpyWord(setup.wordPreview.civilian)||!isShortSpyWord(setup.wordPreview.spy)||
    setup.wordPreview.civilian.trim().toLocaleLowerCase('vi')===setup.wordPreview.spy.trim().toLocaleLowerCase('vi')))
    errors.push('Cặp từ xem trước phải gồm hai từ khác nhau, mỗi từ tối đa 3 tiếng.');
  if(!Number.isInteger(setup.count)||setup.count<4||setup.count>20)errors.push('Cần 4–20 người chơi.');
  const {civilian,spy,white}=setup.counts;
  if([civilian,spy,white].some(value=>!Number.isInteger(value)||value<0)||civilian+spy+white!==setup.count)
    errors.push('Tổng số vai phải bằng số người chơi.');
  if(spy+white<1||civilian<=spy+white)errors.push('Cần ít nhất một Gián điệp hoặc Kẻ Trắng và Dân thường phải chiếm đa số.');
  const active=players.filter(player=>player.active);
  if(active.length!==setup.count)errors.push(`Chọn đúng ${setup.count} người tham gia ván.`);
  if(active.some(player=>!player.name.trim())||new Set(active.map(player=>player.name.trim().toLocaleLowerCase('vi'))).size!==active.length)
    errors.push('Tên người chơi không được trống hoặc trùng nhau.');
  if(setup.wordMode==='custom'&&(!isShortSpyWord(setup.civilianWord)||!isShortSpyWord(setup.spyWord)||setup.civilianWord.trim().toLocaleLowerCase('vi')===setup.spyWord.trim().toLocaleLowerCase('vi')))
    errors.push('Nhập hai từ khóa khác nhau, mỗi từ tối đa 3 tiếng.');
  if(setup.wordMode==='random'&&!spySetupWordPool(setup).length)errors.push('Bộ lọc chưa có cặp từ nào. Hãy chọn chủ đề hoặc mức độ khác.');
  if(white>0&&(!setup.openingHint?.trim()||setup.openingHint.length>240))
    errors.push('Ván có Kẻ Trắng cần một gợi ý mở đầu từ quản trò (tối đa 240 ký tự).');
  return errors;
}
export function addSpyPlayer(roster:SpyRosterPlayer[], name:string):SpyRosterPlayer[] {
  const trimmed=name.trim();
  if(!trimmed||trimmed.length>24)throw Error('Tên cần từ 1 đến 24 ký tự.');
  if(roster.some(player=>player.name.toLocaleLowerCase('vi')===trimmed.toLocaleLowerCase('vi')))throw Error('Tên này đã có trong nhóm.');
  // A joining player starts at the group's actual minimum, even when it is positive.
  const score=roster.length?Math.min(...roster.map(player=>player.score)):0;
  return [...roster,{id:crypto.randomUUID(),name:trimmed,score,active:true}];
}
