import { useState } from 'react';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { Button } from '../ui/button';
import { SpyWordLibrary } from './SpyWordLibrary';
import { spyRoleLabel, suggestSpyCounts, validateSpySetup, type SpyRosterPlayer, type SpySetup as Setup } from '../../../shared/games/spy-setup';

export function SpySetup({setup,roster,onChange,onRoster,onAdd,onStart}: {
  setup:Setup;roster:SpyRosterPlayer[];onChange:(setup:Setup)=>void;
  onRoster:(roster:SpyRosterPlayer[])=>void;onAdd:(name:string)=>boolean;onStart:(setup?:Setup)=>void;
}) {
  const [name,setName]=useState('');
  const [removed,setRemoved]=useState<{player:SpyRosterPlayer;index:number}>();
  const [dragged,setDragged]=useState<string>();
  const canRestore=!!removed&&!roster.some(player=>player.id===removed.player.id||player.name.toLocaleLowerCase('vi')===removed.player.name.toLocaleLowerCase('vi'));
  const removePlayer=(player:SpyRosterPlayer)=>{
    setRemoved({player,index:roster.findIndex(value=>value.id===player.id)});
    onRoster(roster.filter(value=>value.id!==player.id));
  };
  const restorePlayer=()=>{
    if(!removed||!canRestore)return;
    const next=[...roster];next.splice(Math.min(removed.index,next.length),0,removed.player);
    onRoster(next);setRemoved(undefined);
  };
  const changeCount=(count:number)=>onChange({...setup,count,counts:suggestSpyCounts(count)});
  const movePlayer=(sourceId:string,targetId:string)=>{
    if(sourceId===targetId)return;
    const from=roster.findIndex(player=>player.id===sourceId),to=roster.findIndex(player=>player.id===targetId);
    if(from<0||to<0)return;
    const next=[...roster];next.splice(to,0,next.splice(from,1)[0]);onRoster(next);
  };
  const changeRole=(role:'spy'|'white',value:number)=>{
    const next={...setup.counts,[role]:value};next.civilian=setup.count-next.spy-next.white;
    onChange({...setup,counts:next});
  };
  return <>
    <section className="spy-section"><h2>Chuẩn bị ván Gián điệp</h2>
      <label>Số người chơi<select aria-label="Số người chơi" value={setup.count} onChange={e=>changeCount(Number(e.target.value))}>{Array.from({length:17},(_,i)=>i+4).map(n=><option key={n} value={n}>{n} người</option>)}</select></label>
      <div className="spy-role-counts">{(['civilian','spy','white'] as const).map(role=><label key={role} className={`spy-role-${role}`}><span>{spyRoleLabel[role]}</span><input type="number" min={role==='civilian'?1:0} max={setup.count-1} aria-label={`Số ${spyRoleLabel[role]}`} value={setup.counts[role]} readOnly={role==='civilian'} onChange={e=>{if(role!=='civilian')changeRole(role,Number(e.target.value));}}/></label>)}</div>
      {setup.counts.white>0&&<label>Gợi ý mở đầu của quản trò cho ván có Kẻ Trắng<input maxLength={240} value={setup.openingHint??''} placeholder="Nhập một gợi ý để công bố trước khi chơi" onChange={e=>onChange({...setup,openingHint:e.target.value})}/></label>}
      <div className="spy-actions"><Button variant="secondary" onClick={()=>onChange({...setup,counts:suggestSpyCounts(setup.count)})}>Dùng gợi ý</Button>{setup.count===6&&<Button variant="ghost" onClick={()=>onChange({...setup,counts:{civilian:4,spy:2,white:0}})}>4 Dân · 2 Gián điệp</Button>}</div>
    </section>
    <section className="spy-section"><h3>Người tham gia</h3>
      <p>{roster.filter(player=>player.active).length}/{setup.count} người được chọn cho ván này.</p>
      <form className="inline-form" onSubmit={e=>{e.preventDefault();if(onAdd(name))setName('');}}><input aria-label="Tên người chơi" maxLength={24} value={name} placeholder="Thêm người chơi" onChange={e=>setName(e.target.value)}/><Button size="icon" aria-label="Thêm vào danh sách"><Plus size={20}/></Button></form>
      <ul className="spy-roster draft-players">{roster.map(player=><li key={player.id} data-player-id={player.id} draggable onDragStart={e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',player.id);setDragged(player.id);}} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='move';}} onDrop={e=>{e.preventDefault();movePlayer(e.dataTransfer.getData('text/plain')||dragged||'',player.id);setDragged(undefined);}} onDragEnd={()=>setDragged(undefined)} className={dragged===player.id?'spy-dragging':undefined}><GripVertical size={18} aria-label={`Kéo để đổi vị trí ${player.name}`} className="spy-drag-handle" onTouchStart={()=>setDragged(player.id)} onTouchEnd={e=>{const touch=e.changedTouches[0];const target=document.elementFromPoint(touch.clientX,touch.clientY)?.closest<HTMLElement>('[data-player-id]');if(target?.dataset.playerId)movePlayer(player.id,target.dataset.playerId);setDragged(undefined);}}/><label><input type="checkbox" checked={player.active} onChange={e=>onRoster(roster.map(p=>p.id===player.id?{...p,active:e.target.checked}:p))}/><span>{player.name}</span></label>{setup.scoring&&<strong>{player.score} điểm</strong>}<Button type="button" variant="ghost" size="sm" className="spy-remove-player" aria-label={`Xóa ${player.name}`} onClick={()=>removePlayer(player)}><Trash2 size={16}/>Xóa</Button></li>)}</ul>
      {removed&&<div className="spy-roster-notice" role="status"><span>Đã xóa {removed.player.name} khỏi danh sách và bảng điểm.{!canRestore&&' Đã có người cùng tên, chưa thể hoàn tác.'}</span><Button type="button" variant="secondary" size="sm" disabled={!canRestore} onClick={restorePlayer}>Hoàn tác xóa</Button></div>}
    </section>
    <SpyWordLibrary setup={setup} onChange={onChange} onPlay={onStart} playError={validateSpySetup({...setup,wordMode:'custom',wordPreview:undefined},roster)[0]}/>
    <Button className="full-width" onClick={()=>onStart()}>Bắt đầu game</Button>
  </>;
}
