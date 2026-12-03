import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Sparkles, Shuffle } from 'lucide-react';
import { db } from '../../lib/db';
import { Button } from '../ui/button';
import type { SpySetup } from '../../../shared/games/spy-setup';
import { rollSpyWordPreview } from '../../../shared/games/spy-moderator';
import { SpyWordPreview } from './SpyWordPreview';
import { builtInSpyWords, filterSpyWords, mergeSpyWords, pairSignature, validWordPair, wordTopics, wordLevels, type SpyWordPair, type WordTopic, type WordLevel } from '../../../shared/games/spy-words';

const libraryKey='spy-word-library-v1';
export function SpyWordLibrary({setup,onChange}:{setup:SpySetup;onChange:(setup:SpySetup)=>void}) {
  const [privateWords,setPrivateWords]=useState<SpyWordPair[]>([]),[loaded,setLoaded]=useState(false);
  const [visible,setVisible]=useState(false),[query,setQuery]=useState(''),[page,setPage]=useState(0);
  const [common,setCommon]=useState(''),[difference,setDifference]=useState('');
  const [message,setMessage]=useState(''),[error,setError]=useState('');
  const [count,setCount]=useState(5),[extra,setExtra]=useState('');
  const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[generated,setGenerated]=useState<SpyWordPair[]>([]);
  const [online,setOnline]=useState(navigator.onLine);
  const live=useRef(true),controller=useRef<AbortController | undefined>(undefined);
  const geminiPanel=useRef<HTMLDetailsElement>(null),customEditor=useRef<HTMLDetailsElement>(null),customInput=useRef<HTMLInputElement>(null);
  const latest=useRef({setup,onChange});latest.current={setup,onChange};
  const wordsRef=useRef(privateWords);wordsRef.current=privateWords;
  const all=mergeSpyWords(builtInSpyWords,privateWords);
  const topic=setup.wordTopic??'all',level=setup.wordLevel??'all';
  const eligible=filterSpyWords(all,topic,level),filtered=filterSpyWords(all,topic,level,query);
  const pages=Math.max(1,Math.ceil(filtered.length/6)),currentPage=Math.min(page,pages-1);
  const syncPool=(words:SpyWordPair[],changes:Partial<SpySetup>={})=>{
    const next={...latest.current.setup,...changes};
    if('wordTopic' in changes || 'wordLevel' in changes)next.wordPreview=undefined;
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
    // Remove credentials saved by the former per-player configuration.
    void db.settings.delete('spy-gemini-settings-v1').catch(()=>{});
    const connectivity=()=>setOnline(navigator.onLine);window.addEventListener('online',connectivity);window.addEventListener('offline',connectivity);
    return()=>{live.current=false;controller.current?.abort();window.removeEventListener('online',connectivity);window.removeEventListener('offline',connectivity);};
  },[]);
  useEffect(()=>setPage(0),[topic,level,query]);
  const usePair=(pair:SpyWordPair)=>{
    const current=latest.current.setup;latest.current.onChange({...current,wordMode:'custom',wordPreview:undefined,civilianWord:pair.first,spyWord:pair.second});
    setCommon(pair.common);setDifference(pair.difference);setVisible(true);setMessage(`Đã chọn “${pair.first} / ${pair.second}” cho ván tiếp theo.`);
    requestAnimationFrame(()=>{if(customEditor.current)customEditor.current.open=true;});
  };
  const rollWords=()=>{
    try {
      const current=latest.current.setup;
      onChange({...current,wordMode:'random',wordPreview:rollSpyWordPreview(current)});
      setError('');setMessage('Đây là cặp sẽ chia cho người chơi. Bạn có thể quay lại hoặc chọn cặp trong kho.');
    } catch(cause) {setError(cause instanceof Error?cause.message:'Không quay được cặp từ.');}
  };
  const editWords=()=>{
    const current=latest.current.setup;
    onChange({...current,wordMode:'custom',wordPreview:undefined,
      civilianWord:current.wordPreview?.civilian??current.civilianWord,spyWord:current.wordPreview?.spy??current.spyWord});
    setVisible(true);
    requestAnimationFrame(()=>{if(customEditor.current)customEditor.current.open=true;customInput.current?.scrollIntoView({block:'center'});customInput.current?.focus({preventScroll:true});});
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
  const generate=async()=>{
    if(busy)return;setError('');setMessage('');setGenerated([]);
    if(!online){setError('Cần mạng để nhờ Gemini. Kho từ vẫn dùng offline.');return;}
    if(topic==='all'||level==='all'){setError('Chọn một chủ đề và một mức độ trước khi nhờ Gemini.');return;}
    if(!Number.isInteger(count)||count<1||count>10){setError('Chọn từ 1 đến 10 cặp.');return;}
    setBusy(true);const abort=new AbortController();controller.current=abort;
    const timer=setTimeout(()=>abort.abort(),55_000);
    try{
      const response=await fetch('/api/spy/words',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({topic,level,count,extra}),signal:abort.signal});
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
    <label>Cách chọn từ<select aria-label="Cách chọn từ" value={setup.wordMode} onChange={e=>{if(e.target.value==='custom')editWords();else onChange({...setup,wordMode:'random',wordPreview:undefined});}}><option value="random">Ngẫu nhiên theo bộ lọc</option><option value="custom">Quản trò chọn / tự nhập</option></select></label>
    <p className="small-note">{setup.wordMode==='random'?`Sẽ quay trong ${eligible.length} cặp theo chủ đề và mức độ đã chọn.`:'Sẽ dùng đúng hai từ đã chuẩn bị cho hai phe.'}</p>
    {setup.wordMode==='random'&&<Button disabled={!loaded||!eligible.length} onClick={rollWords}><Shuffle size={18}/>{setup.wordPreview?'Quay lại cặp khác':'Quay cặp từ'}</Button>}
    {setup.wordMode==='random'&&setup.wordPreview&&<SpyWordPreview words={setup.wordPreview}/>}
    {setup.wordMode==='custom'&&<SpyWordPreview words={{civilian:setup.civilianWord,spy:setup.spyWord}}/>}
    <div className="spy-word-tools">
      <Button variant="secondary" aria-expanded={visible} onClick={()=>setVisible(value=>!value)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>} {visible?'Ẩn kho từ':'Chọn từ trong kho'}</Button>
      <Button variant="secondary" onClick={editWords}>Tự nhập cặp từ</Button>
      <Button variant="secondary" onClick={()=>{if(geminiPanel.current){geminiPanel.current.open=true;geminiPanel.current.scrollIntoView({block:'start',behavior:'smooth'});}}}><Sparkles size={18}/>Tạo từ mới bằng Gemini</Button>
    </div>
    {visible&&<div className="spy-word-content">
      <details ref={customEditor} className="spy-custom-editor"><summary>Tự nhập / chỉnh sửa cặp từ</summary>
      <h4>Tự nhập hoặc chỉnh cặp đang chọn</h4><div className="spy-word-pair"><label>Từ của Dân thường<input ref={customInput} maxLength={80} value={setup.civilianWord} onChange={e=>{onChange({...setup,wordMode:'custom',wordPreview:undefined,civilianWord:e.target.value});setCommon('');setDifference('');}}/></label><label>Từ của Gián điệp<input maxLength={80} value={setup.spyWord} onChange={e=>{onChange({...setup,wordMode:'custom',wordPreview:undefined,spyWord:e.target.value});setCommon('');setDifference('');}}/></label></div>
      <div className="spy-word-pair"><label>Điểm chung (tùy chọn)<input maxLength={300} value={common} onChange={e=>setCommon(e.target.value)}/></label><label>Khác biệt (tùy chọn)<input maxLength={300} value={difference} onChange={e=>setDifference(e.target.value)}/></label></div>
      <Button variant="secondary" disabled={!loaded||saving} onClick={addCustom}>Lưu cặp tự nhập vào kho</Button><p className="small-note">Cặp tự nhập lưu theo bộ lọc; nếu chọn “Tất cả”, mặc định là Đời sống · Trung bình.</p>
      </details>
      <label>Tìm trong kho<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nhập một từ khóa…"/></label>
      <p>{filtered.length} cặp phù hợp</p>
      <div className="spy-word-list">{filtered.slice(currentPage*6,currentPage*6+6).map(pair=>{
        const selected=setup.wordMode==='custom'&&setup.civilianWord===pair.first&&setup.spyWord===pair.second;
        return <article key={pair.id} className={selected?'is-selected':''}>
          <p className="spy-word-tags">{wordTopics[pair.topic]} · {wordLevels[pair.level]}<small>{pair.source==='built-in'?'Có sẵn':pair.source==='gemini'?'Gemini':'Tự nhập'}</small></p>
          <h4><span>{pair.first}</span><span aria-hidden="true">↔</span><span>{pair.second}</span></h4>
          <details><summary>Điểm chung & khác biệt</summary><p><b>Chung:</b> {pair.common||'Chưa ghi.'}</p><p><b>Khác:</b> {pair.difference||'Chưa ghi.'}</p></details>
          <div className="spy-actions"><Button size="sm" aria-pressed={selected} onClick={()=>usePair(pair)} aria-label={`Dùng cặp ${pair.first} và ${pair.second}`}>{selected?'Đang chọn':'Dùng cặp này'}</Button>{pair.source!=='built-in'&&<Button size="sm" variant="ghost" disabled={saving} onClick={async()=>{setSaving(true);try{const next=wordsRef.current.filter(p=>p.id!==pair.id);await db.settings.put({key:libraryKey,value:next});wordsRef.current=next;setPrivateWords(next);syncPool(next);}catch{setError('Không xóa được cặp từ.');}finally{setSaving(false);}}}>Xóa khỏi kho</Button>}</div>
        </article>;
      })}</div>
      {!filtered.length&&<p>Không có cặp phù hợp. Đổi bộ lọc hoặc thêm cặp mới.</p>}
      <div className="spy-actions"><Button variant="secondary" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Trang trước</Button><span>Trang {currentPage+1}/{pages}</span><Button variant="secondary" disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>Trang sau</Button></div>
    </div>}
    <details ref={geminiPanel} className="spy-gemini"><summary><Sparkles size={18}/> Gemini · Tạo cặp từ ngoài kho</summary>
      <p>Chọn chủ đề và mức độ ở trên, rồi nhờ Gemini đề xuất. Chỉ gửi yêu cầu tạo từ; không gửi tên người chơi hay ghi chú ván.</p>
      <label>Số cặp muốn tạo<input type="number" min={1} max={10} value={count} onChange={e=>setCount(Number(e.target.value))}/></label><label>Ý tưởng thêm (tùy chọn)<input maxLength={300} value={extra} onChange={e=>setExtra(e.target.value)} placeholder="Ví dụ: món ăn đường phố Việt Nam"/></label>
      <p className="small-note">Cần mạng để tạo từ mới. Kho có sẵn và các cặp đã lưu vẫn dùng được offline.</p>
      <Button disabled={busy||!online||!loaded} onClick={()=>void generate()}><Sparkles size={18}/>{busy?'Đang nhờ Gemini…':'Tạo cặp từ bằng Gemini'}</Button>{busy&&<Button variant="ghost" onClick={()=>controller.current?.abort()}>Dừng tạo</Button>}
      {!online&&<p>Đang offline. Hãy dùng kho từ hoặc tự nhập.</p>}
      {generated.length>0&&<div className="spy-generated"><h4>Cặp Gemini đề xuất · Xem trước khi lưu</h4>{generated.map(pair=><article key={pair.id}><strong>{pair.first} / {pair.second}</strong><p><b>Chung:</b> {pair.common}</p><p><b>Khác:</b> {pair.difference}</p><div className="spy-actions"><Button variant="secondary" disabled={saving||all.some(p=>pairSignature(p)===pairSignature(pair))} onClick={()=>void savePairs([pair])}>Lưu cặp này</Button><Button onClick={()=>usePair(pair)}>Dùng cho ván này</Button></div></article>)}</div>}
    </details>
    {message&&<p className="spy-library-message" role="status">{message}</p>}{error&&<p className="notice" role="alert">{error}</p>}
  </section>;
}
