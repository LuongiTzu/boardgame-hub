import { faction, type ModeratorGame, type MPlayer } from './werewolf-moderator';

function names(players: MPlayer[], limit = 3) {
  const listed = players.slice(0, limit).map(player => player.name).join(', ');
  return players.length > limit ? `${listed} và ${players.length - limit} người khác` : listed;
}

/** A factual recap from the saved result, also compatible with older games. */
export function summarizeModeratorGame(game: ModeratorGame): string {
  if (game.stage !== 'ended' || !game.winner) return '';
  const alive = game.players.filter(player => player.alive);
  const wolves = alive.filter(player => faction(game, player) === 'wolf');
  const village = alive.filter(player => faction(game, player) === 'village');
  const holder = (role: MPlayer['role']) => game.players.find(player => player.role === role);
  let reason: string;
  switch (game.winner) {
    case 'Phe Sói':
      reason = `Phe Sói thắng vì còn ${wolves.length} Sói, bằng hoặc nhiều hơn ${village.length} người phe Dân còn sống.`;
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
  const lastLog = game.log.at(-1);
  const hanged = game.players.find(player => lastLog === `${player.name} bị treo cổ.`);
  if (hanged && game.winner !== 'Thằng khờ') {
    sentences.push(`Lượt cuối, ${hanged.name} bị treo cổ.`);
  } else if (lastLog?.startsWith(`Sáng ngày ${game.day}:`)) {
    const deaths = game.players.filter(player => game.deathsLastNight.includes(player.id));
    sentences.push(deaths.length ? `Đêm cuối, ${names(deaths)} đã chết.` : 'Đêm cuối không có ai chết.');
  }
  const converted = game.players.filter(player => player.role === 'halfWolf' && player.converted);
  if (converted.length) {
    sentences.push(`${names(converted)} đã từ Bán sói chuyển sang phe Sói${converted.every(player => !player.alive) ? ' và sau đó bị loại' : ''}.`);
  }
  if (game.used.save || game.used.poison) {
    sentences.push(`Trong ván, Phù thủy đã dùng ${game.used.save && game.used.poison ? 'cả bình cứu lẫn bình độc' : game.used.save ? 'bình cứu' : 'bình độc'}.`);
  }
  return sentences.join(' ');
}
