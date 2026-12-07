import { useEffect, useLayoutEffect, useRef } from 'react';
import { Button } from '../ui/button';
import type { SpyGame, SpyPlayer } from '../../../shared/games/spy-moderator';

export function SpyWordCard({game,player,onClose}:{game:SpyGame;player:SpyPlayer;onClose:(seen:boolean)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null),close=useRef(onClose);close.current=onClose;
  useLayoutEffect(()=>{const element=dialog.current;element?.showModal();return()=>element?.close();},[]);
  useEffect(()=>{
    const hide=()=>{if(document.hidden)close.current(false);};
    document.addEventListener('visibilitychange',hide);
    return()=>document.removeEventListener('visibilitychange',hide);
  },[]);
  const white=player.role==='white';
  const word=game.words?.[player.role==='spy'?'spy':'civilian']??'';
  const wordSize=Math.min(6.5,Math.max(1.7,80/Math.max(1,[...word].length)));
  return <dialog ref={dialog} className="spy-word-dialog" aria-labelledby="spy-card-name" onCancel={event=>{event.preventDefault();onClose(false);}}>
    <div className="spy-open-card">{white?<><strong>Bạn là Kẻ Trắng</strong><p>Bạn không có từ khóa. Hãy nghe gợi ý của mọi người.</p></>:<strong className="spy-secret-word" style={{fontSize:`clamp(1.7rem, 19vw, ${wordSize}rem)`}}>{word}</strong>}</div>
    <h2 id="spy-card-name">Thẻ của {player.name}</h2>
    <p>Ghi nhớ, rồi úp thẻ trước khi đưa máy cho người khác.</p>
    <Button autoFocus onClick={()=>onClose(true)}>Úp thẻ · Đã xem</Button>
  </dialog>;
}
