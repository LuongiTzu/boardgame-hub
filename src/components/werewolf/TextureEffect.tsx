import { useEffect, useRef, useState } from 'react';
import './texture-effects.css';

export type TextureKind = 'fog'|'smoke'|'heal'|'spirit'|'shield'|'seal';
const sheets = {
  shield: { source: 'light_shield_01', cols: 8, rows: 5, frames: 40, fps: 30 },
  seal: { source: 'dark_aura_01', cols: 8, rows: 5, frames: 40, fps: 30 },
} as const;
const imageCache = new Map<string, Promise<HTMLImageElement>>();
function loadSheet(source: string) {
  let pending = imageCache.get(source);
  if (!pending) {
    pending = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => { imageCache.delete(source); reject(new Error('Không tải được ảnh hiệu ứng.')); };
      image.src = `/art/effects/kanaworks/${source}.webp`;
    });
    imageCache.set(source, pending);
  }
  return pending;
}

function Flipbook({ kind }: { kind: 'shield'|'seal' }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const sheet = sheets[kind];
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let cancelled = false, request = 0, bitmap: HTMLImageElement | undefined, start = 0;
    const draw = (frame: number, opacity: number) => {
      if (!bitmap) return;
      const bounds = element.getBoundingClientRect();
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(bounds.width * ratio)), height = Math.max(1, Math.round(bounds.height * ratio));
      if (element.width !== width || element.height !== height) { element.width = width; element.height = height; }
      ctx.clearRect(0, 0, width, height);
      const cellWidth = bitmap.naturalWidth / sheet.cols, cellHeight = bitmap.naturalHeight / sheet.rows;
      // The ground aura occupies the lower half of its atlas cell; fill the tile
      // with the visible ring instead of reserving space for transparent pixels.
      const renderHeight = height * (kind === 'seal' ? 2 : .98);
      const renderWidth = renderHeight * cellWidth / cellHeight;
      ctx.globalAlpha = opacity;
      ctx.drawImage(bitmap, (frame % sheet.cols) * cellWidth, Math.floor(frame / sheet.cols) * cellHeight,
        cellWidth, cellHeight, width - renderWidth - 4 * ratio, height - renderHeight, renderWidth, renderHeight);
      element.dataset.frame = String(frame);
    };
    const run = (now: number) => {
      if (cancelled || media.matches) return;
      if (!start) start = now;
      const frame = Math.floor((now - start) * sheet.fps / 1000);
      if (frame >= sheet.frames) {
        draw(18, .5); element.dataset.playback = 'complete'; return;
      }
      draw(frame, .9); request = requestAnimationFrame(run);
    };
    const onPreference = () => {
      cancelAnimationFrame(request);
      if (bitmap) { draw(18, .5); element.dataset.playback = 'static'; }
    };
    media.addEventListener('change', onPreference);
    void loadSheet(sheet.source).then(image => {
      if (cancelled) return;
      bitmap = image; element.dataset.loaded = 'true';
      if (media.matches) onPreference();
      else { element.dataset.playback = 'playing'; request = requestAnimationFrame(run); }
    }).catch(() => { if (!cancelled) element.dataset.playback = 'unavailable'; });
    const observer = new ResizeObserver(() => { if (bitmap && element.dataset.playback !== 'playing') draw(18, .5); });
    observer.observe(element);
    return () => { cancelled = true; cancelAnimationFrame(request); observer.disconnect(); media.removeEventListener('change', onPreference); };
  }, [kind]);
  return <canvas ref={canvas} className="texture-flipbook" data-atlas={sheets[kind].source} aria-hidden="true" />;
}

export function TextureEffect({ kind }: { kind: TextureKind }) {
  const [ready, setReady] = useState(false);
  const isSheet = kind === 'shield' || kind === 'seal';
  const source = kind === 'fog' ? 'fog' : kind === 'smoke' ? 'smoke' : 'flare';
  return <span className={`texture-effect texture-${kind}${ready ? ' texture-ready' : ''}`} data-texture={kind} aria-hidden="true">
    {isSheet ? <Flipbook kind={kind} /> : <>
      <img className="texture-layer texture-layer-one" src={`/art/effects/textures/${source}.webp`} alt="" draggable={false} onLoad={()=>setReady(true)} />
      <img className="texture-layer texture-layer-two" src={`/art/effects/textures/${source}.webp`} alt="" draggable={false} />
      {(kind === 'heal' || kind === 'spirit') && <img className="texture-layer texture-layer-three" src="/art/effects/textures/flare.webp" alt="" draggable={false} />}
    </>}
  </span>;
}
