import { useEffect, useState } from 'react';
import FlipCard from '../ui/FlipCard';
import { Button } from '../ui/button';
import type { OnlineView } from '../../../shared/online';
import { roleThemeStyle } from '../werewolf/RoleVisual';

export function PrivateCard({ secret, gameId, onSeen }: {
  secret: NonNullable<OnlineView['secret']>; gameId: OnlineView['gameId']; onSeen?: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const hide = () => { setFlipped(false); setGeneration(value => value + 1); };
    const visibility = () => { if (document.hidden) hide(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', hide);
    return () => { document.removeEventListener('visibilitychange', visibility); window.removeEventListener('blur', hide); };
  }, []);
  return <section className="private-card-area">
    <FlipCard key={generation} flipped={flipped} onFlipChange={value => { setFlipped(value); if (value) onSeen?.(); }}
      ariaLabel={flipped ? 'Úp thẻ bí mật' : 'Mở thẻ bí mật'} width={300} height={400}
      front={<><img src={gameId === 'spy' ? '/spy.jpg' : gameId === 'bingo' ? secret.image : '/masoi.jpg'} alt="" className="private-card-cover"/><span className="private-card-caption">Chạm hoặc kéo để mở thẻ</span></>}
      back={<div className={`private-card-content ${gameId === 'werewolf' ? 'private-card-wolf' : gameId === 'bingo' ? 'private-card-bingo' : 'private-card-spy'}`} style={secret.role ? roleThemeStyle(secret.role) : undefined}>
        {gameId === 'werewolf' && <div className="private-card-scene"><img src={secret.image} alt=""/></div>}
        <div className="private-card-copy"><h2>{secret.title}</h2>
          {gameId === 'bingo' && secret.hints ? <>
            <div className="private-card-bingo-hints">
              <div className="private-card-bingo-item"><span>1</span><div>{secret.hints[0]}</div></div>
              <div className="private-card-bingo-item"><span>2</span><div>{secret.hints[1]}</div></div>
            </div>
            <p className="small-note" style={{ fontSize: '.78rem' }}>Ghi nhớ 2 gợi ý thật này và úp thẻ lại. Khi đến lượt, có thể nói thật cả 2 hoặc bịa tối đa 1 gợi ý.</p>
          </> : secret.detail && <p>{secret.detail}</p>}
          {flipped && gameId === 'werewolf' && (!!secret.allies?.wolves.length || !!secret.allies?.lover || !!secret.history?.length) && <div className="private-card-notes">
            {!!secret.allies?.wolves.length && <p><strong>Đồng đội:</strong> {secret.allies.wolves.map(p=>`${p.name}${!p.alive?' (đã loại)':''}`).join(', ')}</p>}
            {secret.allies?.lover && <p><strong>Ghép đôi:</strong> {secret.allies.lover.name}{!secret.allies.lover.alive?' (đã loại)':''}</p>}
            {!!secret.history?.length && <section><h3>Kết quả riêng của bạn</h3>{secret.history.map((message,index)=><p key={index}>{message}</p>)}</section>}
          </div>}
          <small>Chạm để úp thẻ</small></div>
      </div>}/>
    {flipped && <Button variant="secondary" onClick={() => setFlipped(false)}>Úp thẻ</Button>}
  </section>;
}
