import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../ui/button';
import { SpyWordLibrary } from './SpyWordLibrary';
import { spyRoleLabel, suggestSpyCounts, validateSpySetup, type SpyRosterPlayer, type SpySetup as Setup } from '../../../shared/games/spy-setup';

export function SpySetup({setup,roster,onChange,onRoster,onAdd,onStart}: {
  setup:Setup;roster:SpyRosterPlayer[];onChange:(setup:Setup)=>void;
  onRoster:(roster:SpyRosterPlayer[])=>void;onAdd:(name:string)=>boolean;onStart:(setup?:Setup)=>void;
}) {
  const [name,setName]=useState('');
  const [removed,setRemoved]=useState<{player:SpyRosterPlayer;index:number}>();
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
  const changeRole=(role:'spy'|'white',value:number)=>{
    const next={...setup.counts,[role]:value};next.civilian=setup.count-next.spy-next.white;
    onChange({...setup,counts:next});
  };
  return <>
    <section className="spy-section"><h2>Chuẩn bị ván Gián điệp</h2>
      <label>Tên quản trò<input maxLength={24} value={setup.hostName} onChange={e=>onChange({...setup,hostName:e.target.value})}/></label>
      <label>Số người chơi<select aria-label="Số người chơi" value={setup.count} onChange={e=>changeCount(Number(e.target.value))}>{Array.from({length:17},(_,i)=>i+4).map(n=><option key={n} value={n}>{n} người</option>)}</select></label>
      <div className="spy-role-counts">{(['civilian','spy','white'] as const).map(role=><label key={role} className={`spy-role-${role}`}><span>{spyRoleLabel[role]}</span><input type="number" min={role==='civilian'?1:0} max={setup.count-1} aria-label={`Số ${spyRoleLabel[role]}`} value={setup.counts[role]} readOnly={role==='civilian'} onChange={e=>{if(role!=='civilian')changeRole(role,Number(e.target.value));}}/></label>)}</div>
      <p className="small-note">Dân thường tự điều chỉnh theo hai vai còn lại. Số người chơi không tính quản trò.</p>
      <div className="spy-actions"><Button variant="secondary" onClick={()=>onChange({...setup,counts:suggestSpyCounts(setup.count)})}>Dùng gợi ý</Button>{setup.count===6&&<Button variant="ghost" onClick={()=>onChange({...setup,counts:{civilian:4,spy:2,white:0}})}>4 Dân · 2 Gián điệp</Button>}</div>
      <p className="spy-secret-note">{setup.count<=5?'Hai vòng gợi ý → vote loại 1 người. Nếu chưa tìm hết phe xâm nhập, thêm một vòng gợi ý → vote loại 1 người cuối rồi kết luận.':`Một vòng gợi ý → loại 1 người, giấu vai. Riêng Kẻ Trắng được công bố và đoán ngay nếu bị loại. Đoán sai thì tiếp tục nếu còn phe xâm nhập. Thêm một vòng gợi ý → loại thêm ${setup.counts.spy+setup.counts.white} người rồi công bố.`}</p>
    </section>
    <section className="spy-section"><h3>Người tham gia</h3>
      <p>{roster.filter(player=>player.active).length}/{setup.count} người được chọn cho ván này.</p>
      <form className="inline-form" onSubmit={e=>{e.preventDefault();if(onAdd(name))setName('');}}><input aria-label="Tên người chơi" maxLength={24} value={name} placeholder="Thêm người chơi" onChange={e=>setName(e.target.value)}/><Button size="icon" aria-label="Thêm vào danh sách"><Plus size={20}/></Button></form>
      <ul className="spy-roster draft-players">{roster.map(player=><li key={player.id}><label><input type="checkbox" checked={player.active} onChange={e=>onRoster(roster.map(p=>p.id===player.id?{...p,active:e.target.checked}:p))}/><span>{player.name}</span></label>{setup.scoring&&<strong>{player.score} điểm</strong>}<Button type="button" variant="ghost" size="sm" className="spy-remove-player" aria-label={`Xóa ${player.name}`} onClick={()=>removePlayer(player)}><Trash2 size={16}/>Xóa</Button></li>)}</ul>
      {removed&&<div className="spy-roster-notice" role="status"><span>Đã xóa {removed.player.name} khỏi danh sách và bảng điểm.{!canRestore&&' Đã có người cùng tên, chưa thể hoàn tác.'}</span><Button type="button" variant="secondary" size="sm" disabled={!canRestore} onClick={restorePlayer}>Hoàn tác xóa</Button></div>}
      <label className="spy-check"><input type="checkbox" checked={setup.scoring} onChange={e=>onChange({...setup,scoring:e.target.checked})}/>Tích lũy điểm qua các ván</label>
      {setup.scoring&&<p className="small-note">Người mới nhận số điểm bằng người thấp nhất trong nhóm. Bỏ chọn để nghỉ một ván, điểm vẫn được giữ.</p>}
    </section>
    <section className="spy-section"><h3>Thời gian</h3><div className="spy-time-settings">
      {(['discussionSeconds','defenseSeconds'] as const).map(key=><label key={key}>{key==='discussionSeconds'?'Tranh luận':'Biện hộ'} (giây)<input type="number" min={1} max={3600} value={setup[key]} onChange={e=>onChange({...setup,[key]:Number(e.target.value)})}/><span className="spy-presets">{(key==='discussionSeconds'?[60,120,180]:[15,30,60]).map(seconds=><button type="button" key={seconds} aria-pressed={setup[key]===seconds} onClick={()=>onChange({...setup,[key]:seconds})}>{seconds<60?`${seconds} giây`:`${seconds/60} phút`}</button>)}</span></label>)}
    </div></section>
    <SpyWordLibrary setup={setup} onChange={onChange} onPlay={onStart} playError={validateSpySetup({...setup,wordMode:'custom',wordPreview:undefined},roster)[0]}/>
    <section className="spy-section">
      <label className="spy-check"><input type="checkbox" checked={setup.allowWhiteFirst} onChange={e=>onChange({...setup,allowWhiteFirst:e.target.checked})}/>Cho phép Kẻ Trắng nói đầu tiên</label>
      <p className="small-note">Mặc định Kẻ Trắng được nghe ít nhất một người ở vòng đầu. Từ vòng sau, mọi người còn chơi đều có thể được quay trúng.</p>
    </section>
    <section className="spy-section"><label>Ghi chú của quản trò<textarea rows={3} maxLength={5000} value={setup.notes} onChange={e=>onChange({...setup,notes:e.target.value})}/></label></section>
    <Button className="full-width" onClick={()=>onStart()}>Chia vai & bắt đầu</Button>
  </>;
}
