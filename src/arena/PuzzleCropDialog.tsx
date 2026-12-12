import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { drawPuzzleCrop, uploadPuzzleImage, type Crop } from './puzzle-image';
import type { Session } from '../lib/db';

function centeredCrop(image: HTMLImageElement, size: number, cx: number, cy: number): Crop {
  return {
    size,
    x: Math.max(0, Math.min(cx - size / 2, image.naturalWidth - size)),
    y: Math.max(0, Math.min(cy - size / 2, image.naturalHeight - size)),
  };
}

export default function PuzzleCropDialog({file, session, onCancel, onSave}: {
  file: File; session: Session; onCancel: () => void; onSave: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{id: number; x: number; y: number} | null>(null);
  const [image, setImage] = useState<HTMLImageElement>();
  const [crop, setCrop] = useState<Crop>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const url = URL.createObjectURL(file);
    const img = new Image();
    let active = true;
    img.src = url;
    img.decode().then(() => {
      if (!active) return;
      setImage(img);
      setCrop(centeredCrop(img, Math.min(img.naturalWidth, img.naturalHeight), img.naturalWidth / 2, img.naturalHeight / 2));
    }).catch(() => { if (active) setError('Không đọc được ảnh. Hãy chọn ảnh JPG, PNG hoặc WebP.'); });
    return () => { active = false; URL.revokeObjectURL(url); el.close(); };
  }, [file]);
  useLayoutEffect(() => {
    if (image && crop && canvas.current) drawPuzzleCrop(canvas.current, image, crop);
  }, [crop, image]);

  function pan(dx: number, dy: number) {
    if (busy || !image) return;
    setCrop(c => c && centeredCrop(image, c.size, c.x + c.size * (.5 + dx), c.y + c.size * (.5 + dy)));
  }
  const baseSize = image ? Math.min(image.naturalWidth, image.naturalHeight) : 1;
  const zoom = crop ? Math.round(100 * baseSize / crop.size) : 100;
  async function save() {
    if (!image || !crop || busy) return;
    setBusy(true);
    setError('');
    try { onSave(await uploadPuzzleImage(session, image, crop)); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }

  return <dialog className="puzzle-crop" ref={dialog} aria-labelledby="crop-title"
    onCancel={e => { e.preventDefault(); if (!busy) onCancel(); }}>
    <h2 id="crop-title">Chọn vùng ghép tranh</h2>
    <p>Kéo ảnh để đặt phần muốn ghép vào khung vuông.</p>
    {image && crop ? <>
      <canvas ref={canvas} width={768} height={768} tabIndex={0} aria-label="Vùng cắt ảnh, dùng phím mũi tên để di chuyển"
        onPointerDown={e => {
          if (busy || !e.isPrimary || e.button !== 0) return;
          drag.current = {id:e.pointerId, x:e.clientX, y:e.clientY};
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          const last = drag.current;
          if (!last || e.pointerId !== last.id) return;
          const width = e.currentTarget.getBoundingClientRect().width;
          pan((last.x - e.clientX) / width, (last.y - e.clientY) / width);
          last.x = e.clientX; last.y = e.clientY;
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={e => {
          const delta: Record<string, [number, number]> = {ArrowLeft:[-.04,0], ArrowRight:[.04,0], ArrowUp:[0,-.04], ArrowDown:[0,.04]};
          if (delta[e.key]) { e.preventDefault(); pan(...delta[e.key]); }
        }}/>
      <label className="crop-zoom">Thu phóng <output>{zoom}%</output>
        <input aria-label="Thu phóng" disabled={busy} type="range" min="100" max="400" step="5" value={zoom}
          onChange={e => setCrop(centeredCrop(image, baseSize * 100 / Number(e.target.value), crop.x + crop.size / 2, crop.y + crop.size / 2))}/>
      </label>
    </> : !error && <p role="status">Đang mở ảnh…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="crop-actions">
      <button type="button" disabled={busy} onClick={onCancel}>Hủy</button>
      <button type="button" disabled={!image || busy} onClick={() => void save()}>{busy ? 'Đang tải ảnh…' : 'Dùng vùng này'}</button>
    </div>
  </dialog>;
}
