import {type Pose,survivalTime} from './course.ts'

// A replay always works from the in-memory tape. Video export is optional
// and uses only frames and sounds made here, with no third-party service.
export type Movie={blob:Blob,url:string,name:string}

export function saveClip(movie:Movie){
  const link=document.createElement('a')
  link.download=movie.name;link.href=movie.url
  document.body.append(link)
  link.click();link.remove()
}

export function capture(source:HTMLCanvasElement,audio?:MediaStream){
  if(typeof MediaRecorder==='undefined'||!source.captureStream)return
  const types=['video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp9','video/webm']
  if(audio?.getAudioTracks().length)types.unshift('video/mp4;codecs=avc1.42E01F,mp4a.40.2')
  const container=types.find(s=>MediaRecorder.isTypeSupported(s))
  if(!container)return
  const extension=container.startsWith('video/mp4')?'mp4':'webm'
  const surface=document.createElement('canvas')
  const scale=Math.min(1,1280/Math.max(source.width,source.height))
  const w=surface.width=2*Math.round(source.width*scale/2),h=surface.height=2*Math.round(source.height*scale/2)
  const ctx=surface.getContext('2d',{alpha:false})
  if(!ctx)return
  const stream=surface.captureStream(30)
  if(audio)for(const track of audio.getAudioTracks())stream.addTrack(track.clone())
  const cleanup=()=>stream.getTracks().forEach(track=>track.stop())
  let recorder:MediaRecorder
  const parts:Blob[]=[]
  let failed=false,closed=false
  try{
    recorder=new MediaRecorder(stream,{mimeType:container,videoBitsPerSecond:5600000})
    recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
    recorder.onerror=()=>{failed=true;cleanup()}
    recorder.start()
  }catch{cleanup();return}
  const size=Math.min(w,h)
  const pad=size*.046
  const font=' -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif'
  const shade=ctx.createLinearGradient(0,0,0,h)
  shade.addColorStop(0,'rgba(0,5,17,.74)');shade.addColorStop(.21,'rgba(0,5,17,0)')
  shade.addColorStop(.81,'rgba(0,5,17,0)');shade.addColorStop(1,'rgba(0,5,17,.79)')
  function paint(p:Pose,hit:number){
    if(closed||failed||!ctx)return
    const k=Math.min(w/source.width,h/source.height)
    ctx.fillStyle='#040910';ctx.fillRect(0,0,w,h)
    ctx.drawImage(source,(w-source.width*k)/2,(h-source.height*k)/2,source.width*k,source.height*k)
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h)
    ctx.textAlign='left';ctx.fillStyle='#fff9f2'
    ctx.font='italic 800 '+size*.045+'px'+font
    ctx.fillText('SATURN',pad,pad+size*.034)
    ctx.fillStyle='#ff8b40';ctx.fillText('RUN',pad+ctx.measureText('SATURN ').width,pad+size*.034)
    ctx.textAlign='right';ctx.fillStyle='#fff9f2'
    const score=survivalTime(p.t)
    ctx.fillText(score,w-pad,pad+size*.034)
    ctx.font='600 '+size*.025+'px'+font;ctx.textAlign='left'
    ctx.fillText('INTERASTRA',pad,h-pad)
    ctx.textAlign='right';ctx.fillText(Math.round(p.speed)+' m/s',w-pad,h-pad)
    if(hit>.12){
      const fade=Math.min(1,(hit-.12)*3.8)
      ctx.globalAlpha=fade
      ctx.fillStyle='rgba(4,7,13,.52)';ctx.fillRect(0,0,w,h)
      ctx.textAlign='center'
      ctx.fillStyle='#fff9f2'
      ctx.font='italic 800 '+size*.133+'px'+font
      ctx.fillText(score,w*.5,h*.5)
      ctx.fillStyle='#ff9c5b'
      ctx.font='600 '+size*.044+'px'+font
      ctx.fillText('Can you survive longer?',w*.5,h*.5+size*.087)
      ctx.globalAlpha=1
    }
  }
  async function finish(keep:boolean):Promise<Movie|undefined>{
    if(closed)return
    closed=true
    if(recorder.state!=='inactive'){
      await new Promise<void>(resolve=>{
        const timer=setTimeout(resolve,2200)
        recorder.onstop=()=>{clearTimeout(timer);resolve()}
        recorder.stop()
      })
    }
    cleanup()
    if(!keep||!parts.length||failed)return
    const blob=new Blob(parts,{type:'video/'+extension})
    return {blob,url:URL.createObjectURL(blob),name:'Saturn Run.'+extension}
  }
  return {paint,finish}
}
