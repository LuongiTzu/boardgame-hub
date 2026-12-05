import { canOpposeWolfParity, faction, roleLabel, type ModeratorGame, type MPlayer } from './werewolf-moderator';

function names(players: MPlayer[], limit = 3) {
  const listed = players.slice(0, limit).map(player => player.name).join(', ');
  return players.length > limit ? `${listed} và ${players.length - limit} người khác` : listed;
}
const namedRole = (player: MPlayer) => player.role ? `${player.name} (${roleLabel[player.role]})` : player.name;

/** A factual recap from the saved result, also compatible with older games. */
export function summarizeModeratorGame(game: ModeratorGame): string {
  if (game.stage !== 'ended' || !game.winner) return '';
  const alive = game.players.filter(player => player.alive);
  const wolves = alive.filter(player => faction(game, player) === 'wolf');
  const others = alive.filter(player => faction(game, player) !== 'wolf');
  const holder = (role: MPlayer['role']) => game.players.find(player => player.role === role);
  let reason: string;
  switch (game.winner) {
    case 'Phe Sói':
      reason = wolves.length>=others.length&&!canOpposeWolfParity(game)
        ? `Phe Sói thắng: ${wolves.map(namedRole).join(', ')} còn sống; ${wolves.length} Sói so với ${others.length} người phe khác. Không còn Phù thủy hay Thợ săn có thể ngăn.`
        : `Phe Sói thắng theo luật cũ: ${wolves.map(namedRole).join(', ')} còn sống.`;
      break;
    case 'Phe Dân':
      reason = 'Phe Dân thắng vì không còn Sói nào sống sót.';
      break;
    case 'Thằng khờ':
      reason = `${holder('fool')?.name ?? 'Người giữ vai Thằng khờ'} thắng riêng với vai Thằng khờ vì bị treo cổ ban ngày.`;
      break;
    case 'Thợ săn tiền thưởng': {
      const targets = game.players.filter(player => game.bountyTargets.includes(player.id));
      reason = `${holder('bounty')?.name ?? 'Thợ săn tiền thưởng'} thắng riêng vì vẫn sống khi toàn bộ mục tiêu${targets.length ? ` (${names(targets, 4)})` : ''} đã chết.`;
      break;
    }
    case 'Kẻ tẩm dầu':
      reason = `${holder('arsonist')?.name ?? 'Kẻ tẩm dầu'} thắng riêng vì đã tẩm dầu tất cả ${alive.filter(player => player.role !== 'arsonist').length} người còn sống khác.`;
      break;
    case 'Cupid': {
      const lovers = game.players.filter(player => game.lovers?.includes(player.id));
      reason = `Cupid thắng vì cặp đôi${lovers.length ? ` ${names(lovers)}` : ''} là hai người duy nhất còn sống.`;
      break;
    }
    default: reason = `${game.winner} đã giành chiến thắng.`;
  }
  const sentences = [reason, `Ván kết thúc ở ngày ${game.day}, còn ${alive.length}/${game.players.length} người sống và ${game.players.length - alive.length} người đã chết.`];
  const lastLog = [...game.log].reverse().find(line => line.includes('bị treo cổ.') || line.includes('bị treo nhưng vẫn sống.') || line.startsWith('Hủy treo cổ:') || line.startsWith(`Sáng ngày ${game.day}:`));
  const hanged = game.players.find(player => lastLog === `${player.name} bị treo cổ.`);
  if (hanged && game.winner !== 'Thằng khờ') {
    sentences.push(`Lượt cuối, ${namedRole(hanged)} bị treo cổ.`);
  } else if (lastLog?.startsWith('Hủy treo cổ:')) {
    sentences.push('Ngày cuối không ai bị treo cổ.');
  } else if (lastLog?.includes('bị treo nhưng vẫn sống.')) {
    const survivor=game.players.find(player=>lastLog===`${player.name} bị treo nhưng vẫn sống.`);
    if(survivor)sentences.push(`Lượt cuối, ${namedRole(survivor)} bị treo nhưng vẫn sống.`);
  } else if (lastLog?.startsWith(`Sáng ngày ${game.day}:`)) {
    const deaths = game.players.filter(player => game.deathsLastNight.includes(player.id));
    sentences.push(deaths.length ? `Đêm cuối, ${deaths.map(namedRole).join(', ')} đã chết.` : 'Đêm cuối không có ai chết.');
  }
  const converted = game.players.filter(player => player.role === 'halfWolf' && player.converted);
  if (converted.length) {
    sentences.push(`${names(converted)} đã từ Bán sói chuyển sang phe Sói${converted.every(player => !player.alive) ? ' và sau đó bị loại' : ''}.`);
  }
  if (game.used.save || game.used.poison) {
    const witch=holder('witch');
    sentences.push(`${witch ? `${witch.name} (Phù thủy)` : 'Phù thủy'} đã dùng ${game.used.save && game.used.poison ? 'cả bình cứu lẫn bình độc' : game.used.save ? 'bình cứu' : 'bình độc'}.`);
  }
  return sentences.join(' ');
}
