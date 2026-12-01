import { useEffect, useRef, type CSSProperties } from 'react';
import { animate } from 'motion/mini';
import { Droplets, Eye, Ghost, Heart, LockKeyhole, Search } from 'lucide-react';
import type { MRole } from '../../../shared/games/werewolf-moderator';
import { TileVfx, type TileVfxKind } from './TileVfx';
import { NakamaTileEffect, type NakamaEffectKind } from './NakamaTileEffect';
import { TextureEffect, type TextureKind } from './TextureEffect';
import './target-effects.css';

// Motion mini drives one cancellable entrance, clipped to the selected button.
export function TargetEffect({ role, potion = 'poison' }: { role: MRole; potion?: 'save'|'poison' }) {
  const root = useRef<HTMLSpanElement>(null);
  const variant = role === 'witch' ? potion : role;
  const artwork: Partial<Record<MRole, string>> = {
    wolf: 'claw-slashes', guard: 'checked-shield', hunter: 'reticule', bounty: 'reticule', witch: 'poison-bottle',
  };
  const asset = role === 'witch' && potion === 'save' ? undefined : artwork[role];
  const vfxByRole: Partial<Record<MRole, TileVfxKind>> = {
    bounty:'impact',cupid:'hearts',arsonist:'oil',
  };
  const vfx = vfxByRole[role];
  const nakamaByRole: Partial<Record<MRole, NakamaEffectKind>> = {wolf:'blood',hunter:'bullet',graveWolf:'soul'};
  const nakama = nakamaByRole[role];
  const textures: Partial<Record<MRole, TextureKind>> = {nightmare:'fog',elderWolf:'smoke',guard:'shield',shaman:'seal',medium:'spirit'};
  const texture = role === 'witch' ? potion === 'save' ? 'heal' : 'smoke' : textures[role];
  const Icon = role === 'cupid' ? Heart : role === 'nightmare' || role === 'shaman' ? LockKeyhole
    : role === 'medium' || role === 'graveWolf' ? Ghost : role === 'detective' ? Search
      : role === 'arsonist' || role === 'witch' ? Droplets : Eye;

  useEffect(() => {
    const element = root.current;
    if (!element || texture || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const icon = element.querySelector<HTMLElement>('.target-fx-icon')!;
    const wash = element.querySelector<HTMLElement>('.target-fx-wash')!;
    const animations = [animate(wash, { opacity: [0, .35, .1] }, { duration: .75 })];
    if (role === 'wolf') {
      animations.push(animate(icon, { clipPath: ['inset(0 100% 100% 0)', 'inset(0 0 0 0)'], opacity: [0, .9, .5] }, { duration: .55 }));
      animations.push(animate(element, { transform: ['translateX(0)', 'translateX(-3px)', 'translateX(3px)', 'translateX(0)'] }, { duration: .3, delay: .12 }));
    } else {
      const transforms = role === 'hunter' || role === 'bounty'
        ? ['rotate(-70deg) scale(1.8)', 'rotate(0deg) scale(1)']
        : role === 'witch' || role === 'arsonist'
          ? ['translateY(-35px) scale(.7)', 'translateY(0) scale(1)']
          : role === 'seer' ? ['scaleY(.05)', 'scaleY(1)'] : ['scale(.4)', 'scale(1.12)', 'scale(1)'];
      animations.push(animate(icon, { transform: transforms, opacity: [0, 1] }, { duration: .6 }));
    }
    return () => animations.forEach(animation => animation.cancel());
  }, [role, variant, texture]);

  return <span ref={root} className={`target-fx target-fx-${variant}`} data-effect={variant} aria-hidden="true">
    {!texture && <span className="target-fx-wash" />}
    {texture && <TextureEffect kind={texture} />}
    {vfx && <TileVfx kind={vfx} />}
    {nakama && <NakamaTileEffect kind={nakama} />}
    {asset ? <span className="target-fx-icon target-fx-art" style={{ '--fx-art': `url('/art/effects/${asset}.svg')` } as CSSProperties} />
      : <span className="target-fx-icon"><Icon size={30} strokeWidth={1.7} /></span>}
    {role === 'cupid' && <span className="target-fx-heart-link" />}
  </span>;
}
