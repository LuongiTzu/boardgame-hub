import { useEffect, useState, type ReactNode } from 'react';
import { Eye, LockKeyhole, Monitor, Moon, Radio, Shield, Smartphone } from 'lucide-react';
import { games, modes, gameById, type GameDefinition, type GameId, type PlayMode } from '../../shared/catalog';
import { Button } from './ui/button';
import { WolfArt } from './WolfArt';
import { WerewolfModerator } from './WerewolfModerator';
import { SpyModerator } from './spy/SpyModerator';

type Selection = { gameId?: GameId; mode?: PlayMode };
function readSelection(): Selection {
  const params = new URLSearchParams(location.search);
  const game = gameById(params.get('game'));
  const mode = params.get('mode');
  // Old invitations keep working without a game/mode query string.
  if (params.has('room')) return { gameId: game?.id ?? 'werewolf', mode: 'multiplayer' };
  return { gameId: game?.id, mode: game && (mode === 'moderator' || mode === 'multiplayer') ? mode : undefined };
}
function SpyArt() {
  return <svg className="wolf-art spy-art" viewBox="0 0 480 350" role="img" aria-label="Một người giấu mặt giữa những hồ sơ bí mật">
    <defs><radialGradient id="spy-glow"><stop stopColor="#6d617b"/><stop offset="1" stopColor="#302b3e"/></radialGradient></defs>
    <rect width="480" height="350" fill="url(#spy-glow)"/>
    <circle cx="245" cy="164" r="105" fill="none" stroke="#b6a1c4" opacity=".3"/>
    <circle cx="245" cy="164" r="126" fill="none" stroke="#b6a1c4" opacity=".12"/>
    <g transform="rotate(-14 120 160)"><rect x="54" y="98" width="100" height="142" rx="10" fill="#7a7388"/><rect x="64" y="108" width="80" height="122" rx="5" fill="#b8adc7"/><path d="M80 196h48m-48 12h34" stroke="#655974" strokeWidth="4"/><circle cx="104" cy="153" r="20" fill="#8b7e9d"/></g>
    <g transform="rotate(13 360 160)"><rect x="322" y="104" width="94" height="140" rx="10" fill="#8f849e"/><path d="m339 124 59 0m-59 12h42m-42 64h59m-59 12h36" stroke="#c1b6cf" strokeWidth="4"/><circle cx="367" cy="169" r="16" fill="#b6a9c7"/></g>
    <path fill="#171724" d="m173 296 17-63 37-18h35l34 18 23 63z"/>
    <path fill="#b4a8c1" d="m213 164 66 0-8 44-24 23-25-23z"/>
    <path fill="#252132" d="m196 155 15-59 62-3 19 62 25 9-136 0z"/>
    <path fill="#d8c6a3" d="m212 132 73 0 5 16-82 0z"/>
    <path fill="#252132" d="m211 174 33 0 4 10 4-10h28l-5 20h-19l-10-8-11 8h-18z"/>
    <path fill="#71667f" d="m226 227 20 21-12 40-27-52zm36 0-16 21 13 40 27-52z"/>
    <path stroke="#a89abb" strokeWidth="2" d="M36 61h19m-9-9v19m352 193h19m-9-9v19"/>
  </svg>;
}

export function GameHub({ renderOnline }: { renderOnline(game: GameDefinition): ReactNode }) {
  const [selection, setSelection] = useState<Selection>(readSelection);
  const game = gameById(selection.gameId);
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
      <div className="intro"><div><p className="eyebrow">TỐI NAY, CHƠI GÌ?</p><h1>Một chỗ hẹn.<br/><span>Nhiều cuộc vui.</span></h1><p>Chọn game của nhóm, rồi chọn cách chơi.<br/>Một người điều hành hay mỗi người một màn hình?</p></div><div className="intro-note"><span>✦</span><p>Game bạn thích.<br/>Cách chơi bạn chọn.<br/><b>Hẹn cả hội vào ván!</b></p></div></div>
      <div className="section-title"><h2>Chọn game của bạn</h2><span>2 game · 2 cách chơi</span></div>
      <div className="catalog-grid">{games.map(item => <article key={item.id} className={`game-feature catalog-card catalog-${item.id}`}>
        <div className="game-art"><div className="game-tags"><span className="tag tag-light">{item.id === 'werewolf' ? 'MA SÓI' : 'KẺ GIÁN ĐIỆP'}</span><span className="tag">2 CHẾ ĐỘ</span></div>{item.id === 'werewolf' ? <WolfArt/> : <SpyArt/>}<span className="art-caption">{item.tagline}</span></div>
        <div className="game-description"><h2>{item.name}</h2><p>{item.description}</p><div className="game-meta"><span><Shield size={16}/> Quản trò</span><span><Smartphone size={16}/> Nhiều người chơi</span></div><Button className="full-width" variant={item.id === 'werewolf' ? 'default' : 'secondary'} onClick={() => choose({ gameId: item.id })}>Chọn {item.name}</Button></div>
      </article>)}</div>
    </> : <>
      <nav className="hub-breadcrumb" aria-label="Vị trí trong thư viện game"><button onClick={() => choose({})}>Thư viện game</button><span>/</span><button onClick={() => choose({ gameId: game.id })} aria-current={!selection.mode ? 'page' : undefined}>{game.name}</button>{selection.mode && <><span>/</span><span aria-current="page">{selection.mode === 'moderator' ? 'Quản trò' : 'Nhiều người chơi'}</span></>}</nav>
      <div className="page-intro game-title"><span className={`game-symbol game-symbol-${game.id}`}>{game.id === 'werewolf' ? <Moon size={28}/> : <Eye size={28}/>}</span><div><p className="eyebrow">{selection.mode ? 'CÁCH CHƠI CỦA NHÓM' : 'CHỌN CÁCH CHƠI'}</p><h1>{game.name}</h1><p>{selection.mode ? modes.find(mode => mode.id === selection.mode)?.subtitle : 'Cả hai chế độ đều có quản trò điều hành.'}</p></div></div>
      {!selection.mode ? <div className="mode-grid">{modes.map(mode => <article className="panel mode-card" key={mode.id}><span className="mode-icon">{mode.id === 'moderator' ? <Monitor size={28}/> : <Smartphone size={28}/>}</span><h2>{mode.name}</h2><p className="mode-subtitle">{mode.subtitle}</p><p>{mode.description}</p><ul>{mode.features.map(feature => <li key={feature}>{feature}</li>)}</ul><Button className="full-width" variant={mode.id === 'moderator' ? 'secondary' : 'default'} onClick={() => choose({ gameId: game.id, mode: mode.id })}>Chọn {mode.name.toLocaleLowerCase('vi')}</Button></article>)}</div>
      : selection.mode === 'moderator' ? game.id === 'werewolf' ? <WerewolfModerator/> : <SpyModerator/>
      : game.multiplayer === 'prototype' ? <div className="online-setup"><div className="panel online-description"><Radio size={28}/><h2>Quản trò điều hành.<br/>Cả nhóm cùng kết nối.</h2><p>Bạn tạo phòng để làm quản trò. Bạn bè dùng link hoặc mã QR để vào phòng trên điện thoại riêng.</p><div className="feature-rule"><LockKeyhole size={19}/><p>Thông tin riêng chỉ hiện cho đúng người.<br/><span>Quản trò vẫn quyết định chuyển lượt.</span></p></div><div className="notice">Ma Sói online đang dùng bộ luật thử nghiệm hiện có. Bộ luật chính thức của nhóm sẽ được cập nhật sau.</div></div>{renderOnline(game)}</div>
      : <section className="panel coming-soon"><span className="mode-icon"><Smartphone size={30}/></span><h2>Kẻ gián điệp · Nhiều người chơi</h2><p>Chế độ này đang được chuẩn bị. Phòng chơi, nội dung riêng trên mỗi màn hình và thao tác của quản trò sẽ được bổ sung sau khi chốt luật.</p><p>Hiện chưa thể tạo phòng hoặc bắt đầu ván Kẻ gián điệp.</p><Button variant="secondary" onClick={() => choose({ gameId: game.id, mode: 'moderator' })}>Chuẩn bị danh sách với quản trò</Button><Button variant="ghost" onClick={() => choose({ gameId: game.id })}>Đổi chế độ</Button></section>}
    </>}
  </section>;
}
