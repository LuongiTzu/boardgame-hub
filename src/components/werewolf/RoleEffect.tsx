import { portraitUrl } from '../../../shared/games/werewolf-portraits';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Crosshair, Droplets, Eye, Ghost, Heart, HeartCrack, House, LockKeyhole, PawPrint, Shield, Skull, Smile, Sparkles, Trophy, UserRound, X, type LucideIcon } from 'lucide-react';
import type { EffectKind, ModeratorEffect } from '../../../shared/games/werewolf-moderator';
import { RoleMark, roleThemeStyle } from './RoleVisual';
import { Button } from '../ui/button';
import './role-effects.css';

const symbols: Record<EffectKind, LucideIcon> = {
  assign: House, bite: PawPrint, curse: Eye, block: LockKeyhole, reveal: Ghost,
  protect: Shield, shield: Shield, aim: Crosshair, drag: Crosshair, save: Droplets,
  poison: Droplets, seer: Eye, convert: PawPrint, life: Heart, seal: LockKeyhole,
  compare: Eye, mark: Crosshair, bountyProgress: X, oil: Droplets, pair: Heart,
  heartbreak: HeartCrack, death: Skull, hang: Skull, win: Trophy, immune: Shield,
};

/** Presentation only: the game transaction is already committed and saved. */
export function RoleEffect({ effect, onDone, recap }: { effect: ModeratorEffect; onDone: () => void; recap?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const Symbol = effect.kind === 'win' && effect.role === 'fool' ? Smile : symbols[effect.kind];
  const portrait = effect.revealedRole ?? (effect.kind === 'assign' || effect.kind === 'win' ? effect.role : undefined);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (effect.hold) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => done.current(), 800);
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', schedule); };
  }, [effect.id, effect.hold]);

  return <dialog ref={dialog} className={`role-effect effect-${effect.kind}`}
    style={effect.role ? roleThemeStyle(effect.role) : undefined}
    aria-labelledby="effect-verdict" aria-describedby={recap ? 'effect-recap' : 'effect-targets'}
    onCancel={event => event.preventDefault()}>
    <p className="effect-private">CHỈ QUẢN TRÒ</p>
    <div className="effect-scene" aria-hidden="true">
      <div className="effect-haze" />
      {portrait && <img className="effect-portrait" src={portraitUrl(portrait)} alt="" />}
      {effect.kind === 'convert' && <UserRound className="effect-human" size={88} />}
      {effect.kind === 'life' && <Heart className="effect-lost-life" size={62} />}
      {effect.kind === 'save' && <PawPrint className="effect-old-bite" size={76} />}
      {effect.kind === 'assign' && effect.role && effect.role !== 'villager'
        ? <span className="effect-symbol"><RoleMark role={effect.role} size={88} /></span>
        : <Symbol className="effect-symbol" size={88} strokeWidth={1.5} />}
      {effect.kind === 'shield' && <svg className="effect-claws" viewBox="0 0 200 160">
        <path d="M45 12 75 145 M83 8 113 141 M121 4 151 137" />
      </svg>}
      {(effect.kind === 'seal' || effect.kind === 'curse') && <Sparkles className="effect-runes" size={160} strokeWidth={.8} />}
      <div className="effect-splash" />
    </div>
    <div id="effect-targets" className="effect-targets">
      {effect.targets.map((target, index) => <div className="effect-target-wrap" key={target.id}>
        {index > 0 && <span className="effect-link" aria-hidden="true" />}
        <strong className="effect-target">{target.name}</strong>
        {effect.kind === 'bite' && <svg className="effect-claws" viewBox="0 0 200 160" preserveAspectRatio="none" aria-hidden="true">
          <path d="M45 12 75 145 M83 8 113 141 M121 4 151 137" />
        </svg>}
      </div>)}
    </div>
    <h2 id="effect-verdict">{effect.title}</h2>
    {recap && <p id="effect-recap" className="mod-game-recap" aria-label="Tóm tắt ván chơi">{recap}</p>}
    {effect.detail && <p className="effect-detail">{effect.detail}</p>}
    {effect.hold
      ? <Button autoFocus onClick={onDone}>Đã xem · Tiếp tục</Button>
      : <div className="effect-duration" aria-hidden="true" />}
  </dialog>;
}
