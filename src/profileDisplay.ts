import {stateOnTrip,type Trip} from './navigation.ts'
import {duration,speed} from './format.ts'
import {courseColors} from './chartArtwork.ts'

// An inspection of the proposed trajectory only. Scrubbing this plot never
// writes to the simulation clock, active flight or the requested ceiling.
export function profileDisplay(canvas:HTMLCanvasElement,caption:HTMLElement){
  const c=canvas.getContext('2d')!
  let cursor:number|null=null,plan:Trip|null=null,width=0,height=0
  let dirty=true
  let elapsed:number|null=null
  const offset=(e:PointerEvent)=>{
    const rect=canvas.getBoundingClientRect()
    cursor=Math.max(0,Math.min(1,(e.clientX-rect.left-2)/(rect.width-4)))
    dirty=true
  }
  canvas.onpointermove=offset
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);offset(e)}
  canvas.onpointerleave=canvas.onpointercancel=canvas.onblur=()=>{cursor=null;dirty=true}
  canvas.onfocus=()=>{cursor??=0;dirty=true}
  return {
    key(e:KeyboardEvent){
      const step=e.shiftKey?.1:.01
      if(e.code==='Home')cursor=0
      else if(e.code==='End')cursor=1
      else if(['ArrowLeft','ArrowDown'].includes(e.code))cursor=Math.max(0,(cursor??0)-step)
      else if(['ArrowRight','ArrowUp'].includes(e.code))cursor=Math.min(1,(cursor??0)+step)
      else return false
      e.preventDefault();dirty=true;return true
    },
    select(p:Trip,now?:number){
      plan=p
      elapsed=now===undefined?null:Math.max(0,Math.min(1,(now-p.start)/p.total))
      canvas.setAttribute('aria-label',elapsed===null?'Inspect speed over the proposed flight':'Inspect speed over the active flight')
      dirty=true
      if(!p.valid){cursor=null;caption.textContent=''}
      canvas.parentElement!.hidden=!p.valid
    },
    draw(){
      const p=plan
      if(!p?.valid||!canvas.clientWidth||!canvas.clientHeight)return
      const w=canvas.clientWidth,h=canvas.clientHeight
      if(dirty||w!==width||h!==height){
        width=w;height=h;dirty=false
        const ratio=Math.min(2,devicePixelRatio)
        if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
          canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
        }
        c.setTransform(ratio,0,0,ratio,0,0)
        c.clearRect(0,0,w,h)
        const xy=(u:number)=>2+u*(w-4)
        const max=Math.max(p.peak,...p.legs.map(l=>Math.max(l.peak,Math.hypot(...l.v0),Math.hypot(...l.v1))),1)
        // A redirect from near c to 0.1% c can otherwise flatten the
        // entire plotted cruise into the axis. Keep true time on X.
        const log=max>p.peak*8&&max>1
        const base=Math.max(.0001,p.peak*.005)
        const heightAt=(v:number)=>h-4-(log?Math.log1p(v/base)/Math.log1p(max/base):v/max)*(h-9)
        c.strokeStyle='#50627272';c.lineWidth=1
        c.beginPath();c.moveTo(1,h-3.5);c.lineTo(w-1,h-3.5)
        for(let k=0;k<=8;k++){
          const x=Math.round(xy(k/8))+.5
          c.moveTo(x,h-3.5);c.lineTo(x,h-(k%2?6:9))
        }
        c.stroke()
        const t=(u:number)=>p.start+p.total*u
        // Include every leg boundary. Even very short ramps at both ends of
        // a months-long transfer must never imply a lower cruise speed.
        const stamps=new Set<number>()
        for(let k=0;k<=96;k++)stamps.add(t(k/96))
        for(const leg of p.legs)for(let n=0;n<=16;n++){
          stamps.add(leg.start+leg.up*n/16)
          stamps.add(leg.start+leg.total-leg.down*n/16)
        }
        const curve=new Path2D()
        for(const stamp of [...stamps].sort((a,b)=>a-b)){
          const v=stateOnTrip(p,stamp).velocity.length()
          curve.lineTo(xy((stamp-p.start)/p.total),heightAt(v))
        }
        const area=new Path2D(curve)
        area.lineTo(w-2,h-4);area.lineTo(2,h-4)
        const section=(left:number,right:number,color:string)=>{
          if(right<=left)return
          const fade=c.createLinearGradient(0,0,0,h)
          fade.addColorStop(0,color+'47');fade.addColorStop(1,color+'04')
          c.save()
          c.beginPath();c.rect(left,0,right-left,h);c.clip()
          c.fillStyle=fade;c.fill(area)
          c.strokeStyle=color;c.lineWidth=1.35;c.lineJoin='round';c.stroke(curve)
          c.restore()
        }
        const x=elapsed===null?0:xy(elapsed)
        section(0,x,courseColors.flown)
        section(x,w,courseColors.ahead)
        if(elapsed!==null){
          const current=heightAt(stateOnTrip(p,t(elapsed)).velocity.length())
          c.strokeStyle=courseColors.flown+'b3';c.lineWidth=1;c.beginPath()
          c.moveTo(x,0);c.lineTo(x,h-2);c.stroke()
          c.fillStyle='#ffe7b0';c.beginPath();c.arc(x,current,3.5,0,Math.PI*2);c.fill()
        }
        if(cursor!==null){
          const x=xy(cursor),v=stateOnTrip(p,t(cursor)).velocity.length(),y=heightAt(v)
          c.lineWidth=1;c.strokeStyle='#a8c1d3a0';c.beginPath()
          c.moveTo(x,1);c.lineTo(x,h-1);c.stroke()
          c.fillStyle='#ffe7be';c.beginPath();c.arc(x,y,3,0,2*Math.PI);c.fill()
          caption.textContent='+'+duration(Math.floor(p.total*cursor))+'   ·   '+speed(v)
          canvas.setAttribute('aria-valuenow',String(Math.round(100*cursor)))
          canvas.setAttribute('aria-valuetext',caption.textContent)
        }else{
          const label=log?'Speed profile  ·  log scale':'Speed profile'
          caption.textContent=elapsed===null?label:label+'  ·  '+Math.floor(100*elapsed)+'% elapsed'
          const at=elapsed??0
          canvas.setAttribute('aria-valuenow',String(Math.round(100*at)))
          canvas.setAttribute('aria-valuetext','+'+duration(Math.floor(at*p.total))+' · '+speed(stateOnTrip(p,t(at)).velocity.length()))
        }
      }
      if(cursor!==null){
        const time=p.start+p.total*cursor
        return {pos:stateOnTrip(p,time).position,time}
      }
    }
  }
}
