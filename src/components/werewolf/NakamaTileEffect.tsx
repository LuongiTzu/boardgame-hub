import { memo, useEffect, useState } from 'react';
import { domAnimation, LazyMotion } from 'motion/react';
import { BloodSplatter, BulletImpact, PoisonMist, SoulParticles } from './vendor/NakamaEffects';
import './nakama-tile-effects.css';

export type NakamaEffectKind = 'blood'|'poison'|'bullet'|'soul';
const position = { x: 72, y: 50 };
const sourceNames: Record<NakamaEffectKind, string> = {
  blood: 'BloodSplatter', poison: 'PoisonMist', bullet: 'BulletImpact', soul: 'SoulParticles',
};

// Memoization keeps upstream random trajectories stable during the moderator clock's renders.
const Animation = memo(function Animation({ kind }: { kind: NakamaEffectKind }) {
  if (kind === 'blood') return <BloodSplatter position={position} />;
  if (kind === 'poison') return <PoisonMist position={position} />;
  if (kind === 'bullet') return <BulletImpact position={position} />;
  return <SoulParticles position={position} color="#c9ddff" count={12} />;
});

export const NakamaTileEffect = memo(function NakamaTileEffect({ kind }: { kind: NakamaEffectKind }) {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  if (reduced) return null;
  return <span className="nakama-tile-vfx" data-source-effect={sourceNames[kind]} aria-hidden="true">
    <span className="nakama-vfx-canvas">
      <LazyMotion features={domAnimation} strict><Animation kind={kind} /></LazyMotion>
    </span>
  </span>;
});
