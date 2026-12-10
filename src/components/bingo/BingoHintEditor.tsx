import { useEffect, useRef, useState } from 'react';
import { validateBingoClues, type BingoSetup, type BingoHintItem } from '../../../shared/games/bingo';
import { Button } from '../ui/button';

export function BingoHintEditor({ setup, index, onSave, onClose }: {
  setup: BingoSetup; index: number; onSave: (hint: BingoHintItem) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [text, setText] = useState(setup.hints[index]);
  const [explanation, setExplanation] = useState(setup.hintDetails?.[index]?.explanation ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { request.current?.abort(); element?.close(); };
  }, []);

  const generate = async () => {
    setBusy(true);
    setError('');
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch('/api/bingo/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ keyword: setup.keyword, difficulty: setup.difficulty, playerCount: setup.count,
          extras: setup.extras, replacement: { index, hints: setup.hints } }),
      });
      const data = await response.json() as { proposal?: BingoSetup; error?: string };
      if (!response.ok || !data.proposal) throw new Error(data.error ?? 'Chưa tạo được gợi ý thay thế.');
      setText(data.proposal.hints[index]);
      setExplanation(data.proposal.hintDetails?.[index]?.explanation ?? '');
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không kết nối được Gemini.');
    } finally { setBusy(false); }
  };
  const save = () => {
    const hints = setup.hints.map((hint, i) => i === index ? text.trim() : hint);
    const issue = validateBingoClues({ ...setup, hints });
    if (issue) { setError(issue); return; }
    onSave({ text: text.trim(), explanation: explanation.trim() || undefined });
  };
  return <dialog ref={dialog} className="bingo-hint-dialog" aria-labelledby="bingo-edit-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <h3 id="bingo-edit-title">Thay gợi ý</h3>
    <p className="small-note">Gợi ý cùng thẻ · <strong>{setup.hints[index % 2 === 0 ? index + 1 : index - 1]}</strong></p>
    <label>Gợi ý mới<input autoFocus maxLength={100} value={text} disabled={busy}
      onChange={event => { setText(event.target.value); setExplanation(''); }} /></label>
    <label>Giải thích cho quản trò<textarea value={explanation} maxLength={600} disabled={busy}
      onChange={event => setExplanation(event.target.value)} /></label>
    {error && <p role="alert" className="notice">{error}</p>}
    <div className="bingo-actions">
      <Button variant="secondary" disabled={busy} onClick={() => void generate()}>{busy ? 'Đang tạo…' : 'Nhờ Gemini tạo'}</Button>
      <Button disabled={busy || !text.trim()} onClick={save}>Lưu gợi ý</Button>
      <Button variant="ghost" onClick={onClose}>Hủy</Button>
    </div>
  </dialog>;
}
