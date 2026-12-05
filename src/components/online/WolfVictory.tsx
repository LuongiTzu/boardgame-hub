import { useEffect, useRef, useState } from 'react';

/** Remove the source clip's green screen without downloading/transcoding a second video. */
export function removeGreenScreen(pixels: Uint8ClampedArray) {
  for (let i=0;i<pixels.length;i+=4) {
    const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
    const excess=g-Math.max(r,b);
    if (g>40 && excess>20) {
      pixels[i+3]=Math.round(pixels[i+3]*(1-Math.min(1,(excess-20)/45)));
      // Despill edges while preserving neutral fur and eyes.
      pixels[i+1]=Math.min(g,Math.max(r,b)+12);
    }
  }
}

export function WolfVictory({eventId}:{eventId:string}) {
  const canvas=useRef<HTMLCanvasElement>(null),video=useRef<HTMLVideoElement>(null);
  const [done,setDone]=useState(false);
  useEffect(()=>{
    const clip=video.current,screen=canvas.current,ctx=screen?.getContext('2d',{willReadFrequently:true});
    if(!clip||!screen||!ctx)return;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){setDone(true);return;}
    const key=`wolf-victory:${eventId}`;
    try{if(sessionStorage.getItem(key)){setDone(true);return;}}catch{/* Storage can be disabled. */}
    let frame=0,stopped=false;
    const paint=()=>{
      if(stopped)return;
      if(clip.readyState>=2){
        ctx.clearRect(0,0,screen.width,screen.height);
        ctx.drawImage(clip,0,0,screen.width,screen.height);
        const image=ctx.getImageData(0,0,screen.width,screen.height);removeGreenScreen(image.data);ctx.putImageData(image,0,0);
      }
      frame=requestAnimationFrame(paint);
    };
    const start=()=>{try{sessionStorage.setItem(key,'1');}catch{/* optional */}frame=requestAnimationFrame(paint);};
    clip.addEventListener('playing',start,{once:true});
    clip.play().catch(()=>setDone(true));
    const timeout=setTimeout(()=>setDone(true),12000);
    return()=>{stopped=true;cancelAnimationFrame(frame);clearTimeout(timeout);clip.removeEventListener('playing',start);clip.pause();};
  },[eventId,done]);
  return <>
    {!done && <div className="wolf-victory" aria-label="Sói ăn mừng chiến thắng"><canvas ref={canvas} width={270} height={360}/><video ref={video} src="/meme/meme_wolfwin.mp4" muted playsInline preload="auto" onEnded={()=>setDone(true)} onError={()=>setDone(true)}/></div>}
  </>;
}
