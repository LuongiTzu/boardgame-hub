import { BingoAvatar, BingoAvatarPicker } from './BingoAvatar';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, Plus, RotateCcw, Timer, Trash2 } from 'lucide-react';
import { db } from '../../lib/db';
import { PrivateCard } from '../online/PrivateCard';
import { Button } from '../ui/button';
import { bingoCoverImage, currentBingoSpeakerId, createBingoGame, defaultBingoSetup, publishBingo, submitBingoGuess, type BingoSession } from '../../../shared/games/bingo';
import './bingo-moderator.css';

const storageKey = 'bingo-moderator-v1';

export function BingoModerator() {
  const [session, setSession] = useState<BingoSession>();
  const [showAnswer, setShowAnswer] = useState(false);
  const [status, setStatus] = useState('Đang tải…');
  const [error, setError] = useState('');
  const [openCard, setOpenCard] = useState<string>();
  const [guess, setGuess] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState('');
  const [fakeIndex, setFakeIndex] = useState<0 | 1>();
  const [fakeText, setFakeText] = useState('');
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const commit = (next: BingoSession) => {
    setSession(next);
    setStatus('Đang lưu…');
    queue.current = queue.current.catch(() => {}).then(async () => { await db.settings.put({ key: storageKey, value: next }); });
    void queue.current.then(() => setStatus('Đã lưu trên thiết bị')).catch(() => setStatus('Chưa lưu'));
  };

  useEffect(() => {
    void db.settings.get(storageKey).then(saved => {
      const data = saved?.value as BingoSession | undefined;
      if (data?.version === 1 && data.setup) {
        setSession(data);
        setStatus('Đã khôi phục trên thiết bị');
      } else {
        const setup = defaultBingoSetup();
        setup.players = Array.from({ length: 7 }, (_, index) => ({ id: crypto.randomUUID(), name: '' }));
        const value = { version: 1 as const, setup, undo: [] };
        setSession(value);
        setStatus('Đã sẵn sàng');
      }
    }).catch(() => setError('Không mở được dữ liệu đã lưu.'));
  }, []);

  if (!session) return <p>Đang mở dữ liệu…</p>;
  const game = session.game;
  const setup = session.setup;
  const changeSetup = (patch: Partial<typeof setup>) => {
    commit({ ...session, setup: { ...setup, ...patch } });
  };
  const changeCount = (count: number) => {
    const players = [...setup.players];
    while (players.length < count) players.push({ id: crypto.randomUUID(), name: '' });
    changeSetup({ count, players: players.slice(0, count), hints: [] });
  };
  const start = () => {
    try {
      setError('');
      setShowAnswer(false);
      commit({ ...session, game: createBingoGame(setup) });
      setOpenCard(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa bắt đầu được ván.');
    }
  };
  const newRound = () => {
    if (confirm('Chuẩn bị ván mới? Từ khóa và thẻ hiện tại sẽ bị đóng lại.')) {
      commit({ ...session, game: undefined });
      setOpenCard(undefined);
      setGuess('');
      setSelectedPlayer('');
    }
  };
  const publish = () => {
    if (!game) return;
    const player = game.players.find(item => item.id === (selectedPlayer || currentBingoSpeakerId(game)));
    if (!player) return;
    if (fakeIndex !== undefined && !fakeText.trim()) {
      setError('Nhập gợi ý giả trước khi công bố.');
      return;
    }
    const publication = publishBingo(player, fakeIndex, fakeText);
    const next = structuredClone(game);
    next.publications.push(publication);
    if (next.publications.length === next.players.length) next.phase = 'discussion';
    next.speakerIndex = (next.speakerIndex + 1) % next.players.length;
    next.log.push(`${player.name} công bố hai gợi ý.`);
    commit({ ...session, game: next });
    setSelectedPlayer('');
    setFakeIndex(undefined);
    setFakeText('');
  };
  const revealExtra = () => {
    if (!game || game.extraIndex >= game.extras.length) return;
    const next = structuredClone(game);
    next.extraIndex++;
    next.log.push(`Mở gợi ý bổ sung ${next.extraIndex}: ${next.extras[next.extraIndex - 1]}`);
    commit({ ...session, game: next });
  };
  const guessBingo = (playerId: string) => {
    if (!game) return;
    if (!guess.trim()) {
      setError('Nhập đáp án BINGO trước khi xác nhận.');
      return;
    }
    try {
      const next = submitBingoGuess(game, playerId, guess);
      commit({ ...session, game: next });
      setGuess('');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không xử lý được BINGO.');
    }
  };

  return <div className="bingo-moderator">
    <div className="bingo-heading"><h2>{game?.phase === 'ended' ? 'Kết quả ván Bingo' : game ? 'Bàn quản trò · Bingo' : 'Chuẩn bị đề Bingo'}</h2><span>{status}</span></div>
    {error && <p className="notice" role="alert">{error}</p>}
    {!game ? <section className="bingo-section">
      <h3>Từ khóa bí mật</h3>
      <label>Từ khóa<input maxLength={80} value={setup.keyword} onChange={e => changeSetup({ keyword: e.target.value })} placeholder="Ví dụ: Máy bán hàng" /></label>
      <label>Tên gọi tương đương / đáp án gần (mỗi dòng một tên)<textarea rows={3} value={setup.synonyms.join('\n')} onChange={e => changeSetup({ synonyms: e.target.value.split('\n') })} /></label>
      <h3>Số người chơi</h3>
      <label><select value={setup.count} onChange={e => changeCount(Number(e.target.value))}>{[4,5,6,7,8,9,10,11,12].map(count => <option key={count} value={count}>{count} người</option>)}</select></label>
      <div className="bingo-setup-grid">
        <div><h3>Người chơi</h3>{setup.players.map((player, index) => <div key={player.id}><label>Người {index + 1}<input maxLength={24} value={player.name} onChange={e => changeSetup({ players: setup.players.map((item, itemIndex) => itemIndex === index ? { ...item, name: e.target.value } : item) })} /></label><details><summary>Chọn avatar</summary>
          <BingoAvatarPicker value={player.avatarId} onChange={avatarId => changeSetup({ players: setup.players.map(item => item.id === player.id ? { ...item, avatarId } : item) })}/>
        </details></div>)}</div>
        <div><h3>{setup.count * 2} gợi ý chính</h3>{Array.from({ length: setup.count * 2 }, (_, index) => <label key={index}>Gợi ý {index + 1}<input maxLength={240} value={setup.hints[index] ?? ''} onChange={e => changeSetup({ hints: Array.from({ length: setup.count * 2 }, (_, i) => i === index ? e.target.value : setup.hints[i] ?? '') })} /></label>)}</div>
        <div><h3>Gợi ý bổ sung</h3>{[0,1,2,3].map(index => <label key={index}>Gợi ý {index + 1}<input maxLength={240} value={setup.extras[index] ?? ''} onChange={e => changeSetup({ extras: Array.from({ length: 4 }, (_, i) => i === index ? e.target.value : setup.extras[i] ?? '') })} /></label>)}</div>
      </div>
      <p className="bingo-rule">Tổng gợi ý chính phải đúng <strong>{setup.count * 2}</strong>. Gợi ý bổ sung nên được sắp từ khó đến dễ.</p>
      <Button className="full-width" onClick={start}><Plus size={18}/> Chia thẻ & bắt đầu ván</Button>
    </section> : <>
      {game.phase !== 'ended' && <section className="bingo-section bingo-answer"><h3>Đáp án riêng của quản trò</h3><Button onClick={() => { setOpenCard(undefined); setShowAnswer(!showAnswer); }}><Eye size={18}/>{showAnswer ? 'Ẩn đáp án' : 'Xem đáp án'}</Button>{showAnswer && <strong>{game.keyword}</strong>}
        {showAnswer && game.synonyms.length > 0 && <p>Tên tương đương: {game.synonyms.join(', ')}</p>}
      </section>}
      {game.phase !== 'ended' && <section className="bingo-section">
        <h3>Mở thẻ người chơi</h3>
        <div className="bingo-player-grid">{game.players.map(player => <button key={player.id} onClick={() => { setShowAnswer(false); setOpenCard(openCard === player.id ? undefined : player.id); }} className={openCard === player.id ? 'active' : ''}><strong>{player.name}</strong><small>{openCard === player.id ? 'Đã chọn' : 'Chọn thẻ'} · {player.attempts} lượt BINGO</small></button>)}</div>
        {openCard && (() => {
          const player = game.players.find(item => item.id === openCard)!;
          return <PrivateCard key={player.id} gameId="bingo" secret={{
            title: `Thẻ của ${player.name}`, detail: '', image: bingoCoverImage(game, player), hints: player.hints,
          }}/>;
        })()}
        {game.phase === 'deal' && <Button onClick={() => { setOpenCard(undefined); setShowAnswer(false); commit({ ...session, game: { ...game, phase: 'publications' } }); }}>Đã phát đủ thẻ · Bắt đầu công bố</Button>}
      </section>}
      {game.phase === 'publications' && <section className="bingo-section">
        <h3>Công bố lượt tiếp theo</h3>
        <div className="bingo-publish-grid"><label>Người công bố<select value={selectedPlayer || currentBingoSpeakerId(game) || ''} onChange={event => setSelectedPlayer(event.target.value)}>
          {game.players.filter(player => !game.publications.some(item => item.playerId === player.id)).map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select></label>
          <label>Cách công bố<select value={fakeIndex === undefined ? 'truth' : String(fakeIndex)} onChange={e => setFakeIndex(e.target.value === 'truth' ? undefined : e.target.value === '0' ? 0 : 1)}><option value="truth">Nói thật cả 2</option><option value="0">Giữ gợi ý 2 · Bịa gợi ý 1</option><option value="1">Giữ gợi ý 1 · Bịa gợi ý 2</option></select></label>
          {fakeIndex !== undefined && <label>Gợi ý giả<textarea rows={2} value={fakeText} onChange={e => setFakeText(e.target.value)} placeholder="Viết gợi ý giả có vẻ hợp lý" /></label>}
        </div><Button onClick={publish}>Công bố 2 gợi ý</Button>
      </section>}
      {game.publications.length > 0 && <section className="bingo-section"><h3>Thông tin đã công bố</h3><div className="bingo-publications">{game.publications.map((item, index) => <article key={`${item.playerId}-${index}`}><strong className="bingo-pub-person"><BingoAvatar id={game.players.find(player => player.id === item.playerId)?.avatarId} name={item.playerName}/>{item.playerName}</strong><p>{item.first}</p><p>{item.second}</p>{game.phase === 'ended' && item.fakeIndex !== undefined && <small>Đã thay gợi ý {item.fakeIndex + 1}</small>}</article>)}</div></section>}
      {game.phase === 'discussion' && <section className="bingo-section">
        <div className="bingo-extra-head"><h3><Timer size={18}/> Gợi ý bổ sung</h3><strong>{game.extraIndex}/{game.extras.length}</strong></div>
        <div className="bingo-extras">{game.extras.slice(0, game.extraIndex).map((hint, index) => <p key={index}><span>{index + 1}</span>{hint}</p>)}</div>
        <Button variant="secondary" disabled={game.extraIndex >= game.extras.length} onClick={revealExtra}>Mở gợi ý bổ sung tiếp theo</Button>
      </section>}
      {game.phase === 'discussion' && <section className="bingo-section"><h3>Xử lý BINGO</h3><div className="bingo-guess-grid"><label>Người BINGO<select value={selectedPlayer} onChange={e => setSelectedPlayer(e.target.value)}><option value="">Chọn người chơi</option>{game.players.map(player => <option key={player.id} value={player.id}>{player.name} · {player.attempts} lượt · {player.bingoLocked ? 'Đang khóa' : 'Đủ quyền'}</option>)}</select></label><label>Đáp án<input value={guess} onChange={e => setGuess(e.target.value)} placeholder="Nhập câu trả lời" /></label></div><div className="bingo-actions"><Button disabled={!selectedPlayer} onClick={() => guessBingo(selectedPlayer)}>Xác nhận BINGO</Button></div>
        <div className="bingo-attempts">{game.players.map(player => <span key={player.id} className={player.bingoLocked ? 'locked' : ''}>{player.name}: {player.attempts} lượt</span>)}</div>
      </section>}
      {game.phase === 'ended' && <section className="bingo-section bingo-ended"><h3>Người chiến thắng</h3><strong>{game.players.find(player => player.id === game.winnerId)?.name ?? 'Chưa có người đoán đúng'}</strong><p>Đáp án: <b>{game.keyword}</b></p><Button onClick={newRound}><RotateCcw size={18}/> Chuẩn bị ván Bingo mới</Button></section>}
      <section className="bingo-section"><h3>Lịch sử quản trò</h3><ul className="bingo-log">{game.log.map((line, index) => <li key={index}>{line}</li>)}</ul></section>
      {game.phase !== 'ended' && <div className="bingo-actions"><Button variant="ghost" onClick={newRound}><Trash2 size={16}/> Hủy ván</Button>{game.phase === 'discussion' && <Button onClick={() => commit({ ...session, game: { ...game, phase: 'ended', endedWithoutWinner: true } })}>Kết thúc không có người thắng</Button>}</div>}
    </>}
  </div>;
}
