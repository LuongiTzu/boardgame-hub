import { useState } from 'react';
import { Pause, Play, RotateCcw, Sun } from 'lucide-react';
import type { ModeratorGame } from '../../../shared/games/werewolf-moderator';
import { Button } from '../ui/button';
import { HangingChoice } from './HangingChoice';
import { morningImage } from '../../../shared/memes';

export function ModeratorMorning({game, remaining, onUpdate, onStart, onHang}: {
  game: ModeratorGame; remaining: number; onUpdate: (game: ModeratorGame) => void;
  onStart: (seconds: number, duration: number) => void; onHang: (id: string | null) => void;
}) {
  const [minutes, setMinutes] = useState(Math.floor(game.timer.duration / 60));
  const [seconds, setSeconds] = useState(game.timer.duration % 60);
  const running = !!game.timer.deadline;
  const total = minutes * 60 + seconds;
  const valid = Number.isInteger(total) && Number.isInteger(minutes) && Number.isInteger(seconds) && minutes >= 0 && minutes <= 60 && seconds >= 0 && seconds < 60 && total > 0 && total <= 3600;
  const configure = (m: number, s: number) => {
    setMinutes(m); setSeconds(s);
    if (Number.isInteger(m) && Number.isInteger(s) && m >= 0 && s >= 0 && s < 60 && m * 60 + s > 0 && m * 60 + s <= 3600)
      onUpdate({...game, timer:{duration:m*60+s, remaining:(m*60+s)*1000, rang:false}});
  };
  const display = Math.max(0, Math.ceil(remaining / 1000));
  const morningArt = morningImage(game.deathsLastNight.length, `${game.day}:${[...game.deathsLastNight].sort().join(':')}`);
  return <>
    <div className="morning-art" aria-hidden="true" style={{backgroundImage:`url("${morningArt}")`}}><img src={morningArt} alt="" /></div>
    <div className="morning-result" aria-live="polite"><p className="eyebrow"><Sun size={16}/> BÌNH MINH · NGÀY {game.day}</p>
      <h3>{game.deathsLastNight.length ? 'Đêm qua ai đã chết?' : 'Đêm qua không ai chết'}</h3>
      {game.deathsLastNight.length > 0 && <ul className="morning-deaths">{game.deathsLastNight.map(id => <li key={id}>{game.players.find(p=>p.id===id)?.name}<span>Đã chết</span></li>)}</ul>}
      {game.shamanTarget && <p>{game.players.find(p=>p.id===game.shamanTarget)?.name}: được Thầy pháp phong ấn.</p>}
      {game.counts.arsonist > 0 && <p>Đã tẩm dầu: {game.players.filter(p=>p.alive&&game.oiled.includes(p.id)).length}/{game.players.filter(p=>p.alive).length} người còn sống.</p>}
      {game.deathsLastNight.some(id=>game.players.find(p=>p.id===id)?.role==='arsonist') && <p>Kẻ tẩm dầu đã chết.</p>}
    </div>
    <HangingChoice game={game} onCommit={onHang} />
    <section className="discussion-clock"><h3>Thảo luận buổi sáng</h3>
      <div className="clock-display" role="timer">{String(Math.floor(display/60)).padStart(2,'0')}<span>:</span>{String(display%60).padStart(2,'0')}</div>
      <p className="clock-state">{running?'ĐANG CHẠY':remaining===0?'HẾT GIỜ':remaining<game.timer.duration*1000?'ĐÃ TẠM DỪNG':'SẴN SÀNG'}</p>
      <div className="clock-presets">{[2,3,5].map(m=><button key={m} disabled={running} aria-pressed={game.timer.duration===m*60} onClick={()=>configure(m,0)}>{m} phút</button>)}</div>
      <div className="clock-editor"><label>Phút<input aria-label="Phút thảo luận" type="number" min="0" max="60" value={minutes} disabled={running} onChange={e=>configure(Number(e.target.value),seconds)}/></label><span>:</span><label>Giây<input aria-label="Giây thảo luận" type="number" min="0" max="59" value={seconds} disabled={running} onChange={e=>configure(minutes,Number(e.target.value))}/></label></div>
      {!valid && <p role="alert">Chọn thời gian từ 1 giây đến 60 phút.</p>}
      <div className="clock-controls">{running?<Button className="clock-pause" onClick={()=>onUpdate({...game,timer:{...game.timer,deadline:undefined,remaining}})}><Pause size={18}/> Tạm dừng</Button>:<Button disabled={!valid} className="clock-start" onClick={()=>onStart(remaining>0?remaining/1000:game.timer.duration,game.timer.duration)}><Play size={18}/>{remaining>0&&remaining<game.timer.duration*1000?'Tiếp tục':'Bắt đầu'}</Button>}
        <Button variant="secondary" className="clock-reset" onClick={()=>onUpdate({...game,timer:{...game.timer,deadline:undefined,remaining:game.timer.duration*1000,rang:false}})}><RotateCcw size={18}/> Reset</Button></div>
    </section>
  </>;
}
