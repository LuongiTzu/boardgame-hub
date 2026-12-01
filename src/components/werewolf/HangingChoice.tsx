import { useState } from 'react';
import type { ModeratorGame } from '../../../shared/games/werewolf-moderator';
import { Button } from '../ui/button';

export function HangingChoice({ game, onCommit }: {
  game: ModeratorGame;
  onCommit: (playerId: string | null) => void;
}) {
  const [selected, setSelected] = useState<string | null>();
  const target = game.players.find(player => player.id === selected && player.alive);

  return <section className="hanging-choice" aria-label="Treo cổ buổi sáng">
    <h3>Treo cổ</h3>
    <div className="mod-targets">
      {game.players.filter(player => player.alive).map(player => <button
        type="button" key={player.id}
        className={selected === player.id ? 'target selected' : 'target'}
        aria-pressed={selected === player.id}
        onClick={() => setSelected(player.id)}
      >{player.name}</button>)}
      <button type="button" className={selected === null ? 'target selected' : 'target'}
        aria-pressed={selected === null} onClick={() => setSelected(null)}>Không treo ai</button>
    </div>
    <Button className="full-width" disabled={selected !== null && !target}
      onClick={() => { if (selected === null || target) onCommit(selected ?? null); }}>
      {target ? `Xác nhận treo ${target.name}` : selected === null ? 'Xác nhận không treo ai' : 'Chọn kết quả treo cổ'}
    </Button>
  </section>;
}
