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
      front={<><img src={gameId === 'spy' ? '/spy.jpg' : '/masoi.jpg'} alt="" className="private-card-cover"/><span className="private-card-caption">Chạm hoặc kéo để mở thẻ</span></>}
      back={<div className={`private-card-content ${gameId === 'werewolf' ? 'private-card-wolf' : 'private-card-spy'}`} style={secret.role ? roleThemeStyle(secret.role) : undefined}>
        {gameId === 'werewolf' && <div className="private-card-scene"><img src={secret.image} alt=""/></div>}
        <div className="private-card-copy"><h2>{secret.title}</h2>{secret.detail && <p>{secret.detail}</p>}<small>Chạm để úp thẻ</small></div>
      </div>}/>
    {flipped && <Button variant="secondary" onClick={() => setFlipped(false)}>Úp thẻ</Button>}
  </section>;
}
