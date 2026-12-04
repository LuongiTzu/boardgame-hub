import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Play, Sparkles, Shuffle, X } from 'lucide-react';
import { db } from '../../lib/db';
import { Button } from '../ui/button';
import type { SpySetup } from '../../../shared/games/spy-setup';
import { rollSpyWordPreview } from '../../../shared/games/spy-moderator';
import { SpyWordPreview } from './SpyWordPreview';
import { builtInSpyWords, filterSpyWords, mergeSpyWords, pairSignature, validWordPair, wordTopics, wordLevels, type SpyWordPair, type WordTopic, type WordLevel } from '../../../shared/games/spy-words';

const libraryKey='spy-word-library-v1';
const batchSize=20;
export function SpyWordLibrary({setup,onChange,onPlay,playError,playDisabled=false}:{setup:SpySetup;onChange:(setup:SpySetup)=>void;onPlay:(setup:SpySetup)=>void;playError?:string;playDisabled?:boolean}) {
  const [privateWords,setPrivateWords]=useState<SpyWordPair[]>([]),[loaded,setLoaded]=useState(false);
  const [visible,setVisible]=useState(false),[query,setQuery]=useState(''),[visibleCount,setVisibleCount]=useState(batchSize);
  const [libraryOpen,setLibraryOpen]=useState(false);
  const libraryScroll=useRef<HTMLDivElement>(null),loadMore=useRef<HTMLDivElement>(null);
  const [common,setCommon]=useState(''),[difference,setDifference]=useState('');
  const [message,setMessage]=useState(''),[error,setError]=useState('');
  const [count,setCount]=useState(5),[extra,setExtra]=useState('');
  const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[generated,setGenerated]=useState<SpyWordPair[]>([]);
  const [online,setOnline]=useState(navigator.onLine);
  const live=useRef(true),controller=useRef<AbortController | undefined>(undefined);
  const geminiPanel=useRef<HTMLDetailsElement>(null),customEditor=useRef<HTMLDetailsElement>(null),customInput=useRef<HTMLInputElement>(null),libraryDialog=useRef<HTMLDialogElement>(null);
  const latest=useRef({setup,onChange});latest.current={setup,onChange};
  const wordsRef=useRef(privateWords);wordsRef.current=privateWords;
  const all=useMemo(()=>mergeSpyWords(builtInSpyWords,privateWords),[privateWords]);
  const topic=setup.wordTopic??'all',level=setup.wordLevel??'all';
  const eligible=useMemo(()=>filterSpyWords(all,topic,level),[all,topic,level]);
  const filtered=useMemo(()=>filterSpyWords(eligible,'all','all',query),[eligible,query]);
  const shownCount=Math.min(visibleCount,filtered.length),hasMore=shownCount<filtered.length;
  const changeFilter=(changes:Partial<SpySetup>)=>syncPool(privateWords,changes);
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
  useEffect(()=>{
    setVisibleCount(batchSize);
    if(libraryScroll.current)libraryScroll.current.scrollTop=0;
  },[topic,level,query,libraryOpen]);
  useEffect(()=>{
    const root=libraryScroll.current,target=loadMore.current;
    if(!libraryOpen||!hasMore||!root||!target||typeof IntersectionObserver==='undefined')return;
    let active=true;
    const observer=new IntersectionObserver(entries=>{
      if(active&&entries.some(entry=>entry.isIntersecting)){
        active=false;
        observer.disconnect();
        setVisibleCount(count=>Math.min(count+batchSize,filtered.length));
      }
    },{root,rootMargin:'0px 0px 160px 0px'});
    observer.observe(target);
    return()=>{active=false;observer.disconnect();};
  },[libraryOpen,hasMore,visibleCount,filtered]);
  const usePair=(pair:SpyWordPair)=>{
    const current=latest.current.setup;latest.current.onChange({...current,wordMode:'custom',wordPreview:undefined,civilianWord:pair.first,spyWord:pair.second});
    setCommon(pair.common);setDifference(pair.difference);setMessage(`Đã chọn “${pair.first} / ${pair.second}” cho ván tiếp theo.`);
    libraryDialog.current?.close();setVisible(true);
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
    if(!extra.trim()){setError('Nhập mô tả chủ đề để Gemini tạo danh sách từ.');return;}
    if(!Number.isInteger(count)||count<1||count>10){setError('Chọn từ 1 đến 10 cặp.');return;}
    setBusy(true);const abort=new AbortController();controller.current=abort;
    const timer=setTimeout(()=>abort.abort(),55_000);
    try{
      const response=await fetch('/api/spy/words',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({topic,level,count,extra}),signal:abort.signal});
      const data=await response.json() as {pairs?:unknown;error?:string};
      if(!response.ok)throw Error(data.error??'Không tạo được cặp từ.');
      const pairs=Array.isArray(data.pairs)?mergeSpyWords([],data.pairs.filter(validWordPair)):[];
      if(!pairs.length)throw Error('Gemini chưa trả về cặp từ hợp lệ.');
      if(live.current){setGenerated(pairs);setMessage(`Đã nhận ${pairs.length} cặp theo chủ đề “${extra.trim()}”. Hãy chọn một cặp.`);}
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
      <Button variant="secondary" onClick={()=>{setVisible(true);libraryDialog.current?.showModal();setLibraryOpen(true);}}><Eye size={18}/>Chọn từ trong kho</Button>
      <Button variant="secondary" onClick={editWords}>Tự nhập cặp từ</Button>
      <Button variant="secondary" onClick={()=>{if(geminiPanel.current){geminiPanel.current.open=true;geminiPanel.current.scrollIntoView({block:'start',behavior:'smooth'});}}}><Sparkles size={18}/>Tạo từ mới bằng Gemini</Button>
    </div>
    {visible&&<details ref={customEditor} className="spy-custom-editor"><summary>Tự nhập / chỉnh sửa cặp từ</summary>
      <h4>Tự nhập hoặc chỉnh cặp đang chọn</h4><div className="spy-word-pair"><label>Từ của Dân thường<input ref={customInput} maxLength={80} value={setup.civilianWord} onChange={e=>{onChange({...setup,wordMode:'custom',wordPreview:undefined,civilianWord:e.target.value});setCommon('');setDifference('');}}/></label><label>Từ của Gián điệp<input maxLength={80} value={setup.spyWord} onChange={e=>{onChange({...setup,wordMode:'custom',wordPreview:undefined,spyWord:e.target.value});setCommon('');setDifference('');}}/></label></div>
      <div className="spy-word-pair"><label>Điểm chung (tùy chọn)<input maxLength={300} value={common} onChange={e=>setCommon(e.target.value)}/></label><label>Khác biệt (tùy chọn)<input maxLength={300} value={difference} onChange={e=>setDifference(e.target.value)}/></label></div>
      <div className="spy-actions"><Button variant="secondary" disabled={!loaded||saving} onClick={addCustom}>Lưu cặp tự nhập vào kho</Button><Button disabled={playDisabled||!!playError} onClick={()=>onPlay({...setup,wordMode:'custom',wordPreview:undefined})}><Play size={18}/>Chơi ngay</Button></div>
      {playError&&<p className="small-note">{playError}</p>}
      <p className="small-note">Cặp tự nhập lưu theo bộ lọc; nếu chọn “Tất cả”, mặc định là Đời sống · Trung bình.</p>
      </details>}
    <dialog ref={libraryDialog} className="spy-library-dialog" aria-label="Chọn cặp từ trong kho" onClose={()=>setLibraryOpen(false)}>
      <header><div><h3>Chọn cặp từ trong kho</h3><p>{filtered.length} cặp phù hợp</p></div><Button variant="ghost" aria-label="Đóng kho từ" onClick={()=>libraryDialog.current?.close()}><X size={20}/></Button></header>
      <div className="spy-library-controls"><label>Tìm từ<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nhập một từ khóa…"/></label>
      <label>Chủ đề<select aria-label="Chủ đề trong kho" value={topic} onChange={e=>changeFilter({wordTopic:e.target.value as WordTopic|'all'})}><option value="all">Tất cả chủ đề</option>{Object.entries(wordTopics).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Mức độ<select aria-label="Mức độ trong kho" value={level} onChange={e=>changeFilter({wordLevel:e.target.value as WordLevel|'all'})}><option value="all">Tất cả mức độ</option>{Object.entries(wordLevels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>
      <div ref={libraryScroll} className="spy-library-scroll" tabIndex={0} role="region" aria-label="Danh sách cặp từ"><table className="spy-library-table"><thead><tr><th>Cặp từ</th><th>Chủ đề</th><th>Mức độ</th><th>Điểm chung</th><th>Khác biệt</th><th>Chọn</th></tr></thead><tbody>{filtered.slice(0,visibleCount).map(pair=>{
        const selected=setup.wordMode==='custom'&&setup.civilianWord===pair.first&&setup.spyWord===pair.second;
        return <tr key={pair.id} className={selected?'is-selected':''}><td data-label="Cặp từ"><strong>{pair.first} ↔ {pair.second}</strong><small>{pair.source==='built-in'?'Có sẵn':pair.source==='gemini'?'Gemini':'Tự nhập'}</small></td><td data-label="Chủ đề">{wordTopics[pair.topic]}</td><td data-label="Mức độ">{wordLevels[pair.level]}</td><td data-label="Điểm chung">{pair.common||'Chưa ghi.'}</td><td data-label="Khác biệt">{pair.difference||'Chưa ghi.'}</td><td data-label="Thao tác"><Button size="sm" aria-pressed={selected} onClick={()=>usePair(pair)} aria-label={`Dùng cặp ${pair.first} và ${pair.second}`}>{selected?'Đang chọn':'Chọn'}</Button>{pair.source!=='built-in'&&<Button size="sm" variant="ghost" disabled={saving} onClick={async()=>{setSaving(true);try{const next=wordsRef.current.filter(p=>p.id!==pair.id);await db.settings.put({key:libraryKey,value:next});wordsRef.current=next;setPrivateWords(next);syncPool(next);}catch{setError('Không xóa được cặp từ.');}finally{setSaving(false);}}}>Xóa</Button>}</td></tr>;
      })}</tbody></table>{hasMore&&<div ref={loadMore} className="spy-library-more"><Button variant="secondary" onClick={()=>setVisibleCount(count=>Math.min(count+batchSize,filtered.length))}>Xem thêm cặp từ</Button></div>}</div>
      {!filtered.length&&<p>Không có cặp phù hợp. Đổi bộ lọc hoặc thêm cặp mới.</p>}
      <p className="small-note" role="status">Đang hiển thị {shownCount}/{filtered.length} cặp{hasMore?' · Cuộn xuống để xem thêm.':filtered.length?' · Đã hiển thị tất cả.':''}</p>
    </dialog>
    <details ref={geminiPanel} className="spy-gemini"><summary><Sparkles size={18}/> Gemini · Tạo cặp từ ngoài kho</summary>
      <p>Mô tả chủ đề bạn muốn chơi. Gemini sẽ tạo một danh sách cặp từ để bạn chọn. Không gửi tên người chơi hay ghi chú ván.</p>
      <label>Mô tả chủ đề<input maxLength={300} value={extra} onChange={e=>setExtra(e.target.value)} placeholder="Ví dụ: tình yêu, hẹn hò và những tình huống hài hước"/></label>
      <div className="spy-word-filters"><label>Phong cách<select aria-label="Mức độ Gemini" value={level} onChange={e=>changeFilter({wordLevel:e.target.value as WordLevel|'all'})}><option value="all">Bất kỳ</option>{Object.entries(wordLevels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>Số cặp muốn tạo<input type="number" min={1} max={10} value={count} onChange={e=>setCount(Number(e.target.value))}/></label></div>
      <p className="small-note">Cần mạng để tạo từ mới. Kho có sẵn và các cặp đã lưu vẫn dùng được offline.</p>
      <Button disabled={busy||!online||!loaded} onClick={()=>void generate()}><Sparkles size={18}/>{busy?'Đang nhờ Gemini…':'Tạo cặp từ bằng Gemini'}</Button>{busy&&<Button variant="ghost" onClick={()=>controller.current?.abort()}>Dừng tạo</Button>}
      {!online&&<p>Đang offline. Hãy dùng kho từ hoặc tự nhập.</p>}
      {generated.length>0&&<div className="spy-generated"><h4>Danh sách Gemini đề xuất · Chọn một cặp</h4><div className="spy-library-scroll"><table className="spy-library-table"><thead><tr><th>Cặp từ</th><th>Điểm chung</th><th>Khác biệt</th><th>Chọn</th></tr></thead><tbody>{generated.map(pair=><tr key={pair.id}><td data-label="Cặp từ"><strong>{pair.first} ↔ {pair.second}</strong></td><td data-label="Điểm chung">{pair.common}</td><td data-label="Khác biệt">{pair.difference}</td><td data-label="Thao tác"><Button onClick={()=>usePair(pair)}>Dùng cho ván này</Button><Button size="sm" variant="secondary" disabled={saving||all.some(p=>pairSignature(p)===pairSignature(pair))} onClick={()=>void savePairs([pair])}>Lưu vào kho</Button></td></tr>)}</tbody></table></div></div>}
    </details>
    {message&&<p className="spy-library-message" role="status">{message}</p>}{error&&<p className="notice" role="alert">{error}</p>}
  </section>;
}
