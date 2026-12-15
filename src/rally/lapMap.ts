import {jumps,length,road} from './circuit.ts'
import {field} from './race.ts'
import type {ArcadeRover} from './arcade.ts'

export function lapMap(canvas:HTMLCanvasElement){
  const ctx=canvas.getContext('2d')!
  const x=(v:number)=>160+(v-445)*.236
  const y=(v:number)=>232-(v-640)*.236
  const route=new Path2D(),gaps=new Path2D()
  for(let s=0;s<=length;s+=6){
    const p=road(s)
    route.lineTo(x(p.x),y(p.n))
  }
  route.closePath()
  for(const j of jumps){
    const a=road(j.lip),b=road(j.lip+j.range)
    gaps.moveTo(x(a.x),y(a.n));gaps.lineTo(x(b.x),y(b.n))
  }
  const finish=road(0)
  ctx.lineCap=ctx.lineJoin='round'
  function trace(path:Path2D,color:string,width:number){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(path)
  }
  return function draw(r:ArcadeRover,others:ArcadeRover[]=[]){
    ctx.clearRect(0,0,canvas.width,canvas.height)
    trace(route,'#030713ae',19);trace(route,'#f6f8ffb5',8)
    ctx.setLineDash([11,13]);trace(gaps,'#ff8c3d',10);ctx.setLineDash([])
    const flag=new Path2D()
    flag.moveTo(x(finish.x)-13,y(finish.n));flag.lineTo(x(finish.x)+13,y(finish.n))
    trace(flag,'#000a',11);trace(flag,'white',6)
    ctx.lineWidth=4;ctx.strokeStyle='#0b0e18'
    for(const [i,o] of others.entries()){
      if(o.disabled)continue
      ctx.fillStyle=field[i+1].color
      ctx.beginPath();ctx.arc(x(o.position.x),y(o.north),11,0,Math.PI*2)
      ctx.fill();ctx.stroke()
    }
    ctx.save()
    ctx.translate(x(r.position.x),y(r.north));ctx.rotate(r.path.theta)
    ctx.fillStyle=field[0].color
    ctx.beginPath();ctx.moveTo(0,-24);ctx.lineTo(16,14);ctx.lineTo(0,8);ctx.lineTo(-16,14)
    ctx.closePath();ctx.fill();ctx.stroke()
    ctx.restore()
  }
}
