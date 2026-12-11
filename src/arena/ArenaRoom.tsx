import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { defaultRound, validateRounds, type Arena } from '../../shared/arena';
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
import Boards, { preloadPuzzle } from './Boards';
import './arena.css';

function Setup({
  room,
  send,
  online,
}: {
  room: Arena;
  send: (m: object) => boolean;
  online: boolean;
}) {
  const [rounds, setRounds] = useState(room.rounds),
    [compete, setCompete] = useState(room.hostPlays);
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
          <fieldset key={i}>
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
                  update(i, { game, seconds: recommendedTime(game, r.level) });
                }}
              >
                {Object.entries(games).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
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
            <div className="arena-time">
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
            </div>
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
            <small>
              {Math.max(0, before)} người bắt đầu → {Math.max(0, remaining)}{' '}
              suất qua vòng
            </small>
          </fieldset>
        );
      })}
      {error && <p role="status">{error}</p>}
      <div className="arena-actions">
        <button
          disabled={!online}
          onClick={() =>
            send({ type: 'setup', rounds: schedule, hostPlays: compete })
          }
        >
          Lưu thiết lập
        </button>
        <button
          disabled={!online || !!error}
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
    if (!r?.deadline || r.pausedAt) return;
    const id = setInterval(() => tick(Date.now()), 100);
    return () => clearInterval(id);
  }, [r?.deadline, r?.pausedAt]);
  const upcoming = r?.rounds[(r?.index ?? -1) + 1];
  const current = r?.rounds[r.index];
  useEffect(() => {
    if (current?.game === 'jigsaw') preloadPuzzle(current.level);
    if (upcoming?.game === 'jigsaw') preloadPuzzle(upcoming.level);
  }, [current?.game, current?.level, upcoming?.game, upcoming?.level]);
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
                <Setup room={r} send={send} online={connected} />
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
                    <b>
                      {r.pausedAt
                        ? 'Tạm dừng'
                        : r.phase === 'results'
                          ? 'Chuyển vòng'
                          : r.phase === 'countdown'
                            ? 'Bắt đầu sau'
                            : 'Còn lại'}{' '}
                      · {Math.ceil(left / 1000)} s
                    </b>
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
                  </div>
                  {r.phase === 'playing' &&
                  me?.status === 'playing' &&
                  board ? (
                    <div className="arena-play-area" onMouseDown={event => {
                      // Pointer actions should not scroll a moving or newly disabled
                      // button into focus. Tab and keyboard activation stay native.
                      if (event.button === 0 && (event.target as Element).closest('button'))
                        event.preventDefault();
                    }}>
                    <Boards
                      key={r.index}
                      board={board}
                      round={round}
                      elapsed={Math.max(0, round.seconds * 1000 - left)}
                      disabled={!!r.pausedAt || !connected || left === 0}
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
