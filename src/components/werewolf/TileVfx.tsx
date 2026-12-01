import { useEffect, useRef, type CSSProperties } from 'react';
import { animate } from 'motion/mini';
import './tile-vfx.css';

export type TileVfxKind = 'claws'|'mist'|'impact'|'souls'|'heal'|'shield'|'hearts'|'oil'|'seal';
const particleCounts: Record<TileVfxKind, number> = {
  claws: 9, mist: 6, impact: 8, souls: 9, heal: 7, shield: 5, hearts: 5, oil: 5, seal: 6,
};

/** Original supplemental VFX for roles not covered by the imported Nakama components. */
export function TileVfx({ kind }: { kind: TileVfxKind }) {
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = root.current;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || reducedMotion.matches) return;
    const width = element.clientWidth, height = element.clientHeight;
    const controls: ReturnType<typeof animate>[] = [];
    const rising = kind === 'souls' || kind === 'heal' || kind === 'hearts';
    const cloud = kind === 'mist' || kind === 'oil';
    element.querySelectorAll<HTMLElement>('.tile-vfx-particle').forEach((particle, index) => {
      const angle = (index * 137.5 + 17) * Math.PI / 180;
      const travel = .45 + (index % 4) * .12;
      const dx = Math.cos(angle) * width * (cloud ? .38 : .25) * travel;
      const dy = rising ? -height * (.4 + (index % 3) * .17) : Math.sin(angle) * height * .65 * travel;
      const start = cloud ? .25 : .4;
      const finish = cloud ? 2.2 : kind === 'claws' ? .6 : .15;
      const turn = kind === 'impact' ? Math.round(angle * 180 / Math.PI) : (index % 2 ? 14 : -14);
      controls.push(animate(particle, {
        transform: [`translate(0, 0) rotate(${turn}deg) scale(${start})`, `translate(${dx}px, ${dy}px) rotate(${turn}deg) scale(${finish})`],
        opacity: cloud ? [0, .4, .25, 0] : [0, .95, .8, 0],
      }, { duration: cloud ? 1.1 : .8, delay: index * .035, ease: 'easeOut' }));
    });
    element.querySelectorAll<HTMLElement>('.tile-vfx-ring').forEach((ring, index) => {
      controls.push(animate(ring, {
        transform: ['scale(.2)', `scale(${kind === 'mist' ? 2.6 : 1.6})`], opacity: [0, .7, 0],
      }, { duration: .7, delay: index * .14, ease: 'easeOut' }));
    });
    const stop = () => controls.forEach(control => control.cancel());
    // Respect a preference change even while the short burst is running.
    const onPreference = () => { if (reducedMotion.matches) stop(); };
    reducedMotion.addEventListener('change', onPreference);
    return () => { stop(); reducedMotion.removeEventListener('change', onPreference); };
  }, [kind]);

  return <span ref={root} className={`tile-vfx tile-vfx-${kind}`} data-vfx={kind} aria-hidden="true">
    {Array.from({ length: particleCounts[kind] }, (_, index) => {
      const dispersed = ['souls','heal','mist','oil','hearts'].includes(kind);
      return <i className="tile-vfx-particle" key={index} style={{
        '--particle-x': `${dispersed ? 22 + (index * 19) % 67 : 70}%`,
        '--particle-y': `${dispersed ? 65 + (index % 3) * 8 : 46}%`,
        '--particle-size': `${kind === 'mist' ? 24 + index * 3 : kind === 'oil' ? 20 + index * 5 : 3 + (index % 4) * 2}px`,
      } as CSSProperties} />;
    })}
    {['mist','impact','shield','seal'].includes(kind) && <>
      <i className="tile-vfx-ring" /><i className="tile-vfx-ring" />
    </>}
    {kind === 'impact' && <svg className="tile-vfx-crosshair" viewBox="0 0 80 80">
      <path d="M8 28V8h20M52 8h20v20M72 52v20H52M28 72H8V52" />
      <path d="M40 22v12M40 46v12M22 40h12M46 40h12" />
    </svg>}
  </span>;
}
