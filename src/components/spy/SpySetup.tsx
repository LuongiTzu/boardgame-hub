import { useState } from 'react';
import { Eye, EyeOff, Plus, Shuffle } from 'lucide-react';
import { Button } from '../ui/button';
import { spyRoleLabel, spyWordPairs, suggestSpyCounts, type SpyRosterPlayer, type SpySetup as Setup } from '../../../shared/games/spy-setup';

export function SpySetup({setup,roster,onChange,onRoster,onAdd,onStart}: {
  setup:Setup;roster:SpyRosterPlayer[];onChange:(setup:Setup)=>void;
  onRoster:(roster:SpyRosterPlayer[])=>void;onAdd:(name:string)=>boolean;onStart:()=>void;
}) {
  const [name,setName]=useState('');
  const [wordsVisible,setWordsVisible]=useState(false);
  const changeCount=(count:number)=>onChange({...setup,count,counts:suggestSpyCounts(count)});
  const changeRole=(role:'spy'|'white',value:number)=>{
    const next={...setup.counts,[role]:value};next.civilian=setup.count-next.spy-next.white;
    onChange({...setup,counts:next});
  };
  return <>
    <section className="spy-section"><h2>Chuẩn bị ván Gián điệp</h2>
      <label>Tên quản trò<input maxLength={24} value={setup.hostName} onChange={e=>onChange({...setup,hostName:e.target.value})}/></label>
      <label>Số người chơi<select value={setup.count} onChange={e=>changeCount(Number(e.target.value))}>{Array.from({length:17},(_,i)=>i+4).map(n=><option key={n} value={n}>{n} người</option>)}</select></label>
      <div className="spy-role-counts">{(['civilian','spy','white'] as const).map(role=><label key={role} className={`spy-role-${role}`}><span>{spyRoleLabel[role]}</span><input type="number" min={role==='civilian'?1:0} max={setup.count-1} aria-label={`Số ${spyRoleLabel[role]}`} value={setup.counts[role]} readOnly={role==='civilian'} onChange={e=>{if(role!=='civilian')changeRole(role,Number(e.target.value));}}/></label>)}</div>
      <p className="small-note">Dân thường tự điều chỉnh theo hai vai còn lại. Số người chơi không tính quản trò.</p>
      <div className="spy-actions"><Button variant="secondary" onClick={()=>onChange({...setup,counts:suggestSpyCounts(setup.count)})}>Dùng gợi ý</Button>{setup.count===6&&<Button variant="ghost" onClick={()=>onChange({...setup,counts:{civilian:4,spy:2,white:0}})}>4 Dân · 2 Gián điệp</Button>}</div>
    </section>
    <section className="spy-section"><h3>Người tham gia</h3>
      <p>{roster.filter(player=>player.active).length}/{setup.count} người được chọn cho ván này.</p>
      <form className="inline-form" onSubmit={e=>{e.preventDefault();if(onAdd(name))setName('');}}><input aria-label="Tên người chơi" maxLength={24} value={name} placeholder="Thêm người chơi" onChange={e=>setName(e.target.value)}/><Button size="icon" aria-label="Thêm vào danh sách"><Plus size={20}/></Button></form>
      <ul className="spy-roster draft-players">{roster.map(player=><li key={player.id}><label><input type="checkbox" checked={player.active} onChange={e=>onRoster(roster.map(p=>p.id===player.id?{...p,active:e.target.checked}:p))}/><span>{player.name}</span></label>{setup.scoring&&<strong>{player.score} điểm</strong>}</li>)}</ul>
      <label className="spy-check"><input type="checkbox" checked={setup.scoring} onChange={e=>onChange({...setup,scoring:e.target.checked})}/>Tích lũy điểm qua các ván</label>
      {setup.scoring&&<p className="small-note">Người mới nhận số điểm bằng người thấp nhất trong nhóm. Bỏ chọn để nghỉ một ván, điểm vẫn được giữ.</p>}
    </section>
    <section className="spy-section"><h3>Thời gian</h3><div className="spy-time-settings">
      {(['discussionSeconds','defenseSeconds'] as const).map(key=><label key={key}>{key==='discussionSeconds'?'Tranh luận':'Biện hộ'} (giây)<input type="number" min={1} max={3600} value={setup[key]} onChange={e=>onChange({...setup,[key]:Number(e.target.value)})}/><span className="spy-presets">{(key==='discussionSeconds'?[60,120,180]:[15,30,60]).map(seconds=><button type="button" key={seconds} aria-pressed={setup[key]===seconds} onClick={()=>onChange({...setup,[key]:seconds})}>{seconds<60?`${seconds} giây`:`${seconds/60} phút`}</button>)}</span></label>)}
    </div></section>
    <section className="spy-section"><h3>Từ khóa bí mật</h3><Button variant="ghost" onClick={()=>setWordsVisible(value=>!value)}>{wordsVisible?<EyeOff size={18}/>:<Eye size={18}/>} {wordsVisible?'Ẩn từ khóa':'Hiện từ khóa cho quản trò'}</Button>
      <label>Cách chọn từ<select value={setup.wordMode} onChange={e=>onChange({...setup,wordMode:e.target.value as Setup['wordMode']})}><option value="random">Quay cặp từ ngẫu nhiên khi bắt đầu</option><option value="custom">Dùng cặp từ quản trò chuẩn bị</option></select></label>
      {wordsVisible&&<div className="spy-word-pair"><label>Từ của Dân thường<input maxLength={80} value={setup.civilianWord} onChange={e=>onChange({...setup,civilianWord:e.target.value})}/></label><label>Từ của Gián điệp<input maxLength={80} value={setup.spyWord} onChange={e=>onChange({...setup,spyWord:e.target.value})}/></label></div>}
      <Button variant="secondary" onClick={()=>{const options=spyWordPairs.filter(pair=>pair[0]!==setup.civilianWord);const pair=options[crypto.getRandomValues(new Uint32Array(1))[0]%options.length];onChange({...setup,civilianWord:pair[0],spyWord:pair[1]});}}><Shuffle size={18}/> Đổi cặp từ</Button>
      <p className="small-note">Gián điệp và Dân thường chỉ được xem từ của mình, không xem tên vai. Kẻ Trắng không có từ.</p>
      <label className="spy-check"><input type="checkbox" checked={setup.allowWhiteFirst} onChange={e=>onChange({...setup,allowWhiteFirst:e.target.checked})}/>Cho phép Kẻ Trắng nói đầu tiên</label>
      <p className="small-note">Mặc định Kẻ Trắng được nghe ít nhất một người ở vòng đầu. Từ vòng sau, mọi người còn chơi đều có thể được quay trúng.</p>
    </section>
    <section className="spy-section"><label>Ghi chú của quản trò<textarea rows={3} maxLength={5000} value={setup.notes} onChange={e=>onChange({...setup,notes:e.target.value})}/></label></section>
    <Button className="full-width" onClick={onStart}>Chia vai & bắt đầu</Button>
  </>;
}
