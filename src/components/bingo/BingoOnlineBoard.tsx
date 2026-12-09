import { BingoAvatar } from './BingoAvatar';
import { useEffect, useState } from 'react';
import { Award, Check, Eye, EyeOff, HelpCircle, Lock, NotebookPen, Send, Sparkles, Timer, Trophy } from 'lucide-react';
import { BINGO_REWARD_SUGGESTIONS, type BingoGuessVerdict } from '../../../shared/games/bingo';
import type { OnlineCommand, OnlineView } from '../../../shared/online';
import { Button } from '../ui/button';
import './bingo.css';

type SendFn = (command: Omit<OnlineCommand, 'id' | 'phaseId'>) => Promise<void>;

export function BingoOnlineBoard({
  room,
  blocked,
  send,
}: {
  room: OnlineView;
  blocked: boolean;
  send: SendFn;
}) {
  const bingo = room.bingo;
  if (!bingo) return null;

  const isHost = room.me.host;
  const meBingo = bingo.players.find(player => player.id === room.me.id);
  const myHints = room.secret?.hints;
  const speaker = bingo.players.find(player => player.id === bingo.speakerId);
  const isMyTurnToPublish = !isHost && bingo.phase === 'publications' && bingo.speakerId === room.me.id && !meBingo?.published;

  // Player publish form state
  const [fakeIndex, setFakeIndex] = useState<'truth' | '0' | '1'>('truth');
  const [fakeText, setFakeText] = useState('');

  // Host manual publish form state
  const [hostPublishMode, setHostPublishMode] = useState<'truth' | '0' | '1'>('truth');
  const [hostPublishFake, setHostPublishFake] = useState('');

  // Guess state (player & host)
  const [guessText, setGuessText] = useState('');
  const [hostGuessPlayer, setHostGuessPlayer] = useState('');
  const [hostGuessText, setHostGuessText] = useState('');

  // Host secret answer toggle (hidden by default for screen safety - Section V Bước 3)
  const [showHostAnswer, setShowHostAnswer] = useState(false);

  // Reward selection (Luật 8)
  const [rewardInput, setRewardInput] = useState('');

  // Local phone detective notepad (Luật 4)
  const noteKey = `bingo-notes:${bingo.id}:${room.me.id}`;
  const [notes, setNotes] = useState('');
  const [notesLoaded, setNotesLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(noteKey);
      if (saved) {
        const parsed = JSON.parse(saved) as { notes?: string };
        setNotes(parsed.notes ?? '');
      }
    } catch { /* ignore storage errors */ }
    setNotesLoaded(true);
  }, [noteKey]);

  useEffect(() => {
    if (!notesLoaded) return;
    try {
      localStorage.setItem(noteKey, JSON.stringify({ notes }));
    } catch { /* ignore storage errors */ }
  }, [noteKey, notes, notesLoaded]);

  useEffect(() => {
    setFakeIndex('truth');
    setFakeText('');
    setGuessText('');
  }, [room.phaseId]);

  if (!isHost && !meBingo) {
    return (
      <section className="bingo-online-panel" aria-label="Bàn chơi Bingo – Thật hay Xạo">
        <h2>Ván này đã đủ người chơi</h2>
        <p>Quản trò đã chọn {bingo.players.length} người tham gia. Bạn có thể theo dõi ván chơi, nhưng không được chia thẻ.</p>
      </section>
    );
  }

  const effectiveHostPublishPlayer = bingo.speakerId || '';
  const winnerPlayer = bingo.players.find(player => player.id === bingo.winnerId);
  const pendingGuess = room.hostBingo?.pendingGuess;
  const verdictLabels: Record<BingoGuessVerdict, string> = {
    correct: 'Đúng',
    close: 'Gần đúng',
    wrong: 'Sai',
  };

  const submitPlayerPublish = () => {
    const mode = fakeIndex === 'truth' ? undefined : (Number(fakeIndex) as 0 | 1);
    if (mode !== undefined && !fakeText.trim()) return;
    void send({ type: 'bingo-publish', bingoFakeIndex: mode, text: fakeText.trim() });
    setFakeText('');
    setFakeIndex('truth');
  };

  const submitHostPublish = () => {
    if (!effectiveHostPublishPlayer) return;
    const mode = hostPublishMode === 'truth' ? undefined : (Number(hostPublishMode) as 0 | 1);
    if (mode !== undefined && !hostPublishFake.trim()) return;
    void send({
      type: 'bingo-publish',
      bingoPlayerId: effectiveHostPublishPlayer,
      bingoFakeIndex: mode,
      text: hostPublishFake.trim(),
    });
    setHostPublishMode('truth');
    setHostPublishFake('');
  };

  const submitPlayerGuess = () => {
    if (!guessText.trim()) return;
    void send({ type: 'bingo-guess', text: guessText.trim() });
    setGuessText('');
  };

  const submitHostGuess = () => {
    if (!hostGuessPlayer || !hostGuessText.trim()) return;
    void send({ type: 'bingo-guess', bingoPlayerId: hostGuessPlayer, text: hostGuessText.trim() });
    setHostGuessText('');
  };

  const stepIndex = bingo.phase === 'deal' ? 0 : bingo.phase === 'publications' ? 1 : bingo.phase === 'discussion' ? 2 : 3;

  return (
    <section className="bingo-online-panel" aria-label="Bàn chơi Bingo – Thật hay Xạo">
      {/* Sticky PWA Game HUD: Stepper + Meta + Quick Jump */}
      <div className="bingo-hud-sticky">
        <div className="bingo-stepper" aria-label="Tiến trình ván">
          {['1. Phát thẻ', '2. Thật/Xạo', '3. BINGO!', '4. Kết thúc'].map((label, idx) => (
            <div key={label} className={`bingo-step ${idx === stepIndex ? 'active' : idx < stepIndex ? 'done' : ''}`}>
              {label}
            </div>
          ))}
        </div>
        <div className="bingo-hud-row">
          <div className="bingo-meta-bar">
            {isHost && room.hostBingo?.topic && <span className="bingo-badge">Chủ đề: {room.hostBingo.topic}</span>}
            {bingo.difficulty && <span className="bingo-badge">Độ khó: {bingo.difficulty}</span>}
            <span className="bingo-badge">
              Công bố: {bingo.publications.length}/{bingo.players.length}
            </span>
          </div>
          {bingo.phase !== 'deal' && bingo.phase !== 'ended' && (
            <nav className="bingo-quick-nav" aria-label="Điều hướng nhanh">
              <a href="#bingo-clues">Manh mối</a>
              {bingo.phase === 'discussion' && <a href="#bingo-guess">BINGO!</a>}
              {!isHost && <a href="#bingo-notes">Ghi chú</a>}
            </nav>
          )}
        </div>
      </div>

      {/* HOST PRIVATE SECRET PANEL (Hidden by default per Section V Bước 3) */}
      {isHost && room.hostBingo && bingo.phase !== 'ended' && (
        <section className="bingo-section-block bingo-host-secret">
          <div className="bingo-review-head" style={{ marginBottom: showHostAnswer ? 12 : 0, borderBottom: showHostAnswer ? '1px solid #ffffff22' : 'none', paddingBottom: showHostAnswer ? 10 : 0 }}>
            <h3>Đáp án riêng của quản trò</h3>
            <Button variant="secondary" size="sm" onClick={() => setShowHostAnswer(!showHostAnswer)}>
              {showHostAnswer ? <><EyeOff size={16} /> Ẩn đáp án</> : <><Eye size={16} /> Hiện đáp án</>}
            </Button>
          </div>
          {showHostAnswer && (
            <div className="bingo-host-secret-answer">{room.hostBingo.keyword}</div>
          )}
        </section>
      )}

      {/* PHASE 4: ENDED SCREEN */}
      {bingo.phase === 'ended' && (
        <>
          <section className="bingo-ended-hero">
            <div className="bingo-ended-trophy">
              <Trophy size={36} color="#fbbf24" />
            </div>
            <h2>
              {winnerPlayer
                ? `${winnerPlayer.name} BINGO chính xác!`
                : 'Hết thời gian · Chưa có người chiến thắng'}
            </h2>
            {isHost && <p>Từ khóa bí mật của ván này là:</p>}
            {isHost && <div className="bingo-ended-keyword">{bingo.keyword}</div>}
            {bingo.synonyms && bingo.synonyms.length > 0 && (
              <p className="small-note">Đáp án tương đương: {bingo.synonyms.join(', ')}</p>
            )}
          </section>

          {/* Luật 8: Fun penalty / reward */}
          {winnerPlayer && (
            <section className="bingo-reward-box">
              <h3><Award size={18} /> Phần thưởng</h3>
              {bingo.reward ? (
                <p style={{ fontSize: '1.05rem', color: '#fff', fontWeight: 800, margin: 0 }}>{bingo.reward}</p>
              ) : (isHost || room.me.id === winnerPlayer.id) ? (
                <>
                  <p className="small-note">Người thắng ({winnerPlayer.name}) chọn một hình phạt vui cho cả nhóm (hoặc tự nhập):</p>
                  <div className="bingo-reward-chips">
                    {BINGO_REWARD_SUGGESTIONS.map(suggestion => (
                      <button
                        type="button"
                        key={suggestion}
                        disabled={blocked}
                        onClick={() => void send({ type: 'bingo-reward', text: suggestion })}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                  <div className="bingo-guess-input-row">
                    <input
                      maxLength={240}
                      value={rewardInput}
                      onChange={e => setRewardInput(e.target.value)}
                      placeholder="Hoặc nhập hình phạt vui tự chọn…"
                    />
                    <Button
                      disabled={blocked || !rewardInput.trim()}
                      onClick={() => {
                        void send({ type: 'bingo-reward', text: rewardInput.trim() });
                        setRewardInput('');
                      }}
                    >
                      Chốt hình phạt
                    </Button>
                  </div>
                </>
              ) : (
                <p className="small-note">Đang chờ {winnerPlayer.name} chọn hình phạt vui cho cả nhóm…</p>
              )}
            </section>
          )}

          {isHost && <section className="bingo-section-block">
            <h3>Giải mã thẻ gốc & Chiến thuật Thật/Xạo</h3>
            <div className="bingo-reveal-grid">
              {bingo.players.map(player => {
                const pub = bingo.publications.find(item => item.playerId === player.id);
                const liedIndex = pub?.fakeIndex;
                return (
                  <article key={player.id} className="bingo-reveal-card">
                    <h4>
                      <span className="bingo-pub-person"><BingoAvatar id={player.avatarId} name={player.name}/>{player.name}</span>
                      <span className={`bingo-badge ${liedIndex !== undefined ? 'bingo-badge-hard' : 'bingo-badge-easy'}`}>
                        {pub ? (liedIndex !== undefined ? `Xạo gợi ý ${liedIndex + 1}` : 'Nói thật cả 2') : 'Chưa công bố'}
                      </span>
                    </h4>
                    {[0, 1].map(idx => {
                      const original = player.hints?.[idx];
                      const announced = idx === 0 ? pub?.first : pub?.second;
                      const wasFake = liedIndex === idx;
                      return (
                        <div key={idx} className="bingo-reveal-hint">
                          <strong style={{ color: wasFake ? '#ffbca8' : '#b2f2bb' }}>
                            Gợi ý gốc {idx + 1}: {original ?? '—'}
                          </strong>
                          {wasFake && announced && (
                            <small style={{ color: '#ffbca8' }}>Đã bịa thành: “{announced}”</small>
                          )}
                        </div>
                      );
                    })}
                  </article>
                );
              })}
            </div>
          </section>}
        </>
      )}

      {/* PHASE 2: PUBLICATIONS TURN */}
      {bingo.phase === 'publications' && (
        <section className="bingo-section-block bingo-my-turn">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span className="bingo-live-dot" aria-hidden="true" />
            Lượt công bố gợi ý · {bingo.publications.length}/{bingo.players.length}
          </h3>
          <p>
            {speaker
              ? speaker.id === room.me.id
                ? 'Đến lượt bạn. Giữ cả hai gợi ý hoặc thay một gợi ý.'
                : `Đang đến lượt ${speaker.name} công bố.`
              : 'Mọi người đã công bố xong.'}
          </p>

          {isMyTurnToPublish && myHints && (
            <div>
              <div className="bingo-publication-draft">
                {myHints.map((hint, index) => {
                  const slot = index === 0 ? '0' : '1';
                  const editing = fakeIndex === slot;
                  return <div className="bingo-draft-row" key={index}>
                    <div>
                      <small>Gợi ý {index + 1}</small>
                      <strong>{hint}</strong>
                    </div>
                    <button type="button" aria-label={`${editing ? 'Giữ lại' : 'Thay'} gợi ý ${index + 1}`}
                      aria-pressed={editing} onClick={() => { setFakeIndex(editing ? 'truth' : slot); setFakeText(''); }}>
                      {editing ? 'Giữ lại' : 'Thay'}
                    </button>
                    {editing && <input autoFocus aria-label={`Gợi ý thay thế ${index + 1}`} maxLength={240}
                      value={fakeText} onChange={e => setFakeText(e.target.value)} placeholder="Viết gợi ý giả…" />}
                  </div>;
                })}
              </div>

              <Button
                disabled={blocked || (fakeIndex !== 'truth' && !fakeText.trim())}
                onClick={submitPlayerPublish}
              >
                <Send size={16} /> Công bố 2 gợi ý
              </Button>
            </div>
          )}

          {/* Host fallback to publish for any player if playing verbally */}
          {isHost && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #ffffff22' }}>
              <p className="small-note">Quản trò có thể công bố hộ nếu người chơi nói miệng trực tiếp:</p>
              <div className="bingo-publish-grid">
                <label>
                  Người công bố
                  <strong>{speaker?.name}</strong>
                </label>
                <label>
                  Cách công bố
                  <select
                    id="bingo-publish-mode"
                    value={hostPublishMode}
                    onChange={e => setHostPublishMode(e.target.value as 'truth' | '0' | '1')}
                  >
                    <option value="truth">Nói thật cả 2</option>
                    <option value="0">Giữ gợi ý 2 · Bịa gợi ý 1</option>
                    <option value="1">Giữ gợi ý 1 · Bịa gợi ý 2</option>
                  </select>
                </label>
                {hostPublishMode !== 'truth' && (
                  <label>
                    Gợi ý giả
                    <input
                      id="bingo-publish-fake"
                      maxLength={240}
                      value={hostPublishFake}
                      onChange={e => setHostPublishFake(e.target.value)}
                      placeholder="Chỉ nhập khi chọn bịa 1 gợi ý"
                    />
                  </label>
                )}
              </div>
              <div className="bingo-actions">
                <Button
                  disabled={blocked || !effectiveHostPublishPlayer || (hostPublishMode !== 'truth' && !hostPublishFake.trim())}
                  onClick={submitHostPublish}
                >
                  Công bố 2 gợi ý
                </Button>

              </div>
            </div>
          )}
        </section>
      )}

      {/* PUBLIC PUBLISHED CLUES BOARD (Visible to ALL players & host during play) */}
      {bingo.phase !== 'deal' && bingo.phase !== 'ended' && (
        <section id="bingo-clues" className="bingo-section-block">
          <h3>Bảng gợi ý đã công bố</h3>
          <div className="bingo-pub-grid">
            {bingo.players.map(player => {
              const pub = bingo.publications.find(item => item.playerId === player.id);
              const speaking = player.id === bingo.speakerId && bingo.phase === 'publications';
              if (!pub) {
                return (
                  <article key={player.id} className={`bingo-pub-card is-pending ${speaking ? 'is-speaking' : ''}`}>
                    <div className="bingo-pub-card-head">
                      <span className="bingo-pub-person">
                        <BingoAvatar id={player.avatarId} name={player.name}/>
                        <span>{player.name}{player.id === room.me.id ? ' (bạn)' : ''}</span>
                      </span>
                      <span className="bingo-badge">
                        {speaking && <span className="bingo-live-dot" aria-hidden="true" />}
                        {speaking ? 'Đang lượt' : 'Chờ lượt'}
                      </span>
                    </div>
                    <p className="small-note" style={{ margin: 0 }}>Chưa công bố 2 gợi ý…</p>
                  </article>
                );
              }
              return (
                <article key={player.id} className={`bingo-pub-card ${player.id === room.me.id ? 'is-me' : ''}`}>
                  <div className="bingo-pub-card-head">
                    <span className="bingo-pub-person">
                      <BingoAvatar id={player.avatarId} name={player.name}/>
                      <span>{player.name}{player.id === room.me.id ? ' (bạn)' : ''}</span>
                    </span>
                    <Check size={16} color="#34d399" />
                  </div>
                  <div className="bingo-pub-clues">
                    <div className="bingo-pub-clue">1. {pub.first}</div>
                    <div className="bingo-pub-clue">2. {pub.second}</div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* EXTRA HINTS SECTION (Luật 7 - Visible to ALL) */}
      {bingo.phase !== 'deal' && (
        <section className="bingo-section-block">
          <div className="bingo-extra-head">
            <h3><Timer size={18} /> Gợi ý bổ sung từ quản trò</h3>
            <strong>{bingo.extraIndex}/{bingo.extraTotal}</strong>
          </div>
          {bingo.revealedExtras.length > 0 ? (
            <div className="bingo-extra-list">
              {bingo.revealedExtras.map((hint, index) => (
                <div key={index} className="bingo-extra-item">
                  <span>{index + 1}</span>
                  <div>{hint}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="small-note">Chưa mở gợi ý bổ sung nào. Quản trò có thể mở dần mỗi 60–90 giây theo thứ tự từ khó đến dễ.</p>
          )}
          {isHost && bingo.phase === 'discussion' && room.hostBingo && (
            <div style={{ marginTop: 10 }}>
              {bingo.extraIndex < bingo.extraTotal && (
                <p className="small-note">Gợi ý tiếp theo (chỉ quản trò thấy trước): <strong>{room.hostBingo.extras[bingo.extraIndex]}</strong></p>
              )}
              <Button
                variant="secondary"
                disabled={blocked || bingo.extraIndex >= bingo.extraTotal}
                onClick={() => void send({ type: 'bingo-extra' })}
              >
                Mở gợi ý bổ sung ({bingo.extraIndex}/{bingo.extraTotal})
              </Button>
            </div>
          )}
        </section>
      )}

      {/* PHASE 3: BINGO GUESSING SECTION (Luật 5 & 6) */}
      {bingo.phase === 'discussion' && (
        <section id="bingo-guess" className="bingo-section-block bingo-guess-arena">
          <h3><Sparkles size={18} color="#c4a7ff" /> Đoán từ khóa · BINGO!</h3>

          <div className="bingo-status-pills" aria-label="Lượt BINGO của mọi người">
            {bingo.players.map(player => (
              <span
                key={player.id}
                className={`bingo-status-pill ${player.bingoLocked ? 'locked' : ''} ${player.attempts <= 0 ? 'exhausted' : ''}`}
              >
                <strong>{player.name}</strong>: {player.attempts}/3 lượt
                {player.attempts <= 0 ? ' · Hết lượt' : player.bingoLocked ? ' · Đang khóa' : ' · Sẵn sàng'}
              </span>
            ))}
          </div>

          {!isHost && meBingo && (
            <div className="bingo-guess-box">
              <div>
                <strong>Quyền BINGO của bạn:</strong> {meBingo.attempts}/3 lượt
                <span className="bingo-pips" aria-hidden="true">
                  {[0, 1, 2].map(idx => (
                    <span key={idx} className={`bingo-pip ${idx >= meBingo.attempts ? 'used' : ''}`} />
                  ))}
                </span>
              </div>
              {room.bingoGuessPending ? (
                <p className="notice" role="status">Câu BINGO đã gửi. Đang chờ quản trò xác nhận kết quả.</p>
              ) : room.bingoAwaitingConfirmation ? (
                <p className="notice" role="status">Một câu BINGO đang chờ quản trò xác nhận. Hãy đợi trước khi gửi đáp án của bạn.</p>
              ) : meBingo.attempts <= 0 ? (
                <p className="notice">Bạn đã hết 3 lượt BINGO trong ván này. Bạn vẫn có thể tiếp tục thảo luận cùng mọi người.</p>
              ) : meBingo.bingoLocked ? (
                <p className="notice"><Lock size={15} style={{ display: 'inline', verticalAlign: 'text-bottom' }} /> Bạn vừa BINGO sai. Chờ người khác đoán trước khi thử lại.</p>
              ) : (
                <div className="bingo-guess-input-row">
                  <input
                    aria-label="Đáp án BINGO của bạn"
                    maxLength={80}
                    value={guessText}
                    onChange={e => setGuessText(e.target.value)}
                    placeholder="Nhập từ khóa bạn suy luận ra…"
                    onKeyDown={e => { if (e.key === 'Enter' && guessText.trim() && !blocked) submitPlayerGuess(); }}
                  />
                  <Button className="bingo-guess-btn" disabled={blocked || !guessText.trim()} onClick={submitPlayerGuess}>
                    BINGO!
                  </Button>
                </div>
              )}
            </div>
          )}

          {isHost && (
            <div style={{ marginTop: 12 }}>
              {pendingGuess && (
                <div className="bingo-pending-guess" role="status">
                  <h4>{pendingGuess.playerName} đoán “{pendingGuess.answer}”</h4>
                  {pendingGuess.aiVerdict ? (
                    <p>Gemini đề xuất: <strong>{verdictLabels[pendingGuess.aiVerdict]}</strong></p>
                  ) : pendingGuess.aiPending ? (
                    <p role="status">Gemini đang đánh giá câu đoán…</p>
                  ) : (
                    <>
                      {pendingGuess.aiError && <p className="notice" role="alert">{pendingGuess.aiError}</p>}
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={blocked}
                        onClick={() => void send({ type: 'bingo-evaluate' })}
                      >
                        <Sparkles size={16} /> {pendingGuess.aiError ? 'Thử đánh giá lại' : 'Nhờ Gemini đánh giá'}
                      </Button>
                    </>
                  )}
                  <p className="small-note">Quản trò xác nhận hoặc chọn kết quả khác trước khi công bố.</p>
                  <p className="small-note">Kết quả “Gần đúng” vẫn tính một lượt BINGO.</p>
                  <div className="bingo-actions">
                    {(['correct', 'close', 'wrong'] as const).map(verdict => (
                      <Button
                        key={verdict}
                        type="button"
                        disabled={blocked || pendingGuess.aiPending}
                        variant={pendingGuess.aiVerdict === verdict ? 'default' : 'secondary'}
                        onClick={() => void send({ type: 'bingo-confirm', bingoVerdict: verdict })}
                      >
                        Xác nhận: {verdictLabels[verdict]}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              <p className="small-note">Quản trò có thể nhập thay nếu người chơi hô BINGO trực tiếp:</p>
              <div className="bingo-publish-grid">
                <label>
                  Người BINGO
                  <select
                    id="bingo-guess-player"
                    value={hostGuessPlayer}
                    onChange={e => setHostGuessPlayer(e.target.value)}
                  >
                    <option value="">Chọn người chơi</option>
                    {bingo.players.map(player => (
                      <option
                        key={player.id}
                        value={player.id}
                        disabled={!!pendingGuess || player.attempts <= 0 || player.bingoLocked}
                      >
                        {player.name} · {player.attempts} lượt · {player.attempts <= 0 ? 'hết lượt' : player.bingoLocked ? 'đang khóa' : 'đủ quyền'}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Đáp án
                  <input
                    id="bingo-guess-answer"
                    maxLength={80}
                    value={hostGuessText}
                    onChange={e => setHostGuessText(e.target.value)}
                    placeholder="Nhập câu trả lời"
                  />
                </label>
              </div>
              <div className="bingo-actions">
                <Button disabled={blocked || !!pendingGuess || !hostGuessPlayer || !hostGuessText.trim()} onClick={submitHostGuess}>
                  Gửi câu đoán để duyệt
                </Button>
                <Button
                  variant="secondary"
                  disabled={blocked}
                  onClick={() => {
                    if (confirm('Hết giờ thảo luận và chưa có người thắng? Đáp án sẽ được công bố cho mọi người.')) {
                      void send({ type: 'bingo-end' });
                    }
                  }}
                >
                  Hết giờ · Công bố đáp án
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* BINGO GUESS HISTORY */}
      {bingo.guesses.length > 0 && (
        <section className="bingo-section-block">
          <h3>Lịch sử hô BINGO</h3>
          <ul className="bingo-guess-log">
            {bingo.guesses.map(item => (
              <li key={item.id} className={item.correct ? 'correct' : 'wrong'}>
                <span><strong>{item.playerName}</strong> đoán “{item.answer}”</span>
                <span>{item.correct ? '✅ Chính xác!' : item.verdict === 'close' ? `🟡 Gần đúng (còn ${item.attemptsLeft} lượt)` : `❌ Sai (còn ${item.attemptsLeft} lượt)`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* PERSONAL PHONE NOTEPAD (Luật 4) */}
      {!isHost && bingo.phase !== 'ended' && (
        <section id="bingo-notes" className="bingo-section-block bingo-notepad">
          <h3><NotebookPen size={18} color="#5eead4" /> Ghi chú riêng</h3>
          <p className="small-note">Chỉ lưu trên điện thoại của bạn để tổng hợp manh mối và lập giả thuyết.</p>
          <textarea
            aria-label="Ghi chú suy luận cá nhân"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Ghi lại manh mối hoặc đáp án bạn đang nghĩ tới…"
          />
        </section>
      )}

      {/* QUICK RULES REFERENCE FOR NEW PLAYERS (Section VIII) */}
      <details className="bingo-section-block">
        <summary><HelpCircle size={17} style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: 6 }} />Tóm tắt luật chơi Bingo – Thật hay Xạo</summary>
        <ul style={{ margin: '10px 0 0', paddingLeft: 18, lineHeight: 1.65 }}>
          <li>Mỗi người nhận <strong>2 gợi ý thật</strong> về một từ khóa bí mật chung.</li>
          <li>Khi công bố, bạn có thể <strong>nói thật cả 2</strong> hoặc <strong>giữ 1 thật và tự bịa 1 gợi ý giả</strong> (không được bịa cả 2).</li>
          <li>Sau khi mọi người công bố xong, cả nhóm thảo luận, chất vấn và ghi chú trên điện thoại.</li>
          <li>Mỗi người được <strong>BINGO tối đa 3 lần</strong> và <strong>không được BINGO 2 lần liên tiếp</strong> (nếu sai phải đợi 1 người khác BINGO rồi mới được đoán tiếp).</li>
          <li>Ai BINGO đúng từ khóa đầu tiên sẽ chiến thắng!</li>
        </ul>
      </details>
    </section>
  );
}
