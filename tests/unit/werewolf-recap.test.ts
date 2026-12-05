import { describe, expect, it } from 'vitest';
import { beginVote, createModeratorGame, firstNightStep, hang, suggestRoles, winner, type MRole, type ModeratorGame } from '../../shared/games/werewolf-moderator';
import { summarizeModeratorGame } from '../../shared/games/werewolf-recap';

function fixture(roles: MRole[]): ModeratorGame {
  const game=createModeratorGame(['An','Bình','Chi','Dung'],suggestRoles(4));
  game.players=roles.map((role,index)=>({id:String(index),name:['An','Bình','Chi','Dung','Em'][index],role,alive:true,lives:1,converted:false}));
  game.stage='ended';game.day=3;game.log=[];
  return game;
}
describe('Moderator game recap',()=>{
  it('explains a committed village win and keeps the recap after the popup is dismissed',()=>{
    let game=createModeratorGame(['An','Bình','Chi','Dung'],suggestRoles(4));
    const [wolf,seer,victim]=game.players;
    game=firstNightStep(game,[wolf.id],{targets:[victim.id]});
    game=firstNightStep(game,[seer.id],{targets:[wolf.id]});
    expect(summarizeModeratorGame(game)).toBe('');
    game=hang(beginVote(game),wolf.id);
    const before=structuredClone(game);
    const recap=summarizeModeratorGame(game);
    expect(recap).toContain('Phe Dân thắng vì không còn Sói nào sống sót.');
    expect(recap).toContain('còn 2/4 người sống và 2 người đã chết');
    expect(recap).toContain('Lượt cuối, An (Sói thường) bị treo cổ.');
    expect(recap).not.toContain('Đêm cuối');
    expect(game).toEqual(before);
    game.effects=[];
    expect(summarizeModeratorGame(game)).toBe(recap);
  });
  it('counts converted wolves and includes a third faction among surviving opponents',()=>{
    const game=fixture(['wolf','halfWolf','villager','fool']);
    game.players[1].converted=true;game.winner=winner(game);
    const recap=summarizeModeratorGame(game);
    expect(recap).toContain('An (Sói thường), Bình (Bán sói) còn sống; 2 Sói so với 2 người phe khác');
    expect(recap).toContain('Bình đã từ Bán sói chuyển sang phe Sói.');
  });
  it('explains the fool win instead of claiming a wolf parity win',()=>{
    const game=fixture(['wolf','villager','fool','villager']);game.stage='vote';
    const ended=hang(game,'2');
    expect(ended.winner).toBe('Thằng khờ');
    expect(summarizeModeratorGame(ended)).toContain('Chi thắng riêng với vai Thằng khờ vì bị treo cổ ban ngày.');
    expect(summarizeModeratorGame(ended)).not.toContain('Phe Sói thắng');
  });
  it('names bounty targets and excludes the arsonist from its oil target count',()=>{
    const game=fixture(['bounty','wolf','villager','villager']);
    game.bountyTargets=['1','2'];game.players[1].alive=false;game.players[2].alive=false;game.winner=winner(game);
    expect(summarizeModeratorGame(game)).toContain('An thắng riêng vì vẫn sống khi toàn bộ mục tiêu (Bình, Chi) đã chết.');
    const oil=fixture(['arsonist','wolf','villager','villager']);
    oil.players[3].alive=false;oil.oiled=['1','2'];oil.winner=winner(oil);
    expect(summarizeModeratorGame(oil)).toContain('tẩm dầu tất cả 2 người còn sống khác');
  });
  it('explains a surviving couple even if Cupid is dead',()=>{
    const game=fixture(['cupid','wolf','villager','villager']);
    game.players[0].alive=false;game.players[3].alive=false;game.lovers=['1','2'];game.winner=winner(game);
    expect(summarizeModeratorGame(game)).toContain('Cupid thắng vì cặp đôi Bình, Chi là hai người duy nhất còn sống.');
  });
  it('uses actual night outcomes and potion usage without inventing a cause of death',()=>{
    const game=fixture(['wolf','villager','witch','halfWolf']);
    game.players[1].alive=false;game.players[3].alive=false;
    game.deathsLastNight=['1','3'];game.log=['Sáng ngày 3: Bình, Dung đã chết.'];
    game.used.save=true;game.used.poison=true;game.winner=winner(game);
    const recap=summarizeModeratorGame(game);
    expect(recap).toContain('Đêm cuối, Bình (Dân làng), Dung (Bán sói) đã chết.');
    expect(recap).toContain('Chi (Phù thủy) đã dùng cả bình cứu lẫn bình độc.');
    expect(recap).not.toContain('Bình bị sói cắn');
    game.deathsLastNight=[];game.log=['Sáng ngày 3: Không ai chết.'];
    expect(summarizeModeratorGame(game)).toContain('Đêm cuối không có ai chết.');
  });
});
