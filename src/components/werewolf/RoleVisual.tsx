import type { CSSProperties } from 'react';
import { Crown, Crosshair, Eye, Flame, FlaskConical, Ghost, Heart, Moon, PawPrint, ScanEye, Search, Shield, Skull, Smile, Sparkles, Target, Users, UserRound, type LucideIcon } from 'lucide-react';
import { roleLabel, thirdRoles, wolfRoles, type MRole } from '../../../shared/games/werewolf-moderator';

type RoleTheme = { icon: LucideIcon; accent: string; glow: string; shadow: string };
const themes: Record<MRole, RoleTheme> = {
  cupid: { icon: Heart, accent: '#f8a8c0', glow: '248, 104, 156', shadow: '#512435' },
  bounty: { icon: Crosshair, accent: '#e9c178', glow: '220, 157, 68', shadow: '#4e3823' },
  shaman: { icon: Sparkles, accent: '#a6d9d1', glow: '85, 180, 174', shadow: '#1d4245' },
  nightmare: { icon: Moon, accent: '#b5a4f6', glow: '128, 99, 229', shadow: '#30244d' },
  elderWolf: { icon: Eye, accent: '#e6a27b', glow: '218, 105, 69', shadow: '#4d2824' },
  graveWolf: { icon: Skull, accent: '#b5c3d5', glow: '105, 131, 163', shadow: '#2a3546' },
  wolf: { icon: PawPrint, accent: '#f6a39a', glow: '224, 92, 82', shadow: '#4a2527' },
  elder: { icon: Crown, accent: '#e8d393', glow: '204, 165, 75', shadow: '#49402a' },
  guard: { icon: Shield, accent: '#a8d3a4', glow: '94, 167, 105', shadow: '#27432f' },
  hunter: { icon: Target, accent: '#d5c2a2', glow: '171, 133, 82', shadow: '#3f3327' },
  witch: { icon: FlaskConical, accent: '#c0a8e9', glow: '149, 105, 205', shadow: '#352849' },
  fool: { icon: Smile, accent: '#f3c98a', glow: '228, 157, 62', shadow: '#4a3727' },
  halfWolf: { icon: UserRound, accent: '#c8a5b4', glow: '162, 100, 124', shadow: '#422b37' },
  arsonist: { icon: Flame, accent: '#f7ae74', glow: '232, 110, 48', shadow: '#4c2b20' },
  seer: { icon: ScanEye, accent: '#a5c7fa', glow: '99, 145, 219', shadow: '#273956' },
  detective: { icon: Search, accent: '#a7d2d8', glow: '85, 164, 178', shadow: '#25424b' },
  medium: { icon: Ghost, accent: '#c5b8ea', glow: '146, 126, 203', shadow: '#332d49' },
  villager: { icon: Users, accent: '#c4d3ad', glow: '144, 177, 108', shadow: '#2e4030' },
};

export type RoleFaction = 'wolf' | 'village' | 'third';
export const factionLabel: Record<RoleFaction, string> = { wolf: 'Phe Sói', village: 'Phe Dân', third: 'Phe thứ ba' };
export function roleFaction(role: MRole): RoleFaction {
  if (wolfRoles.includes(role)) return 'wolf';
  if (thirdRoles.includes(role)) return 'third';
  return 'village';
}
export function roleThemeStyle(role: MRole): CSSProperties {
  const theme = themes[role];
  return { '--role-accent': theme.accent, '--role-glow': theme.glow, '--role-shadow': theme.shadow } as CSSProperties;
}
export function RoleMark({ role, size = 20, large = false }: { role: MRole; size?: number; large?: boolean }) {
  const Icon = themes[role].icon;
  return <span className={large ? 'role-mark role-mark-large' : 'role-mark'} style={roleThemeStyle(role)} aria-hidden="true"><Icon size={size} strokeWidth={1.85} /></span>;
}
export function RoleName({ role }: { role: MRole }) {
  return <span className="role-name"><RoleMark role={role} size={18} /><span>{roleLabel[role]}</span></span>;
}
