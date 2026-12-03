import { useEffect, useState } from 'react';
import { allRoles, roleLabel, suggestRoles, type MRole } from '../../../shared/games/werewolf-moderator';
import { defaultSpySetup, suggestSpyCounts, spyRoleLabel } from '../../../shared/games/spy-setup';
import type { OnlineCommand, OnlineView } from '../../../shared/online';
import { SpyWordLibrary } from '../spy/SpyWordLibrary';
import { factionLabel, roleFaction, RoleName, type RoleFaction } from '../werewolf/RoleVisual';
import { randomSpyIndex } from '../../../shared/games/spy-moderator';
import { Button } from '../ui/button';

export function OnlineSetup({ room, blocked, send }: { room: OnlineView; blocked: boolean;
  send: (command: Omit<OnlineCommand, 'id' | 'phaseId'>) => Promise<void> }) {
  const count = room.players.filter(p => !p.host).length;
  const [counts, setCounts] = useState(() => suggestRoles(Math.max(4, count)));
  const [setup, setSetup] = useState(defaultSpySetup);
  useEffect(() => {
    if (count < 4) return;
    setCounts(suggestRoles(count));
    setSetup(old => ({ ...old, count, counts: suggestSpyCounts(count) }));
  }, [count]);
  return <section className="panel online-settings"><h2>Chuẩn bị ván</h2><p>{count}/20 người đã vào phòng · Cần ít nhất 4 người.</p>
    {room.gameId === 'werewolf' ? <>
      {(['wolf', 'village', 'third'] as RoleFaction[]).map(faction => <section key={faction}><h3>{factionLabel[faction]}</h3>
      <div className="online-counts">{allRoles.filter(role => roleFaction(role) === faction).map(role => <label key={role}><RoleName role={role}/>
        <input aria-label={`Số ${roleLabel[role]}`} type="number" min={0} max={['wolf','villager'].includes(role) ? 20 : 1}
          value={counts[role]} onChange={event => {
            const value = Number(event.target.value), next = { ...counts, [role as MRole]: value };
            if (role !== 'villager') next.villager = Math.max(0, counts.villager + counts[role] - value);
            setCounts(next);
          }}/></label>)}</div></section>)}
      <p>Tổng vai {Object.values(counts).reduce((a, b) => a + b, 0)}/{count}</p>
    </> : <>
      <div className="online-counts">{(['civilian','spy','white'] as const).map(role => <label key={role}>{spyRoleLabel[role]}
        <input type="number" min={0} max={20} value={setup.counts[role]} onChange={e => setSetup({ ...setup, counts: { ...setup.counts, [role]: Number(e.target.value) } })}/></label>)}</div>
      <label><input type="checkbox" checked={setup.scoring} onChange={e => setSetup({ ...setup, scoring: e.target.checked })}/> Tính điểm cả nhóm qua các ván</label>
      <label>Thảo luận (giây)<input type="number" min={1} max={3600} value={setup.discussionSeconds} onChange={e => setSetup({ ...setup, discussionSeconds: Number(e.target.value) })}/></label>
      <label>Biện hộ (giây)<input type="number" min={1} max={3600} value={setup.defenseSeconds} onChange={e => setSetup({ ...setup, defenseSeconds: Number(e.target.value) })}/></label>
      <label><input type="checkbox" checked={setup.allowWhiteFirst} onChange={e => setSetup({ ...setup, allowWhiteFirst: e.target.checked })}/> Cho phép Kẻ Trắng nói đầu vòng một</label>
      <SpyWordLibrary setup={setup} onChange={setSetup}/>
    </>}
    <Button disabled={blocked || count < 4} onClick={() => {
      // Send one randomly chosen pair, so a large private library never bloats the room command.
      const pool = setup.wordPool;
      const wordPool = setup.wordMode === 'random' && pool?.length ? [pool[randomSpyIndex(pool.length)]] : pool;
      void send({ type: 'start', counts, spySetup: { ...setup, count, wordPool } });
    }}>Chia vai & bắt đầu</Button>
  </section>;
}
