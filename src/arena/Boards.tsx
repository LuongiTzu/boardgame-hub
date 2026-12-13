import { roleFaces, tileNames, tileSize, tileUrl } from './role-tiles';
import MineBoard from './MineBoard';
import { type CSSProperties, memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  advanceBoard,
  blocks,
  fallMs,
  landingY,
  pieceAt,
  pour,
  sizes,
  type Board,
  type Bricks,
  type Jigsaw,
  type Move,
  type Round,
} from '../../shared/arena-games';
const icons = [
  '🍓',
  '🍋',
  '🍇',
  '🥝',
  '🍒',
  '🍑',
  '🥕',
  '🌽',
  '🍉',
  '🍍',
  '🍅',
  '🍄',
  '🦊',
  '🐳',
  '🐙',
  '🦋',
  '🐝',
  '🐢',
  '🐠',
  '🐧',
];
const colors = [
  '#ed575f',
  '#2f70d2',
  '#e1ac32',
  '#478d65',
  '#9858ce',
  '#e98149',
  '#4cb7c3',
  '#d75397',
  '#707d99',
  '#967146',
];
const puzzleImages = [
  '/art/roles/day.webp',
  '/art/roles/day2.webp',
  '/art/roles/night.webp',
];
export function preloadPuzzle(level: number, image?: string) {
  const img = new Image();
  img.src = image ?? puzzleImages[level];
}
type Props = {
  image?: string;
  tiles?: HTMLImageElement;
  roundKey: string;
  roundSeed: number;
  board: Board;
  round: Round;
  elapsed: number;
  disabled: boolean;
  move: (m: Move) => void;
};
const Piece = memo(function Piece({ id, n, image, seed, outline = false }: { id: number; n: number; image: string; seed?: number; outline?: boolean }) {
  const clipId = useId();
  const x = id % n, y = Math.floor(id / n);
  // Neighbours trace the same cubic curves in opposite directions.
  function edge(vertical: boolean, row: number, col: number, reverse: boolean) {
    const border = vertical ? col : row;
    const hash = Math.imul(((row + 1) * 131 + col * 17 + (vertical ? 79 : 0)) ^ (seed ?? 0), 0x45d9f3b) >>> 0;
    const center = 44 + hash % 13;
    const depth = (hash & 65536 ? 1 : -1) * (15 + hash % 5);
    const point = (u: number, v = 0) => vertical
      ? [(col - x) * 100 + v, u].join(' ')
      : [u, (row - y) * 100 + v].join(' ');
    const end = point(reverse ? 0 : 100);
    if (border === 0 || border === n) return 'L' + end;
    const sign = reverse ? -1 : 1;
    return 'L' + point(center - sign * 8) +
      ' C' + point(center, 0) + ' ' + point(center - sign * 18, depth) + ' ' + point(center, depth) +
      ' C' + point(center + sign * 18, depth) + ' ' + point(center, 0) + ' ' + point(center + sign * 8) + ' L' + end;
  }
  const path = ['M0 0', edge(false,y,x,false), edge(true,y,x+1,false),
    edge(false,y+1,x,true), edge(true,y,x,true), 'Z'].join(' ');
  return <svg className="arena-piece" viewBox="0 0 100 100" aria-hidden="true">
    {!outline && <><defs><clipPath id={clipId}><path d={path}/></clipPath></defs>
    <image href={image} x={-100*x} y={-100*y}
      width={100*n} height={100*n} preserveAspectRatio="xMidYMid slice" clipPath={'url(#' + clipId + ')'}/></>}
    <path d={path} fill="none" stroke={outline ? "#33516a" : "#69cfb7"} strokeWidth={outline ? 1 : 1.6}/>
  </svg>;
});
function Puzzle({
  image,
  board: b,
  move,
  disabled,
}: {
  board: Jigsaw;
  image: string;
  move: Props['move'];
  disabled: boolean;
}) {
  const [selected, select] = useState<number | null>(null),
    [zoom, setZoom] = useState(false),
    [peek, setPeek] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; ax: number; ay: number; size: number } | null>(null),
    suppressClick = useRef(false);
  const ghost = useRef<HTMLDivElement>(null);
  const [dragPiece, setDragPiece] = useState<number | null>(null);
  const tray = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const remaining = b.cells.filter(cell => cell < 0).length;
  useEffect(() => {
    const strip = tray.current!;
    const range = slider.current!;
    function sync() {
      const limit = strip.scrollWidth - strip.clientWidth;
      range.max = String(limit);
      range.value = String(strip.scrollLeft);
      range.disabled = limit <= 0;
    }
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(strip);
    strip.addEventListener('scroll', sync);
    return () => {
      observer.disconnect();
      strip.removeEventListener('scroll', sync);
    };
  }, [remaining]);
  const surface = useRef<HTMLDivElement>(null);
  const sound = useRef<AudioContext | null>(null);
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (!flash) return;
    const animations = Array.from(surface.current?.querySelectorAll('[data-filled] svg > path') ?? [], path =>
      path.animate([{stroke: '#51ff7b', strokeWidth: 3}, {stroke: '#69cfb7', strokeWidth: 1.6}], {duration: 420}));
    return () => animations.forEach(animation => animation.cancel());
  }, [flash]);
  useEffect(() => () => { void sound.current?.close().catch(() => {}); }, []);
  function clearGhost() { setDragPiece(null); }
  function place(id: number, cell: number, dx = 0, dy = 0) {
    if (disabled) return;
    move({a: id, b: cell, dx, dy});
    select(null);
    if (id !== cell || Math.hypot(dx, dy) > .45 || (b.cells[id] === id && !b.offsets?.[id])) return;
    setFlash(v => v + 1);
    try {
      const ctx = sound.current ??= new AudioContext();
      void ctx.resume().catch(() => {});
      const tone = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
      tone.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(.001, now);
      gain.gain.exponentialRampToValueAtTime(.05, now + .012);
      gain.gain.exponentialRampToValueAtTime(.001, now + .16);
      tone.connect(gain).connect(ctx.destination);
      tone.start(now); tone.stop(now + .17);
    } catch { /* Visual feedback also works without audio. */ }
  }
  function pieceProps(id: number) {
    return {
      onPointerDown: (e: React.PointerEvent) => {
        if (disabled || !e.isPrimary || e.button !== 0) return;
        // Keep focus on a stationary element while moving or removing the tile.
        e.preventDefault();
        surface.current?.focus({ preventScroll: true });
        suppressClick.current = false;
        const box = (e.currentTarget.querySelector('svg') ?? e.currentTarget).getBoundingClientRect();
        drag.current = { id, x: e.clientX, y: e.clientY,
          ax: (e.clientX - box.left) / box.width, ay: (e.clientY - box.top) / box.height,
          size: surface.current!.clientWidth / b.n };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!drag.current || !ghost.current) return;
        if (
          Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y) < 5
        )
          return;
        setDragPiece(id);
        const {size, ax, ay} = drag.current;
        Object.assign(ghost.current.style, { width: size + 'px', height: size + 'px',
          transform: `translate3d(${e.clientX - ax * size}px,${e.clientY - ay * size}px,0)` });

      },
      onPointerUp: (e: React.PointerEvent) => {
        clearGhost();
        const start = drag.current;
        drag.current = null;
        if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5)
          return;
        suppressClick.current = true;
        const bounds = surface.current!.getBoundingClientRect();
        if (e.clientX >= bounds.left && e.clientX <= bounds.right && e.clientY >= bounds.top && e.clientY <= bounds.bottom) {
          const clamp = (v: number) => Math.max(0, Math.min(b.n - 1, v));
          const x = clamp((e.clientX - bounds.left) / start.size - start.ax);
          const y = clamp((e.clientY - bounds.top) / start.size - start.ay);
          place(id, Math.round(y) * b.n + Math.round(x), x - Math.round(x), y - Math.round(y));
        } else if (tray.current?.contains(document.elementFromPoint(e.clientX, e.clientY)) && b.cells[id] >= 0) {
          move({a: id, b: -1}); select(null);
        } else select(start.id);
      },
      onPointerCancel: () => {
        drag.current = null;
        clearGhost();
      },
      onClick: () => {
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        select(id === selected ? null : id);
      },
    };
  }
  return (
    <>
      <div ref={ghost} className="arena-ghost" hidden={dragPiece === null} aria-hidden="true">
        {dragPiece !== null && <Piece image={image} seed={b.cutSeed} id={dragPiece} n={b.n}/>}
      </div>
      <p>
        Chạm mảnh rồi chạm ô, hoặc kéo mảnh đến vị trí bạn muốn.
      </p>
      <div className="arena-actions puzzle-toolbar">
        <div className="puzzle-reference-slot">
          {peek && <img className="puzzle-reference" alt="Ảnh mẫu" src={image}/>}
        </div>
        <button onClick={() => setZoom(!zoom)}>
          {zoom ? 'Thu nhỏ' : 'Phóng to'}
        </button>
        <button className="puzzle-reference-toggle" disabled={!peek && (disabled || (b.previews ?? 0) >= 4)} onClick={() => {
          if (!peek) move({a: -1});
          setPeek(!peek);
        }}>
          {peek ? 'Ẩn ảnh mẫu' : 'Xem ảnh mẫu'} · {4 - (b.previews ?? 0)}/4
        </button>
          <button
            disabled={disabled || selected === null || b.cells[selected] < 0}
            onClick={() => {
              if (selected === null) return;
              move({ a: selected, b: -1 });
              select(null);
            }}
          >
            Đưa mảnh về khay
          </button>
      </div>
      <div className="arena-scroll">

        <div
          ref={surface} className="arena-puzzle" tabIndex={-1} aria-label="Bàn ghép tranh"
          style={{
            gridTemplateColumns: 'repeat(' + b.n + ',1fr)',
            width: zoom ? '155%' : '100%',
          }}
        >
          {b.cells.map((_, cell) => <button key={'slot'+cell} disabled={disabled}
            data-cell={cell} aria-label={'Ô ' + (cell + 1)}
            onClick={() => { if (selected !== null) place(selected, cell); }}>
            <Piece image={image} seed={b.cutSeed} id={cell} n={b.n} outline/>
          </button>)}
          {b.cells.map((cell,id) => {
            if (cell < 0) return null;
            const [dx,dy] = b.offsets?.[id] ?? [0,0];
            return <button key={'tile'+id} disabled={disabled} data-filled data-piece={id}
              aria-label={'Mảnh tại ô ' + (cell + 1)} aria-pressed={selected === id}
              className={selected === id ? 'chosen' : ''}
              style={{left: (cell % b.n + dx)*100/b.n+'%', top: (Math.floor(cell/b.n)+dy)*100/b.n+'%',
                width: 100/b.n+'%', opacity: dragPiece === id ? 0 : undefined}}
              {...pieceProps(id)}><Piece image={image} seed={b.cutSeed} id={id} n={b.n}/></button>;
          })}
        </div>
      </div>
      <div className="arena-tray-tools">
        <strong>Khay mảnh · {remaining}</strong>
        <button aria-label="Cuộn khay sang trái" onClick={() => tray.current?.scrollBy({left: -tray.current.clientWidth * .8})}>‹</button>
        <button aria-label="Cuộn khay sang phải" onClick={() => tray.current?.scrollBy({left: tray.current.clientWidth * .8})}>›</button>
      </div>
      <div ref={tray} className="arena-tray" aria-label="Khay mảnh">
        {b.tray
          .filter((i) => b.cells[i] < 0)
          .map((i) => (
            <button
              disabled={disabled}
              key={i}
              className={selected === i ? 'chosen' : ''}
              aria-label={'Mảnh ' + (b.tray.indexOf(i) + 1)}
              aria-pressed={selected === i}
              style={{opacity: dragPiece === i ? 0 : undefined}}
              data-piece={i}
              {...pieceProps(i)}
            ><Piece image={image} seed={b.cutSeed} id={i} n={b.n}/></button>
          ))}
      </div>
      <input ref={slider} className="arena-tray-slider" type="range" min="0" defaultValue="0"
        aria-label="Cuộn khay mảnh" onInput={e => {
          if (tray.current) tray.current.scrollLeft = Number(e.currentTarget.value);
        }}/>
    </>
  );
}
const brickColors = ['#26d9ee', '#ffd34d', '#b884ff', '#4be092', '#ff657a', '#589cff', '#ff9e52'];
function TileImage({ face, x, y, size }: { face: number; x?: number; y?: number; size: number | string }) {
  return <svg aria-hidden="true" x={x} y={y} width={size} height={size}
    viewBox={`0 0 ${tileSize} ${tileSize}`}>
    <svg width={tileSize} height={tileSize}>
      <image href={tileUrl} x={-(face % 5) * tileSize} y={-Math.floor(face / 5) * tileSize}
        width={5 * tileSize} height={4 * tileSize}/>
    </svg>
  </svg>;
}
function BrickBoard({
  tiles,
  board,
  round,
  elapsed,
  disabled,
  move,
}: Omit<Props, 'board'> & { board: Bricks }) {
  const brickFaces = useMemo(() => roleFaces(board.seed, 7), [board.seed]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = useRef<{index: number; x: number; y: number} | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number; at: number; steps: number; horizontal: boolean } | null>(null);
  const action = useRef(move);
  action.current = move;
  useEffect(() => {
    const b = structuredClone(board);
    advanceBoard(b, round, Math.max(0, elapsed));
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const start = performance.now();
    const origin = drawn.current?.index === b.index ? drawn.current : b;
    const animate = !disabled && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    const draw = (now: number) => {
      const t = animate ? Math.min(1, (now - start) / 65) : 1;
      const x = origin.x + (b.x - origin.x) * t, y = origin.y + (b.y - origin.y) * t;
      drawn.current = {index: b.index, x, y};
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.fillStyle = '#071a2c';
      ctx.fillRect(0, 0, 200, 400);
      ctx.fillStyle = '#122c40';
      for (let x = 0; x < 200; x += 20) ctx.fillRect(x, 0, 1, 400);
      for (let y = 0; y < 400; y += 20) ctx.fillRect(0, y, 200, 1);
      const square = (x: number, y: number, v: number) => {
        ctx.fillStyle = brickColors[v - 1];
        ctx.fillRect(x * 20 + 1, y * 20 + 1, 18, 18);
        if (tiles) {
          const face = brickFaces[v - 1];
          ctx.drawImage(tiles, face % 5 * tileSize, Math.floor(face / 5) * tileSize, tileSize, tileSize,
            x * 20 + 3, y * 20 + 3, 14, 14);
          return;
        }
        ctx.fillStyle = '#ffffff66';
        ctx.fillRect(x * 20 + 1, y * 20 + 1, 18, 3);
        ctx.fillStyle = '#00000044';
        ctx.fillRect(x * 20 + 1, y * 20 + 16, 18, 3);
      };
      b.field.forEach((row, y) =>
        row.forEach((v, x) => {
          if (v) square(x, y, v);
        }),
      );
      if (!b.dead) {
        if (round.level === 0) {
          const landing = landingY(b);
          ctx.strokeStyle = brickColors[b.piece];
          ctx.globalAlpha = .55;
          for (const [dx, dy] of blocks(b.piece, b.rotation))
            ctx.strokeRect((b.x + dx) * 20 + 2, (landing + dy) * 20 + 2, 16, 16);
          ctx.globalAlpha = 1;
        }
        for (const [dx, dy] of blocks(b.piece, b.rotation))
          square(x + dx, y + dy, b.piece + 1);
      }
      if (b.lastClear) {
        const age = Math.max(0, elapsed + (disabled ? 0 : now - start) - b.lastClear.at) / 420;
        if (age < 1) {
          const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          ctx.globalAlpha = (1 - age) * .7;
          ctx.fillStyle = '#acfff1';
          for (const row of b.lastClear.rows) {
            ctx.fillRect(0, row * 20 + 7, 200, 5);
            if (!reduced) for (let i = 0; i < 26; i++) {
              const x = (i * 37 % 200) + Math.sin(i) * 8 * age;
              ctx.fillRect(x, row * 20 + 9 - (8 + i % 6 * 4) * age, 2, 2);
            }
          }
          ctx.globalAlpha = 1;
        }
      }
      if (animate && ((t < 1 && (origin.x !== b.x || origin.y !== b.y)) ||
        (b.lastClear && elapsed + now - start - b.lastClear.at < 420))) frame = requestAnimationFrame(draw);
    };
    draw(start);
    return () => cancelAnimationFrame(frame);
  }, [board, elapsed, round, disabled, tiles, brickFaces]);
  useEffect(() => {
    const keys: Record<string, number> = {
      ArrowLeft: 0,
      ArrowRight: 1,
      ArrowUp: 2,
      ArrowDown: 3,
      ' ': 4,
    };
    const key = (e: KeyboardEvent) => {
      if (
        disabled ||
        !(e.key in keys) ||
        e.target instanceof HTMLInputElement ||
        (e.key === ' ' && e.target instanceof HTMLButtonElement)
      )
        return;
      e.preventDefault();
      action.current({ a: keys[e.key] });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [disabled]);
  return (
    <>
      <p>
        Đã xóa {board.lines}/{sizes.bricks[round.level]} hàng · Nhịp rơi{' '}
        {fallMs[round.level]} ms
      </p>
      <div className="arena-brick-stage"><canvas
        className="arena-bricks"
        width={400}
        height={800}
        ref={canvas}
        onPointerDown={e => {
          if (disabled || !e.isPrimary || e.button !== 0) return;
          gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), steps: 0, horizontal: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          const g = gesture.current;
          if (!g || g.id !== e.pointerId || disabled) return;
          const dx = e.clientX - g.x, dy = e.clientY - g.y;
          if (!g.horizontal && Math.abs(dx) > Math.max(10, Math.abs(dy))) g.horizontal = true;
          if (!g.horizontal) return;
          const steps = Math.max(-10, Math.min(10, Math.trunc(dx / (e.currentTarget.clientWidth / 10))));
          while (g.steps !== steps) {
            const dir = Math.sign(steps - g.steps);
            move({ a: dir < 0 ? 0 : 1 });
            g.steps += dir;
          }
        }}
        onPointerUp={e => {
          const g = gesture.current;
          gesture.current = null;
          if (!g || g.id !== e.pointerId || g.horizontal || disabled) return;
          const dy = e.clientY - g.y;
          if (Math.hypot(e.clientX - g.x, dy) < 10) move({ a: 2 });
          else if (dy > 15) move({ a: dy > 42 && performance.now() - g.at < 320 ? 4 : 3 });
        }}
        onPointerCancel={() => { gesture.current = null; }}
        aria-label="Bàn xếp gạch"
      /><aside className="arena-next"><b>Tiếp theo</b>
        {[1, 2, 3].map(offset => {
          const piece = pieceAt(board.seed, board.index + offset);
          return <svg key={offset} viewBox="-0.3 -0.3 4.6 4.6" aria-hidden="true">
            {blocks(piece, 0).map(([x,y]) => <g key={x+','+y}>
              <rect x={x} y={y} width=".94" height=".94" rx=".1" fill={brickColors[piece]}/>
              {tiles && <TileImage face={brickFaces[piece]} x={x+.12} y={y+.12} size={.7}/>}
            </g>)}
          </svg>;
        })}
        <b>Hàng</b><strong>{board.lines}/{sizes.bricks[round.level]}</strong>
      </aside></div>
      <p className="arena-brick-help">Chạm để xoay · Kéo ngang để dịch · Vuốt xuống để hạ một ô, vuốt nhanh xuống để thả ngay.</p>
      <div className="arena-controls">
        {['←', '→', 'Xoay', '↓', 'Thả'].map((s, i) => (
          <button
            disabled={disabled}
            key={i}
            aria-label={
              ['Sang trái', 'Sang phải', 'Xoay', 'Rơi nhanh', 'Thả ngay'][i]
            }
            onClick={() => move({ a: i })}
          >
            {s}
          </button>
        ))}
      </div>
    </>
  );
}
export default function Boards(props: Props) {
  useEffect(() => {
    if (!window.matchMedia('(max-width: 720px)').matches) return;
    const frame = requestAnimationFrame(() => {
      const board = document.querySelector('.arena-play-area :is(.arena-memory, .arena-brick-stage, .arena-scroll)');
      board?.scrollIntoView({block: 'start', behavior: 'instant'});
    });
    return () => cancelAnimationFrame(frame);
  }, [props.roundKey]);
  const { board: b, round, disabled, move } = props;
  if (b.kind === 'jigsaw')
    return <Puzzle image={props.image ?? puzzleImages[round.level]} board={b} move={move} disabled={disabled} />;
  if (b.kind === 'mines') return <MineBoard {...props} board={b} />;
  if (b.kind === 'bricks') return <BrickBoard {...props} board={b} />;
  if (b.kind === 'memory') return <MemoryBoard {...props} board={b}/>;
  return <WaterBoard smallTube={b.smallTube} tubes={b.tubes} canUndo={!!b.history?.length} move={move} disabled={disabled}/>;
}
function MemoryBoard({ board: b, round, elapsed, disabled, move, tiles, roundKey, roundSeed }: Omit<Props, 'board'> & { board: Extract<Board, {kind: 'memory'}> }) {
  const [locked, setLocked] = useState<boolean | undefined>(() => {
    if (!round.roleArt) return;
    try {
      const saved = sessionStorage.getItem('arena-memory-faces');
      if (saved === roundKey + ':photo') return true;
      if (saved === roundKey + ':classic') return false;
    } catch { /* Storage can be unavailable in private browsing. */ }
  });
  const photos = round.roleArt && (locked ?? !!tiles);
  function flip(index: number) {
    if (round.roleArt && locked === undefined) {
      setLocked(!!photos);
      try { sessionStorage.setItem('arena-memory-faces', roundKey + (photos ? ':photo' : ':classic')); } catch { /* Keep the choice in memory. */ }
    }
    move({ a: index });
  }
  const pairs = sizes.memory[round.level];
  const faces = useMemo(() => roleFaces(roundSeed, pairs), [roundSeed, pairs]);
  const n = pairs * 2;
  const columns = n === 40 ? 5 : 4;
  const mismatch = b.hideAt > elapsed;
  return (
    <>
      <p>
        Lật hai thẻ cùng hình · {b.matched.length / 2}/{n / 2} cặp
      </p>
      <div
        className="arena-memory"
        style={{
          '--mobile-cols': columns,
          '--mobile-rows': Math.ceil(n / columns),
          gridTemplateColumns: 'repeat(var(--memory-cols,var(--mobile-cols)),minmax(0,1fr))',
        } as CSSProperties}
      >
        {Array.from({ length: n }, (_, i) => {
          const face =
            b.hideAt && elapsed >= b.hideAt && b.open.includes(i)
              ? undefined
              : b.faces[i];
          const photo = face === undefined ? undefined : faces[face];
          return (
            <button
              key={i}
              disabled={disabled || mismatch || face !== undefined}
              className={
                b.matched.includes(i)
                  ? 'matched'
                  : mismatch && b.open.includes(i)
                    ? 'revealed mismatch'
                  : face !== undefined
                    ? 'revealed'
                    : ''
              }
              aria-label={
                'Thẻ ' +
                (i + 1) +
                (face !== undefined ? ' ' + (photos && photo !== undefined ? tileNames[photo] : icons[face]) : '')
              }
              onClick={() => flip(i)}
            >
              <span className="arena-card-inner"><span className="arena-card-back" aria-hidden="true">○<br/>△<br/>□</span><span className="arena-card-front" aria-hidden="true">{face !== undefined && (photos && photo !== undefined ? tiles ? <TileImage face={photo} size="100%"/> : tileNames[photo] : icons[face])}</span></span>
            </button>
          );
        })}
      </div>
    </>
  );
}
const pourDurationMs = 380;
type PourAnimation = {
  from: number; to: number; source: number[]; oldFill: number; amount: number;
  dx: number; dy: number; side: number;
};
function WaterBoard({ tubes, smallTube, canUndo, move, disabled }: { smallTube?: number; tubes: number[][]; canUndo: boolean; move: Props['move']; disabled: boolean }) {
  const [tube, setTube] = useState<number | null>(null);
  const [flow, setFlow] = useState<PourAnimation | null>(null);
  const rack = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!flow) return;
    const timer = window.setTimeout(() => setFlow(null), pourDurationMs);
    return () => window.clearTimeout(timer);
  }, [flow]);
  function choose(i: number) {
    if (disabled || flow) return;
    if (tube === null) {
      if (tubes[i].length) setTube(i);
      return;
    }
    setTube(null);
    const next = tubes.map(layers => [...layers]);
    if (!pour(next,tube,i,smallTube)) return;
    const buttons = rack.current!.querySelectorAll('button');
    const from = buttons[tube].getBoundingClientRect(), to = buttons[i].getBoundingClientRect();
    const side = to.left > from.left ? -1 : 1;
    setFlow({from:tube, to:i, source:[...tubes[tube]], oldFill:tubes[i].length,
      amount:next[i].length - tubes[i].length, side,
      dx:to.left-from.left+side*18, dy:to.top-from.top-30});
    move({a:tube,b:i});
  }
  return <>
    <p>Chọn ống nguồn rồi chọn ống đích. Ghép 4 lớp cùng màu để hoàn thành một ống.{smallTube !== undefined && ` Ống phụ số ${smallTube + 1} chứa tối đa 3 lớp.`}</p>
    <div className="arena-actions">
      <button disabled={disabled || !canUndo} onClick={() => { setTube(null); setFlow(null); move({a:-2}); }}>Hoàn tác lượt rót</button>
      <button disabled={disabled} onClick={() => { setTube(null); setFlow(null); move({a:-1}); }}>Làm lại bàn rót</button>
    </div>
    <div className="arena-tubes" ref={rack} style={{'--pour-duration': pourDurationMs + 'ms', gridTemplateColumns:`repeat(${Math.ceil(tubes.length/2)},minmax(0,1fr))`} as CSSProperties}>
      {tubes.map((layers,i) => {
        const source = flow?.from === i, target = flow?.to === i;
        const visible = source ? flow.source : layers;
        const complete = layers.length === 4 && layers.every(c => c === layers[0]);
        return <button key={i} disabled={disabled || !!flow} onClick={() => choose(i)}
          aria-pressed={tube === i} aria-label={'Ống ' + (i+1) + (i === smallTube ? ' (tối đa 3 lớp): ' : ': ') + layers.map(c=>c+1).join(', ')}
          className={[tube===i?'chosen':'',source?'pouring':'',complete?'complete':'',i===smallTube?'tube-short':''].join(' ')}
          style={source ? {'--pour-x':flow.dx+'px','--pour-y':flow.dy+'px','--tilt':(-flow.side*48)+'deg'} as CSSProperties : undefined}>
          <i className="tube-glass">
            {visible.map((c,j)=><span key={j} className={'liquid-layer' +
              (source && j >= visible.length-flow.amount ? ' outgoing' : '') +
              (target && j >= flow.oldFill ? ' incoming' : '')}
              style={{'--liquid':colors[c],'--delay':(-.31*(i+j))+'s'} as CSSProperties}>{c+1}</span>)}
          </i>
          {target && <svg className="tube-stream" viewBox="0 0 60 36" aria-hidden="true">
            <path d={`M ${30+flow.side*18} 3 Q 30 -1 30 36`} fill="none"
              stroke={colors[flow.source[flow.source.length-1]]} strokeWidth="5" strokeLinecap="round"/>
          </svg>}
        </button>;
      })}
    </div>
  </>;
}
