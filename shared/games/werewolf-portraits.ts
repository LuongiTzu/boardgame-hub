export const framedRoles = new Set(['arsonist', 'bounty', 'cupid', 'detective', 'elder', 'elderWolf', 'graveWolf', 'medium', 'shaman']);

export function portraitUrl(role: string) {
  return '/art/' + (framedRoles.has(role) ? 'portraits/' : 'roles/') + role + '.webp';
}
