import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ImagePlus, Upload } from 'lucide-react';
import { defaultRound, roundStart, validateRounds, type Arena } from '../../shared/arena';
import {
  games,
  levels,
  preset,
  recommendedTime,
  type Level,
  type Mini,
  type Round,
} from '../../shared/arena-games';
import { db, type Session } from '../lib/db';
import { useArena } from './use-arena';
import { loadRoleTiles } from './role-tiles';
import Boards, { preloadPuzzle } from './Boards';
import PuzzleCropDialog from './PuzzleCropDialog';
import { puzzleImageUrl } from './puzzle-image';
import './arena.css';

function Setup({
  session,
  room,
  send,
  online,
}: {
  session: Session;
  room: Arena;
  send: (m: object) => boolean;
  online: boolean;
}) {
  const [rounds, setRounds] = useState(room.rounds),
    [compete, setCompete] = useState(room.hostPlays);
  const [editing, setEditing] = useState<{round: number; file: File} | null>(null);
  const count = room.players.length - (compete ? 0 : 1);
  let available = count;
  const schedule = rounds.map((r, i) => {
    const maxEliminate = Math.max(0, available - 1);
    const eliminate = i === rounds.length - 1
      ? maxEliminate
      : Math.min(maxEliminate, Math.max(0, r.eliminate));
    available -= eliminate;
    return { ...r, eliminate };
  });
  function update(i: number, patch: Partial<Round>) {
    setRounds((rows) => rows.map((r, k) => (i === k ? { ...r, ...patch } : r)));
  }
  let error = '';
  try {
    if (count < 1) throw Error('Cần ít nhất 1 người thi. Hãy tham gia cùng hoặc mời thêm người chơi.');
    validateRounds(schedule, count);
  } catch (e) {
    error = (e as Error).message;
  }
  let remaining = count;
  return (
    <section className="panel arena-setup">
      <h2>Thiết lập giải</h2>
      <label>
        <input
          type="checkbox"
          checked={compete}
          onChange={(e) => setCompete(e.target.checked)}
        />{' '}
        Tôi cũng tham gia
      </label>
      <label>
        Số vòng
        <input
          type="number"
          min={1}
          max={29}
          disabled={editing !== null}
          value={rounds.length}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (n >= 1 && n <= 29)
              setRounds(
                Array.from(
                  { length: n },
                  (_, i) => rounds[i] ?? defaultRound(),
                ),
              );
          }}
        />
      </label>
      {schedule.map((r, i) => {
        const before = remaining;
        remaining -= r.eliminate;
        return (
          <fieldset key={i} disabled={editing !== null}>
            <legend>
              Vòng {i + 1}
              {i === schedule.length - 1 ? ' · Chung kết' : ''}
            </legend>
            <label>
              Mini-game
              <select
                value={r.game}
                onChange={(e) => {
                  const game = e.target.value as Mini;
                  update(i, { game, roleArt: undefined, imageId: undefined, seconds: recommendedTime(game, r.level) });
                }}
              >
                {Object.entries(games).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <div className="arena-round-options">
              <label>
                Độ khó
                <select
                  value={r.level}
                  onChange={(e) => {
                    const level = Number(e.target.value) as Level;
                    update(i, { level, seconds: recommendedTime(r.game, level) });
                  }}
                >
                  {levels.map((s, l) => (
                    <option key={s} value={l}>
                      {s} · {preset(r.game, l as Level)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Số người bị loại</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, before - 1)}
                  step={1}
                  value={r.eliminate}
                  readOnly={i === schedule.length - 1}
                  onChange={(e) => update(i, {
                    eliminate: Math.min(Math.max(0, before - 1), Math.max(0, Number(e.target.value))),
                  })}
                />
              </label>
            </div>
            {r.game === 'jigsaw' && <div className="arena-image-picker">
              <div className="arena-image-details">
                {r.imageId
                  ? <img alt={'Tranh ghép vòng ' + (i + 1)} src={puzzleImageUrl(room.code, r.imageId)} />
                  : <span className="arena-image-icon"><ImagePlus aria-hidden="true" /></span>}
                <div>
                  <strong>Ảnh ghép từ máy</strong>
                  <small>JPG, PNG hoặc WebP</small>
                </div>
              </div>
              <label className="arena-image-action">
                <Upload size={17} aria-hidden="true" />
                <span>{r.imageId ? 'Đổi ảnh' : 'Chọn ảnh'}</span>
                <input type="file" aria-label="Ảnh ghép từ máy" accept="image/jpeg,image/png,image/webp" onChange={e => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (file) setEditing({round:i, file});
                }}/>
              </label>
              {r.imageId && <button className="arena-image-reset" type="button" onClick={() => update(i, {imageId: undefined})}>Dùng ảnh mặc định</button>}
            </div>}
            <label>
              Cách chốt vòng
              <select value={r.closeMode ?? 'timed'} onChange={e => update(i, {
                closeMode: e.target.value as Round['closeMode'],
                seconds: r.seconds >= 30 && r.seconds <= (r.game === 'bricks' ? 1200 : 900) ? r.seconds : recommendedTime(r.game, r.level),
              })}>
                <option value="timed">Có giới hạn thời gian</option>
                <option value="quota">Khi đủ suất qua vòng</option>
              </select>
            </label>
            {r.closeMode !== 'quota' && <div className="arena-time">
              <span>Thời hạn</span>
              <div>
                <label>
                  <input
                    type="number"
                    min={0}
                    max={r.game === 'bricks' ? 20 : 15}
                    value={Math.floor(r.seconds / 60)}
                    onChange={(e) => update(i, { seconds: Number(e.target.value) * 60 + r.seconds % 60 })}
                  />
                  <span>Phút</span>
                </label>
                <label>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={r.seconds % 60}
                    onChange={(e) => update(i, { seconds: Math.floor(r.seconds / 60) * 60 + Number(e.target.value) })}
                  />
                  <span>Giây</span>
                </label>
              </div>
            </div>}
            {(r.game === 'memory' || r.game === 'bricks') && (
              <label className="arena-role-toggle">
                <input type="checkbox" checked={r.roleArt ?? false}
                  onChange={e => update(i, { roleArt: e.target.checked })}/>
                Dùng ảnh Ma Sói
              </label>
            )}
            <small>
              {Math.max(0, before)} người bắt đầu → {Math.max(0, remaining)}{' '}
              suất qua vòng
            </small>
          </fieldset>
        );
      })}
      {editing && <PuzzleCropDialog file={editing.file} session={session}
        onCancel={() => setEditing(null)}
        onSave={imageId => { update(editing.round, {imageId}); setEditing(null); }}/>}
      {error && <p role="status">{error}</p>}
      <div className="arena-actions">
        <button
          disabled={!online || editing !== null}
          onClick={() =>
            send({ type: 'setup', rounds: schedule, hostPlays: compete })
          }
        >
          Lưu thiết lập
        </button>
        <button
          disabled={!online || editing !== null || !!error}
          onClick={() =>
            send({ type: 'start', rounds: schedule, hostPlays: compete })
          }
        >
          Bắt đầu giải
        </button>
      </div>
    </section>
  );
}
export default function ArenaRoom({
  session,
  leave,
}: {
  session: Session;
  leave: () => void;
}) {
  const {
    room: r,
    board,
    connected,
    error,
    report,
    send,
    move,
    offset,
  } = useArena(session);
  const [now, tick] = useState(Date.now()),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!r || (!r.deadline && r.phase !== 'playing') || r.pausedAt) return;
    const id = setInterval(() => tick(Date.now()), 100);
    return () => clearInterval(id);
  }, [r?.phase, r?.deadline, r?.pausedAt]);
  const upcoming = r?.rounds[(r?.index ?? -1) + 1];
  const current = r?.rounds[r.index];
  const [tiles, setTiles] = useState<HTMLImageElement>();
  const needsTiles = current?.roleArt && (r?.phase === 'countdown' || r?.phase === 'playing');
  useEffect(() => {
    if (!needsTiles) return;
    let active = true;
    loadRoleTiles().then(image => { if (active) setTiles(image); }).catch(() => {});
    return () => { active = false; };
  }, [needsTiles, r?.roundId]);
  useEffect(() => {
    if (current?.game === 'jigsaw') preloadPuzzle(current.level, current.imageId && puzzleImageUrl(session.code, current.imageId));
    if (upcoming?.game === 'jigsaw') preloadPuzzle(upcoming.level, upcoming.imageId && puzzleImageUrl(session.code, upcoming.imageId));
  }, [current?.game, current?.level, upcoming?.game, upcoming?.level, current?.imageId, upcoming?.imageId, session.code]);
  useEffect(() => {
    if (r?.phase === 'ended')
      void db.history
        .put({
          id: 'arena:' + r.code,
          code: r.code,
          gameId: 'arena',
          savedAt: Date.now(),
          winner:
            r.players.find((p) => p.id === r.winner)?.name ??
            'Không có người chiến thắng',
          players: r.players
            .filter((p) => r.hostPlays || p.id !== r.host)
            .map((p) => ({ name: p.name })),
        })
        .catch(() => {});
  }, [r?.phase, r?.code]);
  const url =
    location.origin + '/?game=arena&mode=multiplayer&room=' + session.code;
  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt('Sao chép liên kết', url);
    }
  }
  const me = r?.players.find((p) => p.id === session.playerId),
    host = r?.host === session.playerId,
    round = r?.rounds[r.index];
  const left = Math.max(0, (r?.deadline ?? 0) - (r?.pausedAt || now + offset));
  return (
    <main className="main-content arena">
      <header className="arena-heading">
        <div>
          <p className="eyebrow">Phòng {session.code}</p>
          <h1>Ai đỉnh nhất???</h1>
        </div>
        <button onClick={leave}>Về trang chủ</button>
      </header>
      {!connected && <p role="status">Đang kết nối phòng…</p>}
      {error && <p role="alert">{error}</p>}
      {r && (
        <>
          {r.phase === 'lobby' ? (
            <>
              <section className="panel arena-invite">
                <QRCodeSVG value={url} size={96} />
                <div>
                  <h2>Mời bạn chơi</h2>
                  <a href={url}>{session.code}</a>
                  <button onClick={() => void copyInvite()}>
                    {copied ? 'Đã sao chép' : 'Sao chép link'}
                  </button>
                </div>
              </section>
              {host ? (
                <Setup session={session} room={r} send={send} online={connected} />
              ) : (
                <section className="panel">
                  <h2>Lịch thi đấu</h2>
                  {r.rounds.map((round, i) => (
                    <p key={i}>
                      Vòng {i + 1} · {games[round.game]} ·{' '}
                      {preset(round.game, round.level)} · Loại {round.eliminate}
                    </p>
                  ))}
                </section>
              )}
            </>
          ) : r.phase === 'ended' ? (
            <section className="panel arena-result">
              <h2>{r.winner ? 'Nhà vô địch' : 'Không có người chiến thắng'}</h2>
              <strong>{r.players.find((p) => p.id === r.winner)?.name}</strong>
              {host && <button disabled={!connected} onClick={() => send({ type: 'reset' })}>Chơi giải mới trong phòng</button>}
            </section>
          ) : (
            round && (
              <>
                <section className="panel">
                  <p>
                    Vòng {r.index + 1}/{r.rounds.length} · {levels[round.level]}{' '}
                    · {preset(round.game, round.level)}
                  </p>
                  <h2>{games[round.game]}</h2>
                  <div className="arena-status">
                    {!r.deadline ? <b>{r.pausedAt ? 'Tạm dừng' : 'Chờ đủ suất'}</b> : <b>
                      {r.pausedAt
                        ? 'Tạm dừng'
                        : r.phase === 'results'
                          ? 'Chuyển vòng'
                          : r.phase === 'countdown'
                            ? 'Bắt đầu sau'
                            : 'Còn lại'}{' '}
                      · {Math.ceil(left / 1000)} s
                    </b>}
                    <span>
                      {r.passed.length}/{r.quota} suất
                    </span>
                    {host && (
                      <button
                        disabled={!connected}
                        onClick={() =>
                          send({
                            type: r.pausedAt ? 'resume' : 'pause',
                            index: r.index,
                            phase: r.phase,
                          })
                        }
                      >
                        {r.pausedAt ? 'Tiếp tục' : 'Tạm dừng'}
                      </button>
                    )}
                    {host && r.phase === 'playing' && (
                      <button disabled={!connected} onClick={() => {
                        const outcome = r.passed.length
                          ? 'Chỉ những người đã giành suất được qua vòng.'
                          : 'Chưa ai giành suất. Giải sẽ kết thúc mà không có người thắng.';
                        if (window.confirm('Chốt vòng ngay? ' + outcome))
                          send({ type: 'close-round', index: r.index });
                      }} aria-label="Chốt vòng ngay">Chốt vòng</button>
                    )}
                  </div>
                  {r.phase === 'playing' &&
                  me?.status === 'playing' &&
                  round.game === 'mines' && me.pct === 100 ? <p>Bạn đã hoàn thành bàn. Các suất qua vòng đã có người nhận.</p> :
                  r.phase === 'playing' && me?.status === 'playing' && board ? (
                    <div className="arena-play-area" onMouseDown={event => {
                      // Pointer actions should not scroll a moving or newly disabled
                      // button into focus. Tab and keyboard activation stay native.
                      if (event.button === 0 && (event.target as Element).closest('button'))
                        event.preventDefault();
                    }}>
                    <Boards
                      key={r.roundId ?? r.index}
                      tiles={round.roleArt ? tiles : undefined}
                      roundSeed={r.roundId ?? r.index}
                      roundKey={session.code + ':' + session.playerId + ':' + (r.roundId ?? r.index)}
                      image={round.imageId && puzzleImageUrl(session.code, round.imageId)}
                      board={board}
                      round={round}
                      elapsed={Math.max(0, (r.pausedAt || now + offset) - roundStart(r))}
                      disabled={!!r.pausedAt || !connected || (!!r.deadline && left === 0)}
                      move={move}
                    />
                    </div>
                  ) : (
                    <p>
                      {me?.status === 'passed'
                        ? 'Bạn đã giành suất qua vòng.'
                        : me?.status === 'out'
                          ? 'Bạn đã bị loại. Đang xem giải.'
                          : r.phase === 'countdown'
                            ? 'Chuẩn bị vào vòng.'
                            : 'Đang theo dõi giải.'}
                    </p>
                  )}
                </section>
              </>
            )
          )}
          {r.players.some(p => p.hitMine) && <p role="status">{r.players.filter(p => p.hitMine).map(p => p.name).join(', ')} đã mở trúng mìn.</p>}
          {r.players.some(p => p.toppedOut) && <p className="arena-top-out" role="status">{r.players.filter(p => p.toppedOut).map(p => p.name).join(', ')} thua · Gạch đã chạm trần.</p>}
          <section className="panel">
            <h2>
              {r.phase === 'lobby'
                ? 'Người trong phòng'
                : 'Kết quả trong phòng'}{' '}
              · {r.players.length}
            </h2>
            <ul className="arena-roster">
              {r.players.map((p) => (
                <li key={p.id}>
                  <b>
                    {p.name}
                    {p.id === r.host ? ' · Quản trò' : ''}
                  </b>
                  <span>
                    {p.status === 'watch'
                      ? 'Đang xem'
                      : p.status === 'out'
                        ? 'Đã loại'
                        : p.status === 'passed'
                          ? 'Về đích · Hạng ' + (r.passed.indexOf(p.id) + 1)
                          : r.phase === 'lobby'
                            ? 'Tham gia'
                            : p.pct + '%'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {host && (
        <details
          className="panel"
          onToggle={(e) => {
            if (e.currentTarget.open && connected) send({ type: 'report' });
          }}
        >
          <summary>Kết nối của phòng</summary>
          {report && (
            <p>
              {report.samples} lượt xác nhận đã đo · {report.slow} lượt trên 500
              ms · {report.reconnects} lần kết nối lại · {report.errors} lỗi xử
              lý
            </p>
          )}
          <button
            disabled={!connected}
            onClick={() => send({ type: 'report' })}
          >
            Cập nhật số liệu
          </button>
        </details>
      )}
      <details className="panel">
        <summary>Mã khôi phục riêng</summary>
        <code>{session.recovery}</code>
      </details>
    </main>
  );
}
