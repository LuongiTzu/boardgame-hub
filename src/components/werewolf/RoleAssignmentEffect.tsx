import { portraitUrl } from '../../../shared/games/werewolf-portraits';
import type { MRole } from '../../../shared/games/werewolf-moderator';
import { RoleMark, roleThemeStyle } from './RoleVisual';
import { TextureEffect, type TextureKind } from './TextureEffect';
import './role-assignment-effects.css';

type IdentityEffect = { motion: 'stamp'|'rise'|'focus'|'pulse'|'swing'; texture?: TextureKind };
// Receiving a role is a reveal, not an attack on the role holder.
const identities: Record<MRole, IdentityEffect> = {
  wolf: { motion: 'stamp' },
  elderWolf: { motion: 'focus', texture: 'smoke' },
  nightmare: { motion: 'rise', texture: 'fog' },
  graveWolf: { motion: 'rise', texture: 'spirit' },
  villager: { motion: 'stamp' },
  guard: { motion: 'stamp', texture: 'shield' },
  hunter: { motion: 'focus' },
  witch: { motion: 'swing', texture: 'smoke' },
  seer: { motion: 'focus', texture: 'spirit' },
  halfWolf: { motion: 'swing', texture: 'fog' },
  elder: { motion: 'pulse', texture: 'heal' },
  shaman: { motion: 'rise', texture: 'seal' },
  detective: { motion: 'focus' },
  medium: { motion: 'rise', texture: 'spirit' },
  fool: { motion: 'swing' },
  bounty: { motion: 'focus' },
  arsonist: { motion: 'rise' },
  cupid: { motion: 'pulse' },
};

export function RoleAssignmentEffect({ role }: { role: MRole }) {
  const identity = identities[role];
  return <span className={`role-assignment-fx identity-${identity.motion} identity-${role}`}
    style={roleThemeStyle(role)} data-assignment-role={role} aria-hidden="true">
    <img className="identity-portrait" src={portraitUrl(role)} alt="" draggable={false} />
    {identity.texture && <TextureEffect kind={identity.texture} />}
    <span className="identity-symbol"><RoleMark role={role} size={26} /></span>
    <span className="identity-line" />
  </span>;
}
