// node tools/run/frost.mjs — seamless normal, roughness and fissure field
// for the ring ice. Periodic Voronoi cracks in warped, wind-scoured strata.
import {deflateSync,crc32} from 'node:zlib'
import {writeFile} from 'node:fs/promises'
import {random,clamp,mix} from '../../src/run/course.ts'
const side=512
const rng=random(0x1ce)
const grid=Float32Array.from({length:65536},()=>rng())
function at(x,y,count){
  return grid[(((x%count)+count)%count)*256+((y%count)+count)%count]
}
function noise(x,y,n){
  const i=Math.floor(x*n),j=Math.floor(y*n)
  const dx=x*n-i,dy=y*n-j
  const u=dx*dx*(3-2*dx),v=dy*dy*(3-2*dy)
  return mix(mix(at(i,j,n),at(i+1,j,n),u),mix(at(i,j+1,n),at(i+1,j+1,n),u),v)
}
function split(x,y,n){
  const X=x*n,Y=y*n
  let a=99,b=99,id=0
  for(let i=Math.floor(X)-1;i<=Math.floor(X)+1;i++){
    for(let j=Math.floor(Y)-1;j<=Math.floor(Y)+1;j++){
      const u=at(i,j,n),v=at(i+3,j+5,n)
      const d=(i+.11+.78*u-X)**2+(j+.11+.78*v-Y)**2
      if(d<a){b=a;a=d;id=u}else if(d<b)b=d
    }
  }
  return [Math.sqrt(a),Math.sqrt(b)-Math.sqrt(a),id]
}
const count=side*side
const h=new Float32Array(count),frost=new Float32Array(count),chips=new Float32Array(count)
for(let k=0;k<count;k++){
  const x=(k%side)/side,y=Math.floor(k/side)/side
  let u=x+.075*noise(x,y,4),v=y+.073*noise(y,x,5)
  for(let f=8;f<=128;f*=2){
    u+=(noise(x,y,f)-.5)*.194/f
    v+=(noise(y,x,f)-.5)*.194/f
  }
  const [cell,d,a]=split(u,v,8)
  const [dot,g,b]=split(u*2+v,u-v*2,11)
  const [lump,j,c]=split(u,v,53)
  const grit=noise(u,v,204)
  let rough=0,ridge=0
  for(let i=0;i<6;i++){
    const p=noise(u,v,6*2**i)
    rough+=(p-.5)*.67**i
    ridge+=(.21-Math.abs(.49-p))*.74**i
  }
  const sand=noise(u,v,61)
  const cut=Math.exp(-d*29),line=Math.exp(-g*13)
  const dust=Math.max(0,rough+.2*grit)
  h[k]=.34*rough+.41*ridge-.22*cut-.125*line+.25*a+.11*b+.095*c-.115*cell-.034*dot-.028*lump+.11*grit+.038*sand
  frost[k]=clamp(.48+.36*rough+.47*ridge-.25*cut-.09*line+.22*(a-.5)+.14*(b-.5)+.17*(grit-.5),0,1)
  chips[k]=clamp(cut*(1-.75*dust)+line*.6*noise(v,u,9)+Math.exp(-j*13)*.3,0,1)
}
const data=Buffer.alloc(count*4+side)
function height(x,y){return h[((x+side)%side)+side*((y+side)%side)]}
for(let i=0;i<count;i++){
  const x=i%side,y=Math.floor(i/side)
  const du=height(x-1,y)-height(x+1,y),dv=height(x,y-1)-height(x,y+1)
  const length=Math.hypot(du,dv,.235)
  const offset=4*i+1+y
  data[offset]=Math.round(31.5*(1+du/length))*4
  data[offset+1]=Math.round(31.5*(1+dv/length))*4
  data[offset+2]=Math.round(63*frost[i])*4
  data[offset+3]=128+Math.round(31*chips[i])*4
}
function int(x){const a=Buffer.alloc(4);a.writeUInt32BE(x);return a}
function chunk(name,bytes){
  const full=Buffer.concat([Buffer.from(name),bytes])
  return Buffer.concat([int(bytes.length),full,int(crc32(full))])
}
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR',Buffer.concat([int(side),int(side),Buffer.from([8,6,0,0,0])])),
  chunk('IDAT',deflateSync(data,{level:9})),chunk('IEND',Buffer.alloc(0))])
await writeFile('src/run/frost.png',png)
