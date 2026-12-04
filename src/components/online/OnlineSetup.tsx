import { useEffect, useRef, useState } from 'react';
import { balanceWarnings, roleLabel, suggestRoles, validateSetup, type MRole } from '../../../shared/games/werewolf-moderator';
import { defaultSpySetup, suggestSpyCounts, spyRoleLabel, validateSpySetup } from '../../../shared/games/spy-setup';
import type { OnlineCommand, OnlineView } from '../../../shared/online';
import { SpyWordLibrary } from '../spy/SpyWordLibrary';
import { factionLabel, roleThemeStyle, RoleName, type RoleFaction } from '../werewolf/RoleVisual';
import { Button } from '../ui/button';

const roleGroups: Record<RoleFaction, MRole[]> = {
  wolf: ['wolf', 'elderWolf', 'nightmare', 'graveWolf'],
  village: ['villager', 'guard', 'hunter', 'witch', 'seer', 'halfWolf', 'elder', 'shaman', 'detective', 'medium'],
  third: ['fool', 'bounty', 'arsonist', 'cupid'],
};

export function OnlineSetup({ room, blocked, send }: { room: OnlineView; blocked: boolean;
  send: (command: Omit<OnlineCommand, 'id' | 'phaseId'>) => Promise<void> }) {
  const count = room.players.filter(p => !p.host).length;
  const [counts, setCounts] = useState(() => suggestRoles(Math.max(4, count)));
  const [setup, setSetup] = useState(defaultSpySetup);
  const previousCount = useRef(count);
  useEffect(() => {
    const previous = previousCount.current;
    previousCount.current = count;
    if (count < 4) return;
    setCounts(current => previous < 4 ? suggestRoles(count) : {
      ...current, villager: Math.max(0, current.villager + count - previous),
    });
    setSetup(old => ({ ...old, count, counts: suggestSpyCounts(count) }));
  }, [count]);
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const participants = room.players.filter(player => !player.host);
  const errors = count < 4 ? [] : room.gameId === 'werewolf'
    ? validateSetup(participants.map(player => player.name), counts)
    : validateSpySetup({ ...setup, count }, participants.map(player => ({ ...player, active: true, score: player.score ?? 0 })));
  const warnings = room.gameId === 'werewolf' && count >= 4 ? balanceWarnings(count, counts) : [];
  const startRound = (prepared = setup) => {
    const wordPool: [string, string][] | undefined = prepared.wordMode === 'random' && prepared.wordPreview
      ? [[prepared.wordPreview.civilian, prepared.wordPreview.spy]] : undefined;
    void send({ type: 'start', counts, spySetup: { ...prepared, count, wordPool } });
  };
  const changeRoleCount = (role: MRole, value: number) => {
    if (!Number.isFinite(value)) return;
    const maximum = role === 'wolf' || role === 'villager' ? count : 1;
    const next = Math.min(maximum, Math.max(0, Math.trunc(value)));
    setCounts(current => ({ ...current, [role]: next,
      villager: role === 'villager' ? next : Math.max(0, current.villager + current[role] - next),
    }));
  };
  return <section className={`online-settings ${room.gameId === 'werewolf' ? 'mod-shell mod-flat mod-setup' : 'panel'}`}>
    <div className="mod-heading"><div><p className="eyebrow">{room.gameId === 'werewolf' ? 'MA SÓI' : 'KẺ GIÁN ĐIỆP'} · CHUẨN BỊ ONLINE</p><h2>{room.gameId === 'werewolf' ? 'Chọn bộ vai' : 'Chuẩn bị ván Gián điệp'}</h2></div></div>
    {count < 4 && <div className="online-lobby-empty"><h3>Đang chờ bạn bè</h3><p>Cần thêm {4 - count} người để bắt đầu. {room.gameId === 'spy' ? 'Bạn có thể chuẩn bị cặp từ và Gemini ngay bên dưới.' : 'Gửi lời mời hoặc mã QR phía trên để mọi người vào phòng.'}</p></div>}
    {(count >= 4 || room.gameId === 'spy') && <>
    <fieldset className="online-setup-fields" disabled={blocked}>
    {room.gameId === 'werewolf' ? <>
      <p>Thêm hoặc bớt vai sẽ tự điều chỉnh số Dân làng còn lại khi có thể.</p>
      <div className={total === count ? 'role-total valid' : 'role-total'} aria-live="polite">
        <span>Đã chọn <strong>{total}/{count}</strong> vai</span>
        <span>{total < count ? `Còn thiếu ${count - total} vai` : total > count ? `Đang dư ${total - count} vai` : 'Đã đủ vai'}</span>
      </div>
      <Button variant="ghost" size="sm" onClick={() => setCounts(suggestRoles(count))}>Áp dụng bộ vai gợi ý</Button>
      {(['wolf', 'village', 'third'] as RoleFaction[]).map(faction => <section className={`role-faction role-faction-${faction}`} key={faction} aria-label={factionLabel[faction]}>
        <div className="role-faction-heading"><h3>{factionLabel[faction]}</h3><span>{roleGroups[faction].reduce((sum, role) => sum + counts[role], 0)} vai</span></div>
        <div className="role-choice-grid">{roleGroups[faction].map(role => <div className="role-choice" key={role} style={roleThemeStyle(role)}>
          <RoleName role={role}/>
          <div className="role-stepper">
            <button type="button" aria-label={`Bớt ${roleLabel[role]}`} disabled={counts[role] === 0} onClick={() => changeRoleCount(role, counts[role] - 1)}>−</button>
            <input aria-label={`Số ${roleLabel[role]}`} type="number" min={0} max={['wolf', 'villager'].includes(role) ? count : 1}
              value={counts[role]} onChange={event => changeRoleCount(role, Number(event.target.value))}/>
            <button type="button" aria-label={`Thêm ${roleLabel[role]}`} disabled={counts[role] >= (['wolf', 'villager'].includes(role) ? count : 1)} onClick={() => changeRoleCount(role, counts[role] + 1)}>+</button>
          </div>
        </div>)}</div>
      </section>)}
      {warnings.map(message => <p className="small-note" key={message}>{message}</p>)}
      {errors.length > 0 && <div className="notice" role="status">{errors.map(message => <p key={message}>{message}</p>)}</div>}
    </> : <>
      {count >= 4 && <div className="online-counts">{(['civilian','spy','white'] as const).map(role => <label key={role}>{spyRoleLabel[role]}
        <input type="number" min={0} max={20} value={setup.counts[role]} onChange={e => setSetup({ ...setup, counts: { ...setup.counts, [role]: Number(e.target.value) } })}/></label>)}</div>}
      <label><input type="checkbox" checked={setup.scoring} onChange={e => setSetup({ ...setup, scoring: e.target.checked })}/> Tính điểm cả nhóm qua các ván</label>
      <label>Thảo luận (giây)<input type="number" min={1} max={3600} value={setup.discussionSeconds} onChange={e => setSetup({ ...setup, discussionSeconds: Number(e.target.value) })}/></label>
      <label>Biện hộ (giây)<input type="number" min={1} max={3600} value={setup.defenseSeconds} onChange={e => setSetup({ ...setup, defenseSeconds: Number(e.target.value) })}/></label>
      <label><input type="checkbox" checked={setup.allowWhiteFirst} onChange={e => setSetup({ ...setup, allowWhiteFirst: e.target.checked })}/> Cho phép Kẻ Trắng nói đầu vòng một</label>
      <SpyWordLibrary setup={setup} onPlay={startRound} playDisabled={blocked}
        playError={validateSpySetup({...setup,count,wordMode:'custom',wordPreview:undefined},participants.map(player=>({...player,active:true,score:player.score??0})))[0]}
        onChange={next => setSetup(current => ({ ...current,
        wordMode: next.wordMode, wordTopic: next.wordTopic, wordLevel: next.wordLevel,
        wordPool: next.wordPool, wordPreview: next.wordPreview, civilianWord: next.civilianWord, spyWord: next.spyWord,
      }))}/>
      {setup.wordMode === 'random' && !setup.wordPreview && <p className="small-note">Bấm “Quay cặp từ” để xem và duyệt từ trước khi chia thẻ.</p>}
      {errors.length > 0 && <div className="notice" role="status">{errors.map(message => <p key={message}>{message}</p>)}</div>}
    </>}
    <div className="mod-actions"><Button disabled={blocked || count < 4 || errors.length > 0 || (room.gameId === 'spy' && setup.wordMode === 'random' && !setup.wordPreview)} onClick={()=>startRound()}>Chia vai & bắt đầu</Button></div>
    </fieldset></>}
  </section>;
}
