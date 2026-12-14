import {clamp,mix,ramp,random} from './parameters.ts'

// Microstructure atlas. Each body rotates, stretches and phase-shifts these
// fields differently. Terrain and ice use overlapping Cartesian projections,
// gas uses an equatorial flow chart and the polar regions use a planar cap.
function landforms(width:number,atlas:Uint8Array){
  const rng=random(173861)
  const rnd=Float32Array.from({length:512*512},()=>2*rng()-1)
  function plane(x:number,y:number,n:number){
    const xx=x*n,yy=y*n,i=Math.floor(xx),j=Math.floor(yy)
    const u=ramp(0,1,xx-i),v=ramp(0,1,yy-j)
    const a=i&(n-1),b=(i+1)&(n-1),c=(j&(n-1))*512,d=((j+1)&(n-1))*512
    return mix(mix(rnd[c+a],rnd[c+b],u),mix(rnd[d+a],rnd[d+b],u),v)
  }
  const crater=new Float32Array(width*width)
  for(let i=0;i<width*26;i++){
    const r=width*.111/Math.sqrt(1+i*.68)*(.55+.75*rng())
    const x=rng()*width,y=rng()*width,w=1.52*r+1
    const strength=.66+.34*rng()
    const h=Math.min(.37,2.27*r/width+.36*Math.sqrt(r/width))
    for(let j=Math.floor(y-w);j<=y+w;j++)
      for(let k=Math.floor(x-w);k<=x+w;k++){
        const s=Math.sqrt((j-y)**2+(k-x)**2)/r
        if(s>=1.52)continue
        const slot=(k&(width-1))+(j&(width-1))*width
        const hole=1-ramp(.41,1,s),rim=1-ramp(.978,1.52,s)
        const peak=(1-ramp(.014,.185,s))*ramp(.011,.047,r/width)
        // A small impact cuts into a pre-existing basin. Do not bring its
        // floor back to zero when a fresh crater lands on it.
        const previous=crater[slot]
        const slump=hole*strength*Math.max(-.18*h,Math.min(.18*h,previous))
        const step=.069*ramp(.51,.7,s)*(1-ramp(.7,.77,s))
        crater[slot]=previous-slump+h*strength*(.43*peak-hole+step+.42*rim*rim*ramp(.8,1,s))
      }
  }
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){
    const i=x+y*width,u=(x+.5)/width,v=(y+.5)/width
    const a=plane(u,v,4),b=plane(u+.15,v+.55,8)
    const e=u+.042*b+.009*plane(u,v,16)
    const n=v+.049*a+.008*plane(v,u,32)
    let freq=4,amp=.39,weight=1,h=0,dust=0
    for(let o=0;o<8;o++){
      // A diagonal sample breaks up the stretched axis at high frequency.
      // Integer shifts in u and v still land on a periodic lattice point.
      const s=.791*plane(e,n,freq)+.377*plane(v+u+.317,v-u+.419,freq)
      const ridge=(1-Math.abs(s))**2
      h+=amp*ridge*weight
      weight=mix(.16,1,ramp(.02,.51,ridge))
      dust+=s*amp
      amp*=.677;freq*=2
    }
    atlas[4*i]=Math.round(clamp(h+.055+.117*dust)*255)
    atlas[4*i+1]=Math.round(clamp(128/255+crater[i]+.012*dust+.016*(h-.29))*255)
  }
}

// Advect two periodic dyes through a vortex field. Bilinearly sampling
// *positions* at each step would make the longitudinal wrap discontinuous.
// Instead, evaluate the smooth velocity and trace each parcel continuously.
function ribbons(n:number,atlas:Uint8Array){
  const rng=random(7823619),length=n*n
  const dx=new Float32Array(length),dy=dx.slice(),ink=dx.slice(),mist=dx.slice()
  const slot=(x:number,y:number)=>(x&(n-1))+n*(y&(n-1))
  const interp=(arr:Float32Array,x:number,y:number)=>{
    const i=Math.floor(x),j=Math.floor(y)
    const f=x-i,g=y-j
    return mix(mix(arr[slot(i,j)],arr[slot(i+1,j)],f),mix(arr[slot(i,j+1)],arr[slot(i+1,j+1)],f),g)
  }
  for(let i=0;i<length;i++){
    const angle=2*Math.PI*Math.floor(i/n)/n
    ink[i]=.49+.224*Math.sin(17*angle)+.107*Math.sin(46*angle)+.15*Math.cos(94*angle)+.11*(rng()-.5)
    mist[i]=.5+.12*Math.cos(71*angle+3.17)+.14*Math.sin(179*angle)+.18*Math.cos(9*angle)+.27*(rng()-.5)
    dx[i]=(.0049*Math.sin(9*angle)+.0027*Math.sin(18*angle))*n
  }
  for(let i=0;i<1400;i++){
    const x=rng()*n,y=rng()*n,radius=n*(.12+.09*rng())/Math.sqrt(1+.79*i)
    const peak=(rng()>.5?1:-1)*(.13+.51*rng()),reach=radius+1
    for(let v=Math.floor(y-reach);v<y+reach;v++)for(let u=Math.floor(x-reach);u<x+reach;u++){
      const i=slot(u,v),a=u-x,b=v-y,d2=(a*a+b*b)/(radius*radius)
      if(d2>=1)continue
      const strength=peak*(1-d2)**3
      dx[i]+=strength*b;dy[i]-=strength*a
    }
  }
  for(let i=0;i<length;i++){
    let x=i%n,y=Math.floor(i/n)
    for(let s=0;s<16;s++){
      const u=x+.5*interp(dx,x,y),v=y+.5*interp(dy,x,y)
      x+=interp(dx,u,v)
      y+=interp(dy,u,v)
    }
    atlas[4*i+2]=Math.round(255*clamp(interp(ink,x,y)))
    atlas[4*i+3]=Math.round(255*clamp(interp(mist,x,y)))
  }
}

// Central differences in the two scalar channels. Baking these once avoids
// screen-quad derivative artifacts on the closest legal observation passes.
// Mipmapping preserves the mean (signed) slope as the feature becomes small.
export function gradients({width:n,data}:{width:number,data:Uint8Array}){
  const slopes=new Uint8Array(data.length)
  const index=(x:number,y:number)=>4*((x&(n-1))+n*(y&(n-1)))
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const offset=index(x,y)
    const left=index(x-1,y),right=index(x+1,y),top=index(x,y+1),bottom=index(x,y-1)
    for(let k=0;k<2;k++){
      const weight=k===0?1.55:3.15
      slopes[offset+2*k]=Math.round(255*clamp(128/255+weight*(data[right+k]-data[left+k])/255))
      slopes[offset+2*k+1]=Math.round(255*clamp(128/255+weight*(data[top+k]-data[bottom+k])/255))
    }
  }
  return {width:n,data:slopes}
}

export function detail(width=1024){
  const data=new Uint8Array(width*width*4)
  landforms(width,data)
  ribbons(width,data)
  return {width,data}
}

// Mipmapped periodic volume shared across ground, cloud and stellar passes.
// The scalar channels have independent spectra, from wisps to fine grain.
export function volume(width=96){
  const rng=random(358981)
  const data=new Uint8Array(width**3*4)
  const fields=[6,12,24,48,96].map(size=>{
    const values=Float32Array.from({length:size**3},()=>rng()-.5)
    const a=Int32Array.from({length:width},(_,i)=>Math.floor(i*size/width))
    const b=a.map(i=>(i+1)%size)
    const t=Float32Array.from(a,(v,i)=>ramp(0,1,i*size/width-v))
    return (x:number,y:number,z:number)=>{
      const x0=a[x],x1=b[x],y0=a[y]*size,y1=b[y]*size,z0=a[z]*size*size,z1=b[z]*size*size
      const u=t[x],v=t[y]
      const row=(i:number)=>mix(values[x0+i],values[x1+i],u)
      return mix(mix(row(y0+z0),row(y1+z0),v),mix(row(y0+z1),row(y1+z1),v),t[z])
    }
  })
  for(let i=0;i<width**3;i++){
    const x=i%width,y=Math.floor(i/width)%width,z=Math.floor(i/(width*width))
    const a=fields[0](x,y,z),b=fields[1](x,y,z),c=fields[2](z,x,y)
    const d=fields[3](x,y,z),e=fields[4](x,y,z)
    data[i*4]=Math.round(clamp(.5+.8*a+.4*b+.21*c+.116*d+.057*e)*255)
    data[i*4+1]=Math.round(clamp(.5+.81*b+.48*c+.22*d+.13*e)*255)
    data[i*4+2]=Math.round(clamp(.5+.831*c+.37*d+.163*e)*255)
    data[i*4+3]=Math.round(clamp(.5+.474*d+.64*e)*255)
  }
  return {width,data}
}
