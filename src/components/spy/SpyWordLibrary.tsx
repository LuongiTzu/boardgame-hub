import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Sparkles } from 'lucide-react';
import { db } from '../../lib/db';
import { Button } from '../ui/button';
import type { SpySetup } from '../../../shared/games/spy-setup';
import { builtInSpyWords, filterSpyWords, mergeSpyWords, pairSignature, validWordPair, wordTopics, wordLevels, type SpyWordPair, type WordTopic, type WordLevel } from '../../../shared/games/spy-words';

const libraryKey='spy-word-library-v1',geminiKey='spy-gemini-settings-v1';
let tabKey='';
export function SpyWordLibrary({setup,onChange}:{setup:SpySetup;onChange:(setup:SpySetup)=>void}) {
  const [privateWords,setPrivateWords]=useState<SpyWordPair[]>([]),[loaded,setLoaded]=useState(false);
  const [visible,setVisible]=useState(false),[query,setQuery]=useState(''),[page,setPage]=useState(0);
  const [common,setCommon]=useState(''),[difference,setDifference]=useState('');
  const [message,setMessage]=useState(''),[error,setError]=useState('');
  const [apiKey,setApiKey]=useState(tabKey),[showKey,setShowKey]=useState(false),[remember,setRemember]=useState(false);
  const [model,setModel]=useState('gemini-3.5-flash-lite'),[count,setCount]=useState(5),[extra,setExtra]=useState('');
  const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[generated,setGenerated]=useState<SpyWordPair[]>([]);
  const [online,setOnline]=useState(navigator.onLine);
  const live=useRef(true),controller=useRef<AbortController | undefined>(undefined),keyEdited=useRef(false);
  const latest=useRef({setup,onChange});latest.current={setup,onChange};
  const wordsRef=useRef(privateWords);wordsRef.current=privateWords;
  const all=mergeSpyWords(builtInSpyWords,privateWords);
  const topic=setup.wordTopic??'all',level=setup.wordLevel??'all';
  const eligible=filterSpyWords(all,topic,level),filtered=filterSpyWords(all,topic,level,query);
  const pages=Math.max(1,Math.ceil(filtered.length/10)),currentPage=Math.min(page,pages-1);
  const syncPool=(words:SpyWordPair[],changes:Partial<SpySetup>={})=>{
    const next={...latest.current.setup,...changes};
    next.wordPool=filterSpyWords(mergeSpyWords(builtInSpyWords,words),next.wordTopic,next.wordLevel).map(p=>[p.first,p.second]);
    latest.current.onChange(next);
  };
  useEffect(()=>{
    live.current=true;
    void db.settings.get(libraryKey).then(saved=>{
      if(!live.current)return;
      const pairs=Array.isArray(saved?.value)?saved.value.filter(validWordPair).slice(0,500):[];
      wordsRef.current=pairs;setPrivateWords(pairs);setLoaded(true);syncPool(pairs);
    }).catch(()=>{if(live.current){setLoaded(true);setError('Không đọc được kho từ riêng. Kho có sẵn vẫn dùng được.');}});
    void db.settings.get(geminiKey).then(saved=>{
      if(!live.current||keyEdited.current)return;
      const value=saved?.value as {apiKey?:string;model?:string}|undefined;
      if(typeof value?.apiKey==='string'){tabKey=value.apiKey;setApiKey(value.apiKey);setRemember(true);}
      if(typeof value?.model==='string')setModel(value.model);
    }).catch(()=>{if(live.current)setError('Không đọc được cấu hình Gemini đã lưu.');});
    const connectivity=()=>setOnline(navigator.onLine);window.addEventListener('online',connectivity);window.addEventListener('offline',connectivity);
    return()=>{live.current=false;controller.current?.abort();window.removeEventListener('online',connectivity);window.removeEventListener('offline',connectivity);};
  },[]);
  useEffect(()=>setPage(0),[topic,level,query]);
  const usePair=(pair:SpyWordPair)=>{
    const current=latest.current.setup;latest.current.onChange({...current,wordMode:'custom',civilianWord:pair.first,spyWord:pair.second});
    setCommon(pair.common);setDifference(pair.difference);setVisible(true);setMessage(`Đã chọn “${pair.first} / ${pair.second}” cho ván tiếp theo.`);
  };
  const savePairs=async(pairs:SpyWordPair[])=>{
    if(saving)return;setError('');setMessage('');setSaving(true);
    try{
      const available=new Set(mergeSpyWords(builtInSpyWords,wordsRef.current).map(pairSignature));
      const incoming=pairs.filter(p=>!available.has(pairSignature(p)));
      const next=mergeSpyWords(wordsRef.current,incoming);
      if(next.length===wordsRef.current.length)throw Error('Cặp từ này đã có trong kho.');
      if(next.length>500)throw Error('Kho riêng tối đa 500 cặp. Hãy xóa bớt trước khi thêm.');
      await db.settings.put({key:libraryKey,value:next});
      if(!live.current)return;
      const added=next.length-wordsRef.current.length;wordsRef.current=next;setPrivateWords(next);syncPool(next);setMessage(`Đã lưu ${added} cặp vào kho riêng trên thiết bị.`);
    }catch(cause){if(live.current)setError(cause instanceof Error?cause.message:'Không lưu được cặp từ.');}
    finally{if(live.current)setSaving(false);}
  };
  const addCustom=()=>{
    const pair:SpyWordPair={id:crypto.randomUUID(),first:setup.civilianWord.trim(),second:setup.spyWord.trim(),topic:topic==='all'?'daily':topic,level:level==='all'?'medium':level,common:common.trim(),difference:difference.trim(),source:'custom'};
    if(!validWordPair(pair)){setError('Nhập hai từ khác nhau, mỗi từ tối đa 80 ký tự.');return;}
    void savePairs([pair]);
  };
  const saveConfig=async()=>{
    keyEdited.current=true;tabKey=apiKey.trim();
    try{await db.settings.put({key:geminiKey,value:{model:model.trim(),...(remember?{apiKey:tabKey}:{})}});setMessage(remember?'Đã lưu key và model trên thiết bị này.':'Đã lưu model; key chỉ giữ trong tab hiện tại.');setError('');}
    catch{setError('Không lưu được cấu hình Gemini.');}
  };
  const forgetKey=async()=>{
    keyEdited.current=true;tabKey='';setApiKey('');setRemember(false);setShowKey(false);
    try{await db.settings.delete(geminiKey);setMessage('Đã quên API key trên thiết bị.');setError('');}catch{setError('Chưa xóa được key đã lưu. Hãy thử lại.');}
  };
  const generate=async()=>{
    if(busy)return;setError('');setMessage('');setGenerated([]);
    if(!online){setError('Cần mạng để nhờ Gemini. Kho từ vẫn dùng offline.');return;}
    if(!apiKey.trim()){setError('Dán Gemini API key vào ô bên dưới.');return;}
    if(topic==='all'||level==='all'){setError('Chọn một chủ đề và một mức độ trước khi nhờ Gemini.');return;}
    if(!Number.isInteger(count)||count<1||count>10){setError('Chọn từ 1 đến 10 cặp.');return;}
    tabKey=apiKey.trim();setBusy(true);const abort=new AbortController();controller.current=abort;
    const timer=setTimeout(()=>abort.abort(),55_000);
    try{
      const response=await fetch('/api/spy/words',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Gemini-Key':tabKey},body:JSON.stringify({topic,level,count,model:model.trim(),extra}),signal:abort.signal});
      const data=await response.json() as {pairs?:unknown;error?:string};
      if(!response.ok)throw Error(data.error??'Không tạo được cặp từ.');
      const pairs=Array.isArray(data.pairs)?mergeSpyWords([],data.pairs.filter(validWordPair)):[];
      if(!pairs.length)throw Error('Gemini chưa trả về cặp từ hợp lệ.');
      if(live.current){setGenerated(pairs);setMessage(`Đã nhận ${pairs.length} cặp. Xem điểm chung và khác biệt rồi chọn cặp muốn lưu.`);}
    }catch(cause){if(live.current)setError(abort.signal.aborted?'Đã dừng tạo từ. Bạn có thể thử lại.':cause instanceof Error?cause.message:'Không kết nối được Gemini.');}
    finally{clearTimeout(timer);if(live.current)setBusy(false);}
  };
  return <section className="spy-section spy-word-library" aria-label="Kho cặp từ khóa"><h3>Kho cặp từ khóa</h3>
    <p>Hai từ cần đủ điểm chung để trà trộn, nhưng khác biệt đủ rõ để suy luận. Kho có sẵn {builtInSpyWords.length} cặp, dùng được offline.</p>
    <div className="spy-word-filters"><label>Chủ đề<select aria-label="Chủ đề cặp từ" value={topic} onChange={e=>syncPool(privateWords,{wordTopic:e.target.value as WordTopic|'all'})}><option value="all">Tất cả chủ đề</option>{Object.entries(wordTopics).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Mức độ / phong cách<select aria-label="Mức độ cặp từ" value={level} onChange={e=>syncPool(privateWords,{wordLevel:e.target.value as WordLevel|'all'})}><option value="all">Tất cả mức độ</option>{Object.entries(wordLevels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>
    <label>Cách chọn từ<select aria-label="Cách chọn từ" value={setup.wordMode} onChange={e=>onChange({...setup,wordMode:e.target.value as SpySetup['wordMode']})}><option value="random">Ngẫu nhiên theo bộ lọc</option><option value="custom">Quản trò chọn / tự nhập</option></select></label>
    <p className="small-note">{setup.wordMode==='random'?`Sẽ quay trong ${eligible.length} cặp theo chủ đề và mức độ đã chọn.`:'Sẽ dùng đúng hai từ đã chuẩn bị cho hai phe.'}</p>
    <Button variant="secondary" aria-expanded={visible} onClick={()=>setVisible(value=>!value)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>} {visible?'Ẩn kho từ':'Hiện từ khóa cho quản trò'}</Button>
    {visible&&<div className="spy-word-content">
      <h4>Cặp từ của ván tiếp theo</h4><div className="spy-word-pair"><label>Từ của Dân thường<input maxLength={80} value={setup.civilianWord} onChange={e=>{onChange({...setup,wordMode:'custom',civilianWord:e.target.value});setCommon('');setDifference('');}}/></label><label>Từ của Gián điệp<input maxLength={80} value={setup.spyWord} onChange={e=>{onChange({...setup,wordMode:'custom',spyWord:e.target.value});setCommon('');setDifference('');}}/></label></div>
      <div className="spy-word-pair"><label>Điểm chung (tùy chọn)<input maxLength={300} value={common} onChange={e=>setCommon(e.target.value)}/></label><label>Khác biệt (tùy chọn)<input maxLength={300} value={difference} onChange={e=>setDifference(e.target.value)}/></label></div>
      <Button variant="secondary" disabled={!loaded||saving} onClick={addCustom}>Lưu cặp tự nhập vào kho</Button><p className="small-note">Cặp tự nhập lưu theo bộ lọc; nếu chọn “Tất cả”, mặc định là Đời sống · Trung bình.</p>
      <label>Tìm trong kho<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nhập một từ khóa…"/></label>
      <table className="spy-word-table"><caption>{filtered.length} cặp phù hợp</caption><thead><tr><th>Cặp từ</th><th>Chủ đề · Mức độ</th><th>Vì sao phù hợp?</th><th>Chọn</th></tr></thead><tbody>{filtered.slice(currentPage*10,currentPage*10+10).map(pair=><tr key={pair.id}><td><strong>{pair.first}</strong><span className="spy-word-versus"> / </span><strong>{pair.second}</strong></td><td>{wordTopics[pair.topic]}<br/><small>{wordLevels[pair.level]} · {pair.source==='built-in'?'Có sẵn':pair.source==='gemini'?'Gemini':'Tự nhập'}</small></td><td><p><b>Chung:</b> {pair.common||'Chưa ghi.'}</p><p><b>Khác:</b> {pair.difference||'Chưa ghi.'}</p></td><td><Button size="sm" onClick={()=>usePair(pair)} aria-label={`Dùng cặp ${pair.first} và ${pair.second}`}>Dùng cặp này</Button>{pair.source!=='built-in'&&<Button size="sm" variant="ghost" disabled={saving} onClick={async()=>{setSaving(true);try{const next=wordsRef.current.filter(p=>p.id!==pair.id);await db.settings.put({key:libraryKey,value:next});wordsRef.current=next;setPrivateWords(next);syncPool(next);}catch{setError('Không xóa được cặp từ.');}finally{setSaving(false);}}}>Xóa khỏi kho</Button>}</td></tr>)}</tbody></table>
      {!filtered.length&&<p>Không có cặp phù hợp. Đổi bộ lọc hoặc thêm cặp mới.</p>}
      <div className="spy-actions"><Button variant="secondary" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Trang trước</Button><span>Trang {currentPage+1}/{pages}</span><Button variant="secondary" disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>Trang sau</Button></div>
    </div>}
    <details className="spy-gemini"><summary><Sparkles size={18}/> Gemini · Tạo cặp từ</summary>
      <p>Chọn chủ đề và mức độ ở trên, rồi nhờ Gemini đề xuất. Chỉ gửi yêu cầu tạo từ; không gửi tên người chơi hay ghi chú ván.</p>
      <label>Gemini API key<input type={showKey?'text':'password'} autoComplete="off" spellCheck={false} value={apiKey} onChange={e=>{keyEdited.current=true;setApiKey(e.target.value);tabKey=e.target.value;}} placeholder="Dán key của bạn tại đây"/></label>
      <Button variant="ghost" onClick={()=>setShowKey(value=>!value)}>{showKey?'Ẩn key':'Hiện key'}</Button>
      <label className="spy-check"><input type="checkbox" checked={remember} onChange={e=>{keyEdited.current=true;setRemember(e.target.checked);if(!e.target.checked)void db.settings.delete(geminiKey).catch(()=>setError('Chưa xóa được key đã lưu.'));}}/>Nhớ key trên thiết bị này</label>
      <p className="small-note">Mặc định key chỉ giữ trong tab đang mở. Nếu nhớ key, người dùng chung trình duyệt có thể truy cập key đã lưu.</p>
      <label>Model Gemini<input value={model} maxLength={90} onChange={e=>{keyEdited.current=true;setModel(e.target.value);}}/></label>
      <div className="spy-actions"><Button variant="secondary" onClick={()=>void saveConfig()}>Lưu cấu hình Gemini</Button><Button variant="ghost" onClick={()=>void forgetKey()}>Quên key</Button></div>
      <label>Số cặp muốn tạo<input type="number" min={1} max={10} value={count} onChange={e=>setCount(Number(e.target.value))}/></label><label>Ý tưởng thêm (tùy chọn)<input maxLength={300} value={extra} onChange={e=>setExtra(e.target.value)} placeholder="Ví dụ: món ăn đường phố Việt Nam"/></label>
      <p className="small-note">Gemini dùng quota của key của bạn và cần mạng; phí phụ thuộc gói Google đang dùng. Kho có sẵn và tự nhập vẫn dùng miễn phí, offline.</p>
      <Button disabled={busy||!online||!loaded} onClick={()=>void generate()}><Sparkles size={18}/>{busy?'Đang nhờ Gemini…':'Tạo cặp từ bằng Gemini'}</Button>{busy&&<Button variant="ghost" onClick={()=>controller.current?.abort()}>Dừng tạo</Button>}
      {!online&&<p>Đang offline. Hãy dùng kho từ hoặc tự nhập.</p>}
      {generated.length>0&&<div className="spy-generated"><h4>Cặp Gemini đề xuất · Xem trước khi lưu</h4>{generated.map(pair=><article key={pair.id}><strong>{pair.first} / {pair.second}</strong><p><b>Chung:</b> {pair.common}</p><p><b>Khác:</b> {pair.difference}</p><div className="spy-actions"><Button variant="secondary" disabled={saving||all.some(p=>pairSignature(p)===pairSignature(pair))} onClick={()=>void savePairs([pair])}>Lưu cặp này</Button><Button onClick={()=>usePair(pair)}>Dùng cho ván này</Button></div></article>)}</div>}
    </details>
    {message&&<p className="spy-library-message" role="status">{message}</p>}{error&&<p className="notice" role="alert">{error}</p>}
  </section>;
}
