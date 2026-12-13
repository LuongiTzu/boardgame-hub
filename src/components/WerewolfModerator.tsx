import { portraitUrl } from '../../shared/games/werewolf-portraits';
import { useEffect, useRef, useState } from 'react';
import './werewolf/moderator-flat.css';
import { ArrowLeft, Eye, EyeOff, RotateCcw, Shield, Users } from 'lucide-react';
import { ModeratorMorning } from './werewolf/ModeratorMorning';
import { HangingChoice } from './werewolf/HangingChoice';
import { RoleEffect } from './werewolf/RoleEffect';
import { TargetEffect } from './werewolf/TargetEffect';
import { RoleAssignmentEffect } from './werewolf/RoleAssignmentEffect';
import { summarizeModeratorGame } from '../../shared/games/werewolf-recap';
import { db, type HostDraft } from '../lib/db';
import { Button } from './ui/button';
import {
  activeSlot, assignRole, balanceWarnings, beginVote, createModeratorGame, faction, livingRoleActors,
  firstNightActionRoles, firstNightStep, hang, nightAction, nextSlot, roleLabel,
  roleOrder, slotRole, suggestRoles, validateSetup,
  type MPlayer, type MRole, type ModeratorGame, type ModeratorEffect,
} from '../../shared/games/werewolf-moderator';
import { factionLabel, roleFaction, RoleMark, RoleName, roleThemeStyle, type RoleFaction } from './werewolf/RoleVisual';

const roleTip: Partial<Record<MRole, string>> = {
  cupid: 'Chọn hai người thành cặp đôi.',
  bounty: 'Chọn các mục tiêu phải chết trước Thợ săn tiền thưởng.',
  shaman: 'Chỉ đêm chẵn: khóa khả năng và ngăn bị chọn hoặc giết trong đêm.',
  nightmare: 'Từ đêm 2: khóa kỹ năng một người, tối đa hai lần cả ván.',
  elderWolf: 'Yểm bùa một người khiến kết quả soi là Sói trong đêm.',
  graveWolf: 'Dùng một lần để xem vai một người chết đêm trước.',
  wolf: 'Các Sói thống nhất chọn một nạn nhân.',
  elder: 'Già làng có hai mạng.',
  guard: 'Chọn một người để chặn Sói cắn. Không bảo vệ cùng người hai đêm liền.',
  hunter: 'Chọn một người kéo theo nếu Thợ săn chết trong đêm.',
  witch: 'Chỉ dùng một trong hai bình mỗi đêm; mỗi bình một lần cả ván.',
  fool: 'Chỉ thắng khi bị treo ban ngày.',
  halfWolf: 'Lắc tay nếu chưa đổi phe; like nếu đã thành Sói.',
  arsonist: 'Chọn một người còn sống để tẩm dầu.',
  seer: 'Chọn một người; like nếu không phải Sói, dislike nếu là Sói.',
  detective: 'Đêm chẵn: chọn hai người để xem cùng phe hay khác phe.',
  medium: 'Đêm 3: chọn một người đã chết và cho Kẻ gọi hồn xem vai.',
};
const factions: RoleFaction[] = ['wolf', 'village', 'third'];
const roleGroups: Record<RoleFaction, MRole[]> = {
  wolf: ['wolf', 'elderWolf', 'nightmare', 'graveWolf'],
  village: ['villager', 'guard', 'hunter', 'witch', 'seer', 'halfWolf', 'elder', 'shaman', 'detective', 'medium'],
  third: ['fool', 'bounty', 'arsonist', 'cupid'],
};

function ring(ctx: AudioContext) {
  try {
    for (let i = 0; i < 4; i++) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + i * .52;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(i === 3 ? 784 : 988, at);
      gain.gain.setValueAtTime(.001, at);
      gain.gain.exponentialRampToValueAtTime(.64, at + .025);
      gain.gain.exponentialRampToValueAtTime(.001, at + .43);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(at);
      oscillator.stop(at + .45);
    }
  } catch { /* The browser or device may mute sound. */ }
}
function toggleId(current: string[], id: string, max: number) {
  if (current.includes(id)) return current.filter(value => value !== id);
  return max === 1 ? [id] : current.length < max ? [...current, id] : current;
}
function targetCount(game: ModeratorGame, role: MRole, kind: 'save' | 'poison') {
  if (role === 'witch' && kind === 'save') return 0;
  if (role === 'cupid' || role === 'detective') return 2;
  if (role === 'bounty') return game.players.length <= 8 ? 2 : game.players.length <= 14 ? 3 : 4;
  return 1;
}
function resultOnly(game: ModeratorGame): ModeratorGame {
  return { ...game, effects: game.effects?.filter(effect => effect.hold) };
}
function TargetGrid({ players, selected, max, onToggle, showRole = false, effectRole, assignmentRole, potion }: {
  players: MPlayer[]; selected: string[]; max: number; onToggle: (id: string) => void; showRole?: boolean;
  effectRole?: MRole; assignmentRole?: MRole; potion?: 'save'|'poison';
}) {
  return <div className="mod-targets">{players.map(player => <button
    type="button" key={player.id} className={`target${selected.includes(player.id) ? ' selected' : ''}${effectRole ? ' has-target-fx' : ''}${assignmentRole ? ' has-assignment-fx' : ''}`}
    aria-pressed={selected.includes(player.id)} onClick={() => onToggle(player.id)}
  ><span>{player.name}</span>{showRole && player.role && <RoleMark role={player.role} size={16} />}{!player.alive && <small>Đã chết</small>}
    {effectRole && selected.includes(player.id) && <TargetEffect key={`${effectRole}-${potion}`} role={effectRole} potion={potion} />}
    {assignmentRole && selected.includes(player.id) && <RoleAssignmentEffect key={assignmentRole} role={assignmentRole} />}
  </button>)}
    {players.length === 0 && <p className="small-note">Chưa có người phù hợp để chọn.</p>}
    {max > 1 && <p className="mod-choice-count">Đã chọn {selected.length}/{max}</p>}
  </div>;
}
function WitchChoices({ game, kind, setKind }: { game: ModeratorGame; kind: 'save' | 'poison'; setKind: (kind: 'save' | 'poison') => void }) {
  const [savePulse, setSavePulse] = useState(0);
  return <><div className="mod-potions" role="group" aria-label="Bình thuốc Phù thủy">
    <button type="button" className={kind === 'save' ? 'potion selected' : 'potion'} disabled={game.used.save} onClick={() => {setKind('save');setSavePulse(value=>value+1);}}>
      <span className="potion-name">Bình cứu</span><small>{game.used.save ? 'Đã dùng' : 'Dùng là mất bình, dù không cứu được ai'}</small>
    </button>
    <button type="button" className={kind === 'poison' ? 'potion selected' : 'potion'} disabled={game.used.poison} onClick={() => setKind('poison')}>
      <span className="potion-name">Bình độc</span><small>{game.used.poison ? 'Đã dùng' : 'Chọn một người để đầu độc'}</small>
    </button>
  </div>
    {kind === 'save' && game.wolfTarget && !game.used.save && <div className="mod-targets" aria-label="Người được chọn cứu">
      <button type="button" className="target selected has-target-fx" aria-pressed="true" onClick={()=>setSavePulse(value=>value+1)}>
        <span>{game.players.find(player=>player.id===game.wolfTarget)?.name}</span>
        <TargetEffect key={savePulse} role="witch" potion="save" />
      </button>
    </div>}
  </>;
}
function FactionNotes({ game }: { game: ModeratorGame }) {
  const unknown = game.players.filter(player => !player.role);
  return <aside className="mod-notes">
    <section className="panel"><h3><Shield size={18} /> Ghi chú quản trò</h3><p>Đêm {game.day} · {game.players.filter(p => p.alive).length} người còn sống</p>
      {factions.map(group => {
        const members = game.players.filter(player => player.role && faction(game, player) === group);
        return <div className={`note-faction note-${group}`} key={group}>
          <h4>{factionLabel[group]} <span>{members.filter(player => player.alive).length} còn sống</span></h4>
          {members.length ? members.map(player => <div className={player.alive ? 'note-player' : 'note-player dead'} key={player.id}>
            <RoleMark role={player.role!} size={17} /><span>{player.name}</span><small>{roleLabel[player.role!]}{player.converted ? ' · Đã thành Sói' : ''}{!player.alive ? ' · Đã chết' : ''}</small>
          </div>) : <p className="small-note">Chưa ghi vai.</p>}
        </div>;
      })}
      {unknown.length > 0 && <p className="small-note">Chưa ghi vai: {unknown.map(player => player.name).join(', ')}. Người còn lại sau đêm đầu sẽ là Dân làng.</p>}
    </section>
    {(game.discoveries.length > 0 || game.counts.arsonist > 0 || game.bountyTargets.length > 0) && <section className="panel"><h3>Thông tin kỹ năng</h3>
      {game.bountyTargets.length > 0 && <div className="bounty-progress">
        <p>Thợ săn tiền thưởng: {game.bountyTargets.filter(id => !game.players.find(p => p.id === id)?.alive).length}/{game.bountyTargets.length} mục tiêu đã chết</p>
        <ul>{game.bountyTargets.map(id => {
          const target = game.players.find(p => p.id === id)!;
          return <li key={id}>{target.alive ? target.name : <s>{target.name}</s>} · {target.alive ? 'Còn sống' : 'Đã chết'}</li>;
        })}</ul>
      </div>}
      {game.discoveries.slice(-8).map((item, index) => <p key={`${index}-${item}`}>{item}</p>)}
      {game.counts.arsonist > 0 && <p>Kẻ tẩm dầu: {game.players.filter(p => p.alive && game.oiled.includes(p.id)).length}/{Math.max(0, game.players.filter(p => p.alive).length - (game.players.some(p => p.role === 'arsonist' && p.alive) ? 1 : 0))} người khác còn sống đã bị tẩm.</p>}
    </section>}
    <details className="panel"><summary>Diễn biến ván</summary>{game.log.slice().reverse().map((item, index) => <p key={`${index}-${item}`}>{item}</p>)}</details>
  </aside>;
}

export function WerewolfModerator() {
  const [draft, setDraft] = useState<HostDraft>();
  const [count, setCount] = useState(9);
  const [counts, setCounts] = useState(() => suggestRoles(9));
  const [names, setNames] = useState<string[]>(Array(9).fill(''));
  const [step, setStep] = useState<'count' | 'roles' | 'names'>('count');
  const [game, setGame] = useState<ModeratorGame>();
  const [undo, setUndo] = useState<ModeratorGame[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [selectedActors, setSelectedActors] = useState<string[]>([]);
  const [kind, setKind] = useState<'save' | 'poison'>('save');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('Đang tải…');
  const [tick, setTick] = useState(Date.now());
  const [showRoles, setShowRoles] = useState(false);
  const turnAnchor = useRef<HTMLDivElement>(null);
  const actionAnchor = useRef<HTMLDivElement>(null);
  const saveQueue = useRef(Promise.resolve());
  const audio = useRef<AudioContext | undefined>(undefined);
  const pendingEffect: ModeratorEffect | undefined = game?.effects?.find(effect=>effect.hold) ?? (game?.seerReveal ? {
    id: 'legacy-seer', kind: 'seer', role: 'seer', hold: true,
    title: game.seerReveal.wolf ? 'Đây là Sói' : 'Đây không phải Sói',
    targets: [{ id: 'legacy-target', name: game.seerReveal.name }],
  } : undefined);

  const persist = (next: ModeratorGame, stack: ModeratorGame[]) => {
    saveQueue.current = saveQueue.current.catch(() => {}).then(async () => { await db.moderatorRuns.put({ id: 'werewolf', game: next, undo: stack }); });
    void saveQueue.current.then(() => setStatus('Đã lưu trên thiết bị')).catch(() => setError('Không lưu được ván. Kiểm tra dung lượng thiết bị trước khi tiếp tục.'));
  };
  const update = (next: ModeratorGame, canUndo = true) => {
    next = resultOnly(next);
    const stack = canUndo && game ? [...undo, game].slice(-20) : undo;
    setGame(next); setUndo(stack); setError(''); setStatus('Đang lưu…'); persist(next, stack);
  };
  const act = (action: () => ModeratorGame) => {
    if (pendingEffect) return;
    try { update(action()); setSelected([]); setSelectedActors([]); setKind('save'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không xử lý được thao tác.'); }
  };
  useEffect(() => {
    let cancelled = false;
    void Promise.all([db.hostDrafts.get('werewolf'), db.moderatorRuns.get('werewolf')]).then(([savedDraft, savedRun]) => {
      if (cancelled) return;
      if (savedDraft) {
        setDraft(savedDraft);
        if (savedDraft.players.length >= 4 && savedDraft.players.length <= 20) {
          setCount(savedDraft.players.length); setCounts(suggestRoles(savedDraft.players.length)); setNames(savedDraft.players);
        }
      }
      if (savedRun) { setGame(resultOnly(savedRun.game)); setUndo((savedRun.undo ?? []).map(resultOnly)); }
      setStatus(savedRun ? 'Đã khôi phục ván đang chơi' : 'Đã sẵn sàng');
    }).catch(() => setError('Không thể đọc dữ liệu đã lưu trên thiết bị.'));
    const interval = setInterval(() => setTick(Date.now()), 250);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);
  useEffect(() => {
    if (!game || game.stage !== 'day' || !game.timer.deadline || game.timer.rang || Date.now() < game.timer.deadline) return;
    if (audio.current) ring(audio.current);
    update({ ...game, timer: { ...game.timer, deadline: undefined, remaining: 0, rang: true } }, false);
  }, [tick, game]);

  useEffect(() => {
    setShowRoles(false);
    if (pendingEffect) return;
    const frame = requestAnimationFrame(() => turnAnchor.current?.scrollIntoView({behavior:'instant',block:'start'}));
    return () => cancelAnimationFrame(frame);
  }, [step, game?.id, game?.stage, game?.slot, game?.day, !!pendingEffect]);
  useEffect(() => {
    if(game?.stage==='assign' && selectedActors.length===game.counts[slotRole(game)!]) {
      const frame=requestAnimationFrame(()=>actionAnchor.current?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'}));
      return ()=>cancelAnimationFrame(frame);
    }
  }, [selectedActors.length]);
  const recap = game ? summarizeModeratorGame(game) : '';
  const turn = game ? slotRole(game) : undefined;
  const actionLabels: Partial<Record<MRole,string>> = {wolf:'GIẾT',guard:'BẢO VỆ',hunter:'KÉO THEO',cupid:'GHÉP ĐÔI',bounty:'ĐÁNH DẤU MỤC TIÊU',shaman:'PHONG ẤN',nightmare:'KHÓA KỸ NĂNG',elderWolf:'YỂM BÙA',graveWolf:'XEM VAI',arsonist:'TẨM DẦU',seer:'SOI',detective:'SO SÁNH PHE',medium:'GỌI HỒN'};
  const actionLabel = turn==='witch' ? kind==='save'?'CỨU':'ĐẦU ĐỘC' : actionLabels[turn!] ?? 'XÁC NHẬN';
  const isNight=game?.stage==='assign'||game?.stage==='night';
  const publicPhase=game?.stage==='day'||game?.stage==='vote';
  const nightRoles: MRole[] = game?.stage === 'assign' ? roleOrder.filter(role => game.counts[role] > 0) : game?.stage === 'night' ? roleOrder.filter(role => activeSlot(game, role)) : [];
  const turnPosition = turn ? nightRoles.indexOf(turn) + 1 : 0;
  const combined = game?.stage === 'assign' && !!game.firstNightCombined;
  const actors = game?.players.filter(player => !player.role || player.role === turn) ?? [];
  const targetPlayers = game?.players.filter(player => {
    if (game.stage === 'assign' && !combined) return !player.role || player.role === turn;
    if (turn === 'graveWolf') return game.deathsLastNight.includes(player.id);
    if (turn === 'medium') return !player.alive;
    if (!player.alive || player.id === game.shamanTarget) return false;
    if (turn === 'wolf' && (faction(game, player) === 'wolf' || (combined && selectedActors.includes(player.id)))) return false;
    if ((turn === 'bounty' || turn === 'arsonist' || turn === 'hunter') && (combined ? selectedActors.includes(player.id) : player.role === turn)) return false;
    return true;
  }) ?? [];
  const noAction = game?.stage === 'night' && (['fool', 'elder', 'halfWolf'].includes(turn!) || (game.day === 1 && ['nightmare', 'shaman', 'detective', 'medium', 'graveWolf'].includes(turn!)) || (turn === 'graveWolf' && (!game.deathsLastNight.length || game.used.grave)) || (turn === 'witch' && game.used.save && game.used.poison));
  const actingIds = game && turn ? livingRoleActors(game, turn).map(player => player.id) : [];
  const deadRole = game?.stage === 'night' && actingIds.length === 0;
  const deadHolders = deadRole && game && turn ? game.players.filter(player => !player.alive && (turn === 'wolf' ? faction(game, player) === 'wolf' : player.role === turn)) : [];
  const blocked = game?.stage === 'night' && actingIds.length > 0 && actingIds.every(id => game.blocked === id);
  const choiceCount = game && turn ? targetCount(game, turn, kind) : 1;
  const selectTarget = (id: string) => {
    setSelected(current => toggleId(current, id, choiceCount));
  };
  // Keep the requested direct Seer reveal, after a brief eye opening in the target tile.
  // Changing/deselecting the target, undoing or leaving this turn cancels the pending reveal.
  useEffect(() => {
    if (!game || turn !== 'seer' || selected.length !== 1 || pendingEffect || blocked || deadRole
      || (combined && selectedActors.length !== game.counts.seer)) return;
    const timeout = setTimeout(() => act(() => {
      const input = { targets: selected };
      return combined ? firstNightStep(game, selectedActors, input) : nextSlot(nightAction(game, input));
    }), 450);
    return () => clearTimeout(timeout);
  }, [game?.id, game?.stage, game?.slot, game?.day, selected, selectedActors, !!pendingEffect]);
  const timerLeft = game?.timer.deadline ? Math.max(0, game.timer.deadline - tick) : game?.timer.remaining ?? 0;
  const totalRoles = Object.values(counts).reduce((total, amount) => total + amount, 0);
  const firstActionAvailable = !!turn && firstNightActionRoles.includes(turn);
  const firstActionRequired = turn === 'cupid' || turn === 'bounty' || turn === 'wolf';

  const changeRoleCount = (role: MRole, value: number) => {
    const max = role === 'wolf' || role === 'villager' ? count : 1;
    if (!Number.isFinite(value)) return;
    const next = Math.min(max, Math.max(0, Math.trunc(value)));
    setCounts(current => {
      if (role === 'villager') return { ...current, villager: next };
      const villagers = Math.max(0, current.villager + current[role] - next);
      return { ...current, [role]: next, villager: villagers };
    });
  };
  const timer = (minutes: number, duration = minutes * 60) => {
    if (!game) return;
    try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { /* Timer still works without audio. */ }
    update({ ...game, timer: { duration, remaining: minutes * 60000, deadline: Date.now() + minutes * 60000, rang: false } }, false);
  };
  const resetGame = async () => {
    if (!confirm('Bắt đầu ván mới? Ván hiện tại sẽ bị thay thế trên thiết bị này.')) return;
    try { await saveQueue.current; await db.moderatorRuns.delete('werewolf'); setGame(undefined); setUndo([]); setSelected([]); setSelectedActors([]); setStep('count'); setError(''); setStatus('Đã sẵn sàng'); }
    catch { setError('Không thể xóa ván đã lưu trên thiết bị.'); }
  };

  return <div className={`mod-shell mod-flat ${isNight ? "mod-night" : publicPhase ? "mod-day" : "mod-setup"}`}>
    {game && pendingEffect && <RoleEffect key={pendingEffect.id} effect={pendingEffect} recap={pendingEffect.kind === 'win' ? recap : undefined} onDone={() => {
      update({ ...game, effects: game.effects?.filter(effect=>effect.id!==pendingEffect.id), seerReveal: undefined }, false);
    }} />}
    <div inert={!!pendingEffect} aria-hidden={pendingEffect ? true : undefined} style={pendingEffect ? {visibility:'hidden'} : undefined}>
    <div className="mod-heading" ref={turnAnchor} tabIndex={-1}><div><p className="eyebrow">MA SÓI · CHỈ QUẢN TRÒ</p><h2>{game ? game.stage === 'ended' ? 'Ván đã kết thúc' : game.stage === 'assign' ? game.firstNightCombined ? 'Đêm 1 · Ghi vai & dùng kỹ năng' : 'Đêm 1 · Ghi nhận vai' : game.stage === 'night' ? `Đêm ${game.day} · Gọi vai` : `Ngày ${game.day} · ${game.stage === 'vote' ? 'Treo cổ' : 'Thảo luận'}` : step === 'count' ? 'Chuẩn bị ván Ma Sói' : step === 'roles' ? 'Chọn bộ vai' : 'Nhập tên người chơi'}</h2></div><span className="mod-save">{status}</span></div>
    {error && <div className="notice" role="alert">{error}</div>}
    {!game && <div className="moderator-setup"><section className="panel"><div className="mod-steps"><span className={step === 'count' ? 'active' : ''}>Số người</span><span className={step === 'roles' ? 'active' : ''}>Bộ vai</span><span className={step === 'names' ? 'active' : ''}>Tên người chơi</span></div>
      {step === 'count' ? <><p>Nhóm bạn bốc thẻ ngoài đời. Trong đêm đầu, quản trò vừa ghi ai giữ vai nào vừa điều hành kỹ năng của vai đó.</p>
        <label>Số người chơi<select value={count} onChange={event => { const number = Number(event.target.value); setCount(number); setCounts(suggestRoles(number)); setNames(Array.from({ length: number }, (_, index) => names[index] ?? '')); }}>{Array.from({ length: 17 }, (_, index) => index + 4).map(number => <option key={number} value={number}>{number} người</option>)}</select></label>
        <p className="small-note">Gợi ý tối ưu cho nhóm 9–15 người.</p><Button onClick={() => setStep('roles')}>Tiếp tục · Chọn vai</Button>
      </> : step === 'roles' ? <><p>Vai được chia theo phe. Thêm hoặc bớt vai sẽ tự điều chỉnh số Dân làng còn lại khi có thể.</p>
        <div className={totalRoles === count ? 'role-total valid' : 'role-total'}><span>Đã chọn <strong>{totalRoles}/{count}</strong> vai</span><span>{totalRoles < count ? `Còn thiếu ${count - totalRoles} vai` : totalRoles > count ? `Đang dư ${totalRoles - count} vai` : 'Đã đủ vai'}</span></div>
        {factions.map(group => <section className={`role-faction role-faction-${group}`} key={group} aria-label={factionLabel[group]}><div className="role-faction-heading"><h3>{factionLabel[group]}</h3><span>{roleGroups[group].reduce((amount, role) => amount + counts[role], 0)} vai</span></div>
          <div className="role-choice-grid">{roleGroups[group].map(role => <div className="role-choice" key={role} style={roleThemeStyle(role)}><RoleName role={role} /><div className="role-stepper"><button type="button" aria-label={`Bớt ${roleLabel[role]}`} disabled={counts[role] === 0} onClick={() => changeRoleCount(role, counts[role] - 1)}>−</button><input type="number" aria-label={`Số ${roleLabel[role]}`} min={0} max={role === 'wolf' || role === 'villager' ? count : 1} value={counts[role]} onChange={event => changeRoleCount(role, Number(event.target.value))} /><button type="button" aria-label={`Thêm ${roleLabel[role]}`} disabled={counts[role] >= (role === 'wolf' || role === 'villager' ? count : 1)} onClick={() => changeRoleCount(role, counts[role] + 1)}>+</button></div></div>)}</div>
        </section>)}
        {balanceWarnings(count, counts).map(warning => <div className="notice" key={warning}>{warning}</div>)}
        <div className="mod-actions"><Button variant="secondary" onClick={() => setStep('count')}>Quay lại</Button><Button onClick={() => { const problems = validateSetup(Array.from({ length: count }, (_, index) => `Người ${index + 1}`), counts); if (problems.length) setError(problems.join(' ')); else { setError(''); setStep('names'); } }}>Tiếp tục · Nhập tên</Button></div>
      </> : <><p>Nhập toàn bộ tên. Đêm đầu sẽ gọi từng vai một lần để ghi người giữ vai và dùng kỹ năng ngay.</p><div className="mod-names">{names.map((name, index) => <label key={index}>Người {index + 1}<input value={name} maxLength={24} onChange={event => setNames(current => current.map((value, position) => position === index ? event.target.value : value))} placeholder={`Tên người ${index + 1}`} /></label>)}</div>
        <div className="mod-actions"><Button variant="secondary" onClick={() => setStep('roles')}>Quay lại</Button><Button onClick={() => { const problems = validateSetup(names, counts); if (problems.length) { setError(problems.join(' ')); return; } void db.hostDrafts.put({ gameId: 'werewolf', hostName: draft?.hostName ?? '', players: names, notes: draft?.notes ?? '', updatedAt: Date.now() }).catch(() => {}); update(createModeratorGame(names, counts)); }}>Bắt đầu đêm 1</Button></div>
      </>}
    </section><aside className="panel"><h3><Shield size={18} /> Cách chơi</h3><p>Một mình quản trò dùng web. Người chơi nhận thẻ ngoài đời; hệ thống giúp quản trò nhớ vai, lượt, kỹ năng và thắng thua.</p><p>Ván được lưu sau mỗi bước trên thiết bị này. Không cần tạo phòng online.</p></aside></div>}
    {game && <div className="moderator-setup"><section className={turn && (game.stage === 'assign' || game.stage === 'night') ? `panel mod-turn-card${deadRole ? ' mod-turn-dead' : ''}` : 'panel'} style={turn && (game.stage === 'assign' || game.stage === 'night') ? roleThemeStyle(turn) : undefined}>
      {game.stage === 'ended' ? <><div className="mod-winner">🏆 {game.winner} chiến thắng</div><p className="mod-game-recap" aria-label="Tóm tắt ván chơi">{recap}</p><p>Ván đã được lưu trên thiết bị. Bạn có thể xem lại danh sách vai và diễn biến.</p><Button onClick={() => void resetGame()}><RotateCcw size={17} /> Ván mới</Button></>
      : game.stage === 'assign' || game.stage === 'night' ? <><div className="role-turn-hero" ><div className="role-turn-identity"><RoleMark role={turn!} size={32} large /><div><span className="role-turn-faction">{factionLabel[roleFaction(turn!)]} · Lượt {turnPosition}/{nightRoles.length}</span><h3>{roleLabel[turn!]}</h3>{deadRole && <span className="role-turn-dead-label">ĐÃ CHẾT</span>}</div></div><img className="role-illustration" src={portraitUrl(turn!)} alt="" /></div>{deadRole ? <div className="mod-dead-notice" role="status"><strong>{deadHolders.map(player => player.name).join(', ') || roleLabel[turn!] } đã chết</strong><span>Không thể dùng kỹ năng. Vẫn gọi tên vai như thường lệ, rồi chuyển lượt.</span></div> : <p className="role-turn-tip"><strong>{actionLabel}</strong> · {roleTip[turn!]}</p>}
        {combined ? <><div className="mod-step-block"><div className="mod-step-title"><span>1</span><div><strong>Ghi người giữ vai</strong><small>Chọn đúng {game.counts[turn!]} người cầm thẻ {roleLabel[turn!]}.</small></div></div><TargetGrid assignmentRole={turn} players={actors} selected={selectedActors} max={game.counts[turn!]} onToggle={id => { setSelectedActors(current => toggleId(current, id, game.counts[turn!])); setSelected([]); }} /></div>
          <div className="mod-step-block mod-action-block" ref={actionAnchor} data-action={actionLabel}><div className="mod-step-title"><span>2</span><div><strong>{firstActionAvailable ? actionLabel : 'Xác nhận và gọi tiếp'}</strong><small>{firstActionAvailable ? `Chọn người để ${actionLabel.toLocaleLowerCase('vi')}.` : 'Vai này chưa dùng kỹ năng trong đêm đầu.'}</small></div></div>
            {firstActionAvailable && (selectedActors.length === game.counts[turn!] ? <>{turn === 'witch' && <WitchChoices game={game} kind={kind} setKind={value => { setKind(value); setSelected([]); }} />}{!(turn === 'witch' && kind === 'save') && <TargetGrid players={targetPlayers} selected={selected} max={choiceCount} onToggle={selectTarget} showRole effectRole={turn} potion={kind} />}</> : <p className="small-note mod-step-wait">Chọn người giữ vai ở bước 1 để mở lựa chọn kỹ năng.</p>)}
          </div>
          <div className="mod-actions">{firstActionAvailable && !firstActionRequired && <Button variant="secondary" disabled={selectedActors.length !== game.counts[turn!]} onClick={() => act(() => firstNightStep(game, selectedActors))}>Bỏ qua kỹ năng</Button>}
            {turn !== 'seer' && <Button disabled={selectedActors.length !== game.counts[turn!] || (firstActionAvailable && (selected.length !== choiceCount || (turn === 'witch' && kind === 'save' && game.used.save)))} onClick={() => act(() => firstNightStep(game, selectedActors, firstActionAvailable ? { targets: selected, kind: turn === 'witch' ? kind : undefined } : undefined))}>{firstActionAvailable ? `Xác nhận ${actionLabel}` : 'Ghi vai & gọi tiếp'}</Button>}</div>
          <p className="small-note">Người chưa được gắn vai sau lượt cuối sẽ là Dân làng. Không gọi lại các vai trong đêm 1.</p>
        </> : game.stage === 'assign' ? <><p>Chọn đúng {game.counts[turn!]} người cầm thẻ {roleLabel[turn!]}.</p><TargetGrid assignmentRole={turn} players={targetPlayers} selected={selected} max={game.counts[turn!]} onToggle={id => setSelected(current => toggleId(current, id, game.counts[turn!]))} /><Button className="full-width" disabled={selected.length !== game.counts[turn!]} onClick={() => act(() => nextSlot(assignRole(game, turn!, selected)))}>Ghi vai & gọi tiếp</Button></>
        : <>{!deadRole && <p>{game.day === 1 && noAction ? 'Đêm đầu chỉ gọi để xác nhận vai; kỹ năng này chưa dùng.' : blocked ? 'Vai này đã bị Sói ác mộng khóa trong đêm.' : `Chọn người để ${actionLabel.toLocaleLowerCase('vi')}.`}</p>}{!deadRole && !noAction && !blocked && <>{turn === 'witch' && <WitchChoices game={game} kind={kind} setKind={value => { setKind(value); setSelected([]); }} />}{!(turn === 'witch' && kind === 'save') && <TargetGrid players={targetPlayers} selected={selected} max={choiceCount} onToggle={selectTarget} showRole effectRole={turn} potion={kind} />}</>}
          <div className="mod-actions"><Button variant="secondary" onClick={() => act(() => nextSlot(game))}>{deadRole ? 'Gọi vai tiếp theo' : 'Bỏ qua lượt'}</Button>{turn !== 'seer' && !deadRole && !noAction && !blocked && <Button disabled={selected.length !== choiceCount || (turn === 'witch' && kind === 'save' && game.used.save)} onClick={() => act(() => nextSlot(nightAction(game, { targets: selected, kind: turn === 'witch' ? kind : undefined })))}>Xác nhận {actionLabel}</Button>}</div></>}
      </> : game.stage === 'day' ? <ModeratorMorning game={game} remaining={timerLeft} onUpdate={next=>update(next,false)} onStart={(seconds,duration)=>timer(seconds/60,duration)} onHang={id=>act(()=>hang(beginVote(game),id))} /> : <HangingChoice game={game} onCommit={id => act(() => hang(game, id))} />}
      {undo.length > 0 && <Button variant="ghost" size="sm" onClick={() => { const previous = undo.at(-1)!; const stack = undo.slice(0, -1); setGame(previous); setUndo(stack); persist(previous, stack); setSelected([]); setSelectedActors([]); }}><ArrowLeft size={16} /> Hoàn tác bước vừa chốt</Button>}
      {game.stage !== 'ended' && <Button variant="ghost" size="sm" onClick={() => void resetGame()}><RotateCcw size={16} /> Ván mới</Button>}
    </section><div className="mod-roster">{publicPhase && <Button variant="secondary" className="role-visibility" aria-expanded={!publicPhase || showRoles} onClick={()=>setShowRoles(value=>!value)}>{showRoles?<EyeOff size={18}/>:<Eye size={18}/>} {showRoles?"Ẩn vai":"Hiện vai để quản lý"}</Button>}{(!publicPhase || showRoles) && <FactionNotes game={game} />}</div></div>}
    </div>
  </div>;
}
