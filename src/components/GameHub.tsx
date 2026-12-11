import { useEffect, useState, type ReactNode } from 'react';
import { Eye, Lightbulb, LockKeyhole, Monitor, Moon, Radio, Shield, Smartphone } from 'lucide-react';
import { games, modes, gameById, type GameDefinition, type GameId, type PlayMode } from '../../shared/catalog';
import { Button } from './ui/button';
import { WerewolfModerator } from './WerewolfModerator';
import { SpyModerator } from './spy/SpyModerator';
import { BingoModerator } from './bingo/BingoModerator';

type Selection = { gameId?: GameId; mode?: PlayMode };
function readSelection(): Selection {
  const params = new URLSearchParams(location.search);
  const game = gameById(params.get('game'));
  const mode = params.get('mode');
  // Old invitations keep working without a game/mode query string.
  if (params.has('room')) return { gameId: game?.id ?? 'werewolf', mode: 'multiplayer' };
  if (game?.id === 'arena') return {gameId:'arena',mode:'multiplayer'};
  if (game?.id === 'bingo') return { gameId: game.id, mode: mode === 'multiplayer' || mode === 'moderator' ? 'multiplayer' : undefined };
  return { gameId: game?.id, mode: game && (mode === 'moderator' || mode === 'multiplayer') ? mode : undefined };
}
export function GameHub({ renderOnline }: { renderOnline(game: GameDefinition): ReactNode }) {
  const [selection, setSelection] = useState<Selection>(readSelection);
  const game = gameById(selection.gameId);
  useEffect(() => {
    document.body.dataset.game = game?.id ?? 'hub';
    return () => { delete document.body.dataset.game; };
  }, [game?.id]);
  useEffect(() => {
    const back = () => setSelection(readSelection());
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  const choose = (next: Selection) => {
    const query = new URLSearchParams();
    if (next.gameId) query.set('game', next.gameId);
    if (next.mode) query.set('mode', next.mode);
    history.pushState(null, '', query.size ? `/?${query}` : '/');
    setSelection(next);
  };
  return <section className="game-hub">
    {!game ? <>
      <div className="intro"><div><p className="eyebrow">TỐI NAY, CHƠI GÌ?</p><h1>Một chỗ hẹn.<br/><span>Nhiều cuộc vui.</span></h1><p>Chọn game của nhóm, rồi chọn cách chơi.<br/>Một người điều hành hay mỗi người một màn hình?</p></div></div>
      <div className="section-title"><h2>Chọn game của bạn</h2><span>{games.length} game · 2 cách chơi</span></div>
      <div className="catalog-grid">{games.map(item => <article key={item.id} className={`game-feature catalog-card catalog-${item.id}`}>
        <div className="game-art"><div className="game-tags"><span className="tag tag-light">{item.id === 'werewolf' ? 'MA SÓI' : item.id === 'spy' ? 'KẺ GIÁN ĐIỆP' : item.id==='arena'?'ĐẤU TRƯỜNG':'THẬT HAY XẠO'}</span><span className="tag">{(item.id === 'bingo'||item.id==='arena') ? '1 CHẾ ĐỘ' : '2 CHẾ ĐỘ'}</span></div><img className="catalog-cover" src={item.id === 'werewolf' ? '/masoi.jpg' : item.id === 'spy' ? '/spy.jpg' : item.id==='arena'?'/art/roles/day.webp':'/meme/meme%20(26).jpg'} alt={item.name} fetchPriority="high"/><span className="art-caption">{item.tagline}</span></div>
        <div className="game-description"><h2>{item.name}</h2><p>{item.description}</p><div className="game-meta">{item.id !== 'bingo' && item.id !== 'arena' && <span><Shield size={16}/> Quản trò</span>}<span><Smartphone size={16}/> Nhiều người chơi</span></div><Button className="full-width" variant={item.id === 'werewolf' ? 'default' : 'secondary'} onClick={() => choose(item.id === 'bingo' || item.id === 'arena' ? { gameId: item.id, mode: 'multiplayer' } : { gameId: item.id })}>Chọn {item.name}</Button></div>
      </article>)}</div>
    </> : <>
      <nav className="hub-breadcrumb" aria-label="Vị trí trong thư viện game"><button onClick={() => choose({})}>Thư viện game</button><span>/</span><button onClick={() => choose(game.id==='arena'?{gameId:'arena',mode:'multiplayer'}:{ gameId: game.id })} aria-current={!selection.mode ? 'page' : undefined}>{game.name}</button>{selection.mode && <><span>/</span><span aria-current="page">{selection.mode === 'moderator' ? 'Quản trò' : 'Nhiều người chơi'}</span></>}</nav>
      <div className="page-intro game-title"><span className={`game-symbol game-symbol-${game.id}`}>{game.id === 'werewolf' ? <Moon size={28}/> : game.id === 'spy' ? <Eye size={28}/> : <Lightbulb size={28}/>}</span><div><p className="eyebrow">{selection.mode ? 'CÁCH CHƠI CỦA NHÓM' : 'CHỌN CÁCH CHƠI'}</p><h1>{game.name}</h1><p>{selection.mode ? modes.find(mode => mode.id === selection.mode)?.subtitle : 'Cả hai chế độ đều có quản trò điều hành.'}</p></div></div>
      {!selection.mode ? <div className="mode-grid">{modes.filter(mode => game.id !== 'bingo' || mode.id === 'multiplayer').map(mode => <article className="panel mode-card" key={mode.id}><span className="mode-icon">{mode.id === 'moderator' ? <Monitor size={28}/> : <Smartphone size={28}/>}</span><h2>{mode.name}</h2><p className="mode-subtitle">{mode.subtitle}</p><p>{mode.description}</p><ul>{mode.features.map(feature => <li key={feature}>{feature}</li>)}</ul><Button className="full-width" variant={mode.id === 'moderator' ? 'secondary' : 'default'} onClick={() => choose({ gameId: game.id, mode: mode.id })}>Chọn {mode.name.toLocaleLowerCase('vi')}</Button></article>)}</div>
      : selection.mode === 'moderator' ? game.id === 'werewolf' ? <WerewolfModerator/> : game.id === 'spy' ? <SpyModerator/> : <BingoModerator/>
      : <div className="online-setup"><div className="panel online-description"><Radio size={28}/><h2>Quản trò điều hành.<br/>Cả nhóm cùng kết nối.</h2><p>Bạn tạo phòng để làm quản trò. Bạn bè dùng link hoặc mã QR để vào phòng trên điện thoại riêng.</p><div className="feature-rule"><LockKeyhole size={19}/><p>Thông tin riêng chỉ hiện cho đúng người.<br/><span>{game.id==='arena'?'Đủ suất là chốt vòng và tự chuyển tiếp.':'Quản trò vẫn quyết định chuyển lượt.'}</span></p></div></div>{renderOnline(game)}</div>}
    </>}
  </section>;
}
