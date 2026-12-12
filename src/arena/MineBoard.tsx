import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bomb, Flag, RotateCcw, Shovel, Timer, Volume2, VolumeX, X } from 'lucide-react';
import { levels, mineCounts, type Mines, type Move, type Round } from '../../shared/arena-games';
import { mineSoundEnabled } from './mine-sound';

type Props = { board: Mines; round: Round; disabled: boolean; elapsed: number; move: (m: Move) => void };

export default function MineBoard({board, round, disabled, elapsed, move}: Props) {
  const [selected, select] = useState<number | null>(null);
  const [sound, setSound] = useState(mineSoundEnabled);
  const grid = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const opened = Object.keys(board.clues).length;
  const hit = board.hit !== undefined;
  const seconds = Math.ceil(Math.max(0, round.seconds * 1000 - elapsed) / 1000);
  const remainingFlags = mineCounts[round.level] - board.flags.length;
  const flagged = selected !== null && board.flags.includes(selected);
  useEffect(() => {
    if (disabled || hit) select(null);
  }, [disabled, hit]);
  useEffect(() => {
    if (selected !== null) menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
  }, [selected]);
  function cancel() {
    if (selected !== null) grid.current?.querySelector<HTMLButtonElement>('[data-cell="' + selected + '"]')?.focus({preventScroll:true});
    select(null);
  }
  return <section className="mine-game" aria-label="Bàn dò mìn">
    <div className="mine-bar">
      <strong>{levels[round.level]}</strong>
      <span aria-label={remainingFlags + ' cờ còn lại'}><Flag/> {remainingFlags}</span>
      <span aria-label={seconds + ' giây còn lại'}><Timer/> {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
      <button aria-label={sound ? 'Tắt âm thanh dò mìn' : 'Bật âm thanh dò mìn'} aria-pressed={sound} onClick={() => {
        localStorage.setItem('arena.mineSound', sound ? 'off' : 'on'); setSound(!sound);
      }}>{sound ? <Volume2/> : <VolumeX/>}</button>
    </div>
    <p>{opened ? 'Đào hết ô an toàn để về đích. Con số cho biết số mìn ở các ô liền kề.' : 'Chạm ô bất kỳ rồi chọn xẻng để mở vùng an toàn đầu tiên.'}</p>
    <div className="mine-field-wrap">
      <div ref={grid} className="arena-mines" style={{gridTemplateColumns: 'repeat(' + board.n + ', 1fr)'}}>
        {Array.from({length:board.n ** 2}, (_, i) => {
          const clue = board.clues[i], flag = board.flags.includes(i);
          const mine = board.revealedMines?.includes(i) || i === board.hit;
          const label = mine ? 'mìn' : clue !== undefined ? clue + ' mìn lân cận' : flag ? 'đã cắm cờ' : 'chưa mở';
          return <button key={i} data-cell={i} data-dark={(Math.floor(i / board.n) + i % board.n) % 2 === 1 || undefined}
            data-open={clue !== undefined || undefined} data-clue={clue} data-mine={mine || undefined}
            data-hit={i === board.hit || undefined} data-selected={i === selected || undefined}
            style={mine ? {'--mine-color': ['#ff809b','#ffba55','#76d6d0','#c89dff'][i % 4]} as CSSProperties : undefined}
            aria-label={`Hàng ${Math.floor(i / board.n) + 1}, cột ${i % board.n + 1}, ${label}`}
            disabled={disabled || hit || clue !== undefined}
            onClick={() => select(i === selected ? null : i)}>
            {mine ? <Bomb/> : flag ? <Flag/> : clue || ''}
          </button>;
        })}
      </div>
      {selected !== null && !disabled && !hit && <div ref={menu} className="mine-tools" role="group" aria-label="Thao tác trên ô"
        onKeyDown={e => { if (e.key === 'Escape') cancel(); }}
        style={{left:`clamp(69px, ${100 * (selected % board.n + .5) / board.n}%, calc(100% - 69px))`,
          top: 100 * (Math.floor(selected / board.n) + (selected < board.n * 2 ? 1 : 0)) / board.n + '%',
          transform: selected < board.n * 2 ? 'translate(-50%, 3px)' : 'translate(-50%, calc(-100% - 3px))'}}>
        <button aria-label="Đào ô" title="Đào ô" disabled={flagged} onClick={() => { move({a:selected}); select(null); }}><Shovel/></button>
        <button aria-label={flagged ? 'Gỡ cờ' : 'Cắm cờ'} title={flagged ? 'Gỡ cờ' : 'Cắm cờ'} disabled={!opened || (!flagged && !remainingFlags)}
          onClick={() => { move({a:selected,b:1}); cancel(); }}><Flag/></button>
        <button aria-label="Hủy chọn" title="Hủy chọn" onClick={cancel}><X/></button>
      </div>}
    </div>
    {hit && <div className="mine-alert" role="alert"><Bomb/><div><strong>Trúng mìn!</strong><p>Bạn có thể thử bàn mới trong thời gian còn lại.</p></div>
      <button disabled={disabled} onClick={() => move({a:-1})}><RotateCcw size={18}/> Chơi lại</button></div>}
  </section>;
}
