import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '../ui/button';
import { spyClock, type SpyClock } from '../../../shared/games/spy-moderator';

export function bell(audio:AudioContext) {
  for(let i=0;i<3;i++) {
    const oscillator=audio.createOscillator(),gain=audio.createGain(),at=audio.currentTime+i*.5;
    oscillator.frequency.value=i===2?784:988;
    gain.gain.setValueAtTime(.001,at);gain.gain.exponentialRampToValueAtTime(.25,at+.02);gain.gain.exponentialRampToValueAtTime(.001,at+.4);
    oscillator.connect(gain).connect(audio.destination);oscillator.start(at);oscillator.stop(at+.45);
  }
}

export function SpyTimer({label,clock,onChange}: {label:string;clock:SpyClock;onChange:(clock:SpyClock)=>void}) {
  const [now,setNow]=useState(Date.now());
  const audio=useRef<AudioContext | undefined>(undefined);
  const expired=useRef<number | undefined>(undefined);
  const remaining=clock.deadline?Math.max(0,clock.deadline-now):clock.remaining;
  const display=Math.ceil(remaining/1000);
  useEffect(()=>{const interval=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(interval);},[]);
  useEffect(()=>()=>{void audio.current?.close();},[]);
  useEffect(()=>{
    if(!clock.deadline||now<clock.deadline||clock.rang||expired.current===clock.deadline)return;
    expired.current=clock.deadline;
    if(audio.current?.state==='running')bell(audio.current);
    onChange({...clock,deadline:undefined,remaining:0,rang:true});
  },[now,clock,onChange]);
  const start=()=>{
    try {audio.current??=new AudioContext();void audio.current.resume().catch(()=>{});}catch{/* Countdown remains usable without sound support. */}
    const at=Date.now();setNow(at);expired.current=undefined;
    onChange({...clock,deadline:at+(clock.remaining>0?clock.remaining:clock.duration*1000),rang:false});
  };
  return <section className="spy-timer" aria-label={`Đồng hồ ${label.toLocaleLowerCase('vi')}`}>
    <h3>{label}</h3><div className="spy-clock" role="timer">{String(Math.floor(display/60)).padStart(2,'0')}:{String(display%60).padStart(2,'0')}</div>
    <p role="status">{clock.deadline?'Đang chạy':remaining===0?'Hết giờ':remaining<clock.duration*1000?'Đã tạm dừng':'Sẵn sàng'}</p>
    <div className="spy-actions">{clock.deadline?<Button onClick={()=>onChange({...clock,deadline:undefined,remaining:Math.max(0,clock.deadline!-Date.now())})}><Pause size={18}/>Tạm dừng</Button>:<Button onClick={start}><Play size={18}/>{remaining>0&&remaining<clock.duration*1000?'Tiếp tục':'Bắt đầu'}</Button>}
      <Button variant="secondary" onClick={()=>onChange(spyClock(clock.duration))}><RotateCcw size={18}/>Reset</Button></div>
  </section>;
}
