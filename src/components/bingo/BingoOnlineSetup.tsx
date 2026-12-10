import { BingoHintEditor } from './BingoHintEditor';
import { useState } from 'react';
import { CheckCircle2, LoaderCircle, PencilLine, Sparkles } from 'lucide-react';
import { canStartBingoOnline, cleanBingoSetup, type BingoSetup } from '../../../shared/games/bingo';
import { Button } from '../ui/button';
import './bingo.css';

const TOPICS = ['Ngẫu nhiên', 'Đồ vật', 'Động vật', 'Trái cây', 'Địa điểm', 'Người nổi tiếng', 'Hiện tượng', 'Ẩm thực', 'Nghề nghiệp', 'Đời sống'];
const DIFFICULTIES = ['Dễ', 'Trung bình', 'Khó'] as const;

export function BingoOnlineSetup({
  playerCount,
  players,
  setup,
  blocked,
  onChange,
  onStart,
}: {
  playerCount: number;
  players: { id: string; name: string }[];
  setup: BingoSetup;
  blocked: boolean;
  onChange: (next: BingoSetup) => void;
  onStart: (prepared: BingoSetup) => void;
}) {
  const effectiveCount = playerCount < 4 ? setup.count : Math.min(setup.count, playerCount);
  const selectedIds = setup.players.map(player => player.id)
    .filter(id => players.some(player => player.id === id))
    .slice(0, effectiveCount);
  const selectedPlayers = selectedIds.flatMap(id => {
    const player = players.find(item => item.id === id);
    return player ? [{ id: player.id, name: player.name }] : [];
  });
  const currentSetup = { ...setup, count: effectiveCount, players: selectedPlayers };
  const [tab, setTab] = useState<'manual' | 'ai'>('manual');
  const [aiTopic, setAiTopic] = useState('Ngẫu nhiên');
  const [aiDifficulty, setAiDifficulty] = useState<'Dễ' | 'Trung bình' | 'Khó'>('Trung bình');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [editingHint, setEditingHint] = useState<number>();
  const [draftApproved, setDraftApproved] = useState(false);

  const invalidateAiProposal = (values: Partial<BingoSetup> = {}) => {
    setDraftApproved(false);
    onChange({
      ...currentSetup,
      ...values,
      hints: [],
      hintDetails: undefined,
      extras: [],
      riskReview: undefined,
      hintsShuffled: false,
    });
  };

  const changePlayerCount = (nextCount: number) => {
    setDraftApproved(false);
    const nextIds = selectedIds.slice(0, nextCount);
    for (const player of players) {
      if (nextIds.length >= nextCount) break;
      if (!nextIds.includes(player.id)) nextIds.push(player.id);
    }
    const nextPlayers = nextIds.flatMap(id => {
      const player = players.find(item => item.id === id);
      return player ? [{ id: player.id, name: player.name }] : [];
    });
    const nextHintCount = nextCount * 2;
    onChange({
      ...setup,
      count: nextCount,
      players: nextPlayers,
      hints: tab === 'ai' ? [] : Array.from({ length: nextHintCount }, (_, index) => setup.hints[index] ?? ''),
      hintDetails: tab === 'ai' ? undefined : setup.hintDetails?.slice(0, nextHintCount),
      extras: tab === 'ai' ? [] : setup.extras,
      hintsShuffled: false,
    });
  };

  const togglePlayer = (id: string, checked: boolean) => {
    setDraftApproved(false);
    const nextIds = checked ? [...selectedIds, id] : selectedIds.filter(selectedId => selectedId !== id);
    onChange({
      ...currentSetup,
      players: nextIds.flatMap(selectedId => {
        const player = players.find(item => item.id === selectedId);
        return player ? [{ id: player.id, name: player.name }] : [];
      }),
    });
  };

  const updateHints = (index: number, text: string) => {
    const targetLen = effectiveCount * 2;
    const hints = Array.from({ length: targetLen }, (_, idx) => (idx === index ? text : setup.hints[idx] ?? ''));
    onChange({ ...currentSetup, hints, hintDetails: undefined, hintsShuffled: false });
  };

  const generateWithAI = async () => {
    if (aiBusy) return;
    setAiBusy(true);
    setAiError('');
    setDraftApproved(false);
    try {
      const response = await fetch('/api/bingo/generate', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: setup.keyword.trim(),
          topic: setup.keyword.trim() ? undefined : aiTopic,
          difficulty: aiDifficulty,
          playerCount: effectiveCount,
          customPrompt: aiPrompt,
        }),
      });
      const data = (await response.json()) as { proposal?: BingoSetup; error?: string };
      if (!response.ok || !data.proposal) throw new Error(data.error ?? 'Không tạo được đề bằng AI.');
      onChange({ ...data.proposal, players: selectedPlayers });
    } catch (cause) {
      setAiError(cause instanceof Error ? cause.message : 'Không kết nối được dịch vụ AI.');
    } finally {
      setAiBusy(false);
    }
  };

  const validationError = playerCount < 4 ? '' : canStartBingoOnline(currentSetup, players);
  const canSubmitStart = !blocked && playerCount >= 4 && !validationError && (tab === 'manual' || draftApproved);

  const hintCount = effectiveCount * 2;

  return (
    <fieldset disabled={aiBusy} className="bingo-online-setup">
      <div className="bingo-setup-tabs" role="group" aria-label="Cách lập đề Bingo">
        <button type="button" aria-pressed={tab === 'manual'} onClick={() => setTab('manual')}>
          <PencilLine size={16} /> Tự soạn đề
        </button>
        <button type="button" aria-pressed={tab === 'ai'} onClick={() => setTab('ai')}>
          <Sparkles size={16} /> AI Lập đề (Gemini)
        </button>
      </div>

      {playerCount >= 4 && (
        <section className="bingo-player-selection" aria-label="Chọn người chơi Bingo">
          <label>
            Số người chơi trong ván
            <select
              aria-label="Số người chơi trong ván"
              value={effectiveCount}
              onChange={event => changePlayerCount(Number(event.target.value))}
            >
              {Array.from({ length: Math.min(playerCount, 20) - 3 }, (_, index) => index + 4)
                .map(count => <option key={count} value={count}>{count} người chơi</option>)}
            </select>
          </label>
          <div className="bingo-player-selection-list">
            <span>Chọn {effectiveCount} người tham gia:</span>
            {players.map(player => (
              <label key={player.id}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(player.id)}
                  disabled={!selectedIds.includes(player.id) && selectedIds.length >= effectiveCount}
                  onChange={event => togglePlayer(player.id, event.target.checked)}
                />
                {player.name}
              </label>
            ))}
          </div>
        </section>
      )}

      {tab === 'ai' && (
        <section className="bingo-ai-box" aria-label="AI lập đề Bingo">
            <h3>Tạo gợi ý bằng Gemini</h3>
            <p className="small-note">Nhập tên người, đồ vật hoặc cụm từ bất kỳ. Để trống nếu muốn Gemini chọn đáp án.</p>
          <div className="bingo-ai-controls">
            <label>
                Từ khóa bí mật (không bắt buộc)
              <input
                maxLength={80}
                value={setup.keyword}
                onChange={event => invalidateAiProposal({ keyword: event.target.value })}
                placeholder="Ví dụ: ca sĩ Mỹ Tâm"
              />
            </label>
            {!setup.keyword.trim() && <label>
              Chủ đề
              <select value={aiTopic} onChange={e => { setAiTopic(e.target.value); invalidateAiProposal(); }}>
                {TOPICS.map(topic => <option key={topic} value={topic}>{topic}</option>)}
              </select>
            </label>}
            <label>
              Độ khó
              <select value={aiDifficulty} onChange={e => { setAiDifficulty(e.target.value as typeof aiDifficulty); invalidateAiProposal(); }}>
                {DIFFICULTIES.map(diff => <option key={diff} value={diff}>{diff}</option>)}
              </select>
            </label>
            <label>
              Yêu cầu thêm
              <input
                maxLength={240}
                value={aiPrompt}
                onChange={e => { setAiPrompt(e.target.value); invalidateAiProposal(); }}
                placeholder="Ví dụ: đồ ăn vặt cổng trường, nhân vật cổ tích Việt Nam…"
              />
            </label>
          </div>
          <div className="bingo-actions">
            <Button type="button" disabled={aiBusy || blocked} onClick={() => void generateWithAI()}>
              {aiBusy ? <><LoaderCircle className="spin" size={18} /> Đang lập đề…</> : <><Sparkles size={18} /> Lập đề bằng AI</>}
            </Button>
          </div>
          {aiError && <p className="notice" role="alert">{aiError}</p>}
        </section>
      )}

      {(tab === 'manual' || (tab === 'ai' && setup.hintsShuffled && setup.hints.some(Boolean))) && (
        <div className={tab !== 'manual' ? 'bingo-review-box' : ''}>
          {tab !== 'manual' && (
            <div className="bingo-review-head">
              <div>
                <h3>{draftApproved ? 'Đề đã được duyệt · Sẵn sàng Chốt tạo' : 'Duyệt thẻ'}</h3>
                <p className="small-note">Chỉ hai gợi ý in đậm xuất hiện trên thẻ người chơi.</p>
              </div>
              <Button
                type="button"
                variant={draftApproved ? 'secondary' : 'default'}
                onClick={() => setDraftApproved(!draftApproved)}
              >
                <CheckCircle2 size={17} /> {draftApproved ? 'Bỏ duyệt' : 'Duyệt đề này'}
              </Button>
            </div>
          )}

          {tab === 'manual' ? (
            <>
              <div className="bingo-ai-controls" style={{ marginBottom: 14 }}>
                <label>
                  Chủ đề
                  <input maxLength={60} value={setup.topic ?? ''} onChange={e => onChange({ ...currentSetup, topic: e.target.value })} placeholder="Ví dụ: Đồ vật, Động vật, Hiện tượng…" />
                </label>
                <label>
                  Độ khó
                  <select value={setup.difficulty ?? 'Trung bình'} onChange={e => onChange({ ...currentSetup, difficulty: e.target.value })}>
                    {DIFFICULTIES.map(diff => <option key={diff} value={diff}>{diff}</option>)}
                  </select>
                </label>
              </div>
              <label>
                Từ khóa bí mật
                <input
                  maxLength={80}
                  value={setup.keyword}
                  onChange={e => {
                    setDraftApproved(false);
                    onChange({
                      ...currentSetup,
                      keyword: e.target.value,
                      ...(setup.hintsShuffled ? {
                        hints: Array.from({ length: hintCount }, () => ''),
                        hintDetails: undefined,
                        extras: [],
                        hintsShuffled: false,
                      } : {}),
                    });
                  }}
                  placeholder="Ví dụ: Máy bán hàng tự động"
                />
              </label>
              {setup.keyword.trim() && <Button type="button" variant="secondary" disabled={blocked || aiBusy}
                onClick={() => { setTab('ai'); void generateWithAI(); }}>
                <Sparkles size={16} /> Tạo gợi ý từ từ khóa này
              </Button>}
            </>
          ) : (
            <p className="small-note"><strong>Từ khóa bí mật:</strong> {setup.keyword}</p>
          )}

          <div className={`bingo-setup-grid bingo-online-setup-grid${tab === 'ai' ? ' is-preview' : ''}`}>
            <div>
              <h3>{tab === 'manual' ? `${hintCount} gợi ý chính (${effectiveCount} người × 2)` : `${effectiveCount} tổ hợp · mỗi tổ hợp 2 gợi ý`}</h3>
              {tab === 'manual' ? (
                Array.from({ length: hintCount }, (_, index) => (
                  <label key={index}>
                    Gợi ý {index + 1}
                    <input
                      maxLength={240}
                      value={setup.hints[index] ?? ''}
                      onChange={e => updateHints(index, e.target.value)}
                      placeholder="Ngắn gọn, gián tiếp, đúng thực tế"
                    />
                  </label>
                ))
              ) : (
                <div className="bingo-hint-preview-grid">
                  {Array.from({ length: effectiveCount }, (_, index) => {
                    const player = selectedPlayers[index];
                    return (
                      <article className="bingo-hint-preview-card" key={index}>
                        <h4>Tổ hợp {index + 1}{player ? ` · ${player.name}` : ''}</h4>
                        {[index * 2, index * 2 + 1].map(i => <div key={i} className="bingo-reviewed-clue">
                          <button type="button" className="bingo-edit-clue" aria-label={`Sửa gợi ý ${i + 1}: ${setup.hints[i]}`} disabled={blocked} onClick={() => setEditingHint(i)}>{setup.hints[i]}</button>
                          {setup.hintDetails?.[i]?.explanation && <details>
                            <summary>Giải thích</summary>
                            <p>{setup.hintDetails[i].explanation}</p>
                          </details>}
                        </div>)}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
            {tab === 'ai' && <div>
              <h3>Gợi ý bổ sung theo thứ tự mở</h3>
              <ol>{setup.extras.map(hint => <li key={hint}>{hint}</li>)}</ol>
              {setup.synonyms.length > 0 && <p>Tên gọi được chấp nhận: {setup.synonyms.join(', ')}</p>}
              {setup.riskReview && <p>{setup.riskReview}</p>}
            </div>}
            {tab === 'manual' && <div>
              <h3>Gợi ý bổ sung (3–4 gợi ý, từ khó đến dễ)</h3>
              {[0, 1, 2, 3].map(index => (
                <label key={index}>
                  Gợi ý {index + 1}
                  <input
                    maxLength={240}
                    value={setup.extras[index] ?? ''}
                    onChange={e => {
                      setDraftApproved(false);
                      onChange({
                        ...currentSetup,
                        extras: Array.from({ length: 4 }, (_, idx) => (idx === index ? e.target.value : setup.extras[idx] ?? '')),
                      });
                    }}
                    placeholder={
                      index === 0 ? 'Mơ hồ định hướng'
                        : index === 1 ? 'Thu hẹp nhóm đáp án'
                          : index === 2 ? 'Hé lộ đặc điểm quan trọng'
                            : 'Khá rõ (không nói thẳng đáp án)'
                    }
                  />
                </label>
              ))}
            </div>}
          </div>
        </div>
      )}

      {playerCount < 4 && (
        <p className="small-note">Đang có {playerCount}/4 người chơi tối thiểu. Bạn có thể soạn hoặc nhờ AI lập đề sẵn (mặc định {effectiveCount} người) trong lúc chờ mọi người vào phòng.</p>
      )}
      {validationError && <div className="notice" role="status"><p>{validationError}</p></div>}
      {tab !== 'manual' && !draftApproved && playerCount >= 4 && !validationError && (
        <p className="small-note">Nhấn “Duyệt đề này” ở trên trước khi Chốt tạo & chia thẻ chính thức.</p>
      )}

      {editingHint !== undefined && <BingoHintEditor index={editingHint} setup={currentSetup}
        onClose={() => setEditingHint(undefined)}
        onSave={hint => {
          onChange({ ...currentSetup,
            hints: setup.hints.map((text, i) => i === editingHint ? hint.text : text),
            hintDetails: setup.hints.map((text, i) => i === editingHint ? hint : setup.hintDetails?.[i] ?? { text }),
            riskReview: undefined,
          });
          setDraftApproved(false);
          setEditingHint(undefined);
        }} />}

      <div className="mod-actions">
        <Button disabled={!canSubmitStart} onClick={() => onStart(cleanBingoSetup(currentSetup))}>
          {tab === 'manual' ? 'Chia thẻ & bắt đầu' : 'Chốt tạo & chia thẻ'}
        </Button>
      </div>
    </fieldset>
  );
}
