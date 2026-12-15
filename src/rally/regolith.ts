import * as T from 'three'
import {clamp,random,smooth} from './terrain.ts'

// A periodic height sample. Ejecta, pits, shallow bowls and small ridges
// share their occlusion and normals. Filter through the mip chain at speed.
export function regolith(){
  const rng=random(512667),n=512,mask=n-1,size=n*n
  const heights=new Float32Array(size),albedo=new Float32Array(size)
  const idx=(x:number,y:number)=>(x&mask)+(y&mask)*n
  for(let i=0;i<size;i++)albedo[i]=.5
  for(let tile=64;tile>=1;tile/=2){
    const f=n/tile
    const g=Float32Array.from({length:f*f},()=>rng()-.5)
    const grid=(x:number,y:number)=>g[(x&(f-1))+(y&(f-1))*f]
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const u=x/tile,v=y/tile,i=u|0,j=v|0
      const a=smooth(0,1,u-i),b=smooth(0,1,v-j)
      const p=(grid(i,j)*(1-a)+grid(i+1,j)*a)*(1-b)+(grid(i,j+1)*(1-a)+grid(i+1,j+1)*a)*b
      heights[idx(x,y)]+=p*tile**.62*.46
      albedo[idx(x,y)]+=p*.166
    }
  }
  for(let k=0;k<7400;k++){
    const ox=Math.floor(rng()*n),oy=Math.floor(rng()*n)
    const r=.65+Math.pow(rng(),9)*17
    const scale=1+rng()*.43
    const crater=rng()<.48
    const span=Math.ceil(r*1.51)
    const amp=r*(.13+rng()*.3)
    const tint=(rng()-.45)*.44
    for(let j=-span;j<=span;j++)for(let i=-span;i<=span;i++){
      const a=Math.sqrt(i*i+j*j*scale)/r
      if(a>1.5)continue
      const id=idx(ox+i,oy+j)
      const shape=crater?(smooth(.08,1,a)-1+.32*Math.exp(-((a-1)**2)*26)):Math.max(0,1-a)
      heights[id]+=amp*shape
      albedo[id]+=tint*(1-smooth(.2,1.3,a))+shape*.21
    }
  }
  const pixels=new Uint8Array(size*4)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=idx(x,y)
    const l=heights[idx(x-1,y)],r=heights[idx(x+1,y)],t=heights[idx(x,y-1)],b=heights[idx(x,y+1)]
    pixels[4*i]=255*clamp(.5+.34*(l-r))
    pixels[4*i+1]=255*clamp(.5+.34*(t-b))
    pixels[4*i+2]=255*clamp(albedo[i])
    pixels[4*i+3]=255*clamp(.74+(heights[i]-(l+r+t+b)*.25)*.66)
  }
  const tex=new T.DataTexture(pixels,n,n)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.anisotropy=4
  tex.generateMipmaps=tex.needsUpdate=true
  return tex
}
