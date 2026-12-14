import {clamp,random} from './parameters.ts'
import type {Raster} from './bake.ts'

// A periodic high-frequency terrain study, shared by wet solids. Guide
// short trails down the existing relief, carrying a small amount of the
// eroded material to shallower slopes. This provides local detail only.
// Broad watersheds, coastlines and sea level still come from the sphere.
export function drainage(base:Raster){
  const n=base.width>>1,area=n*n,mask=n-1,rng=random(3227394)
  const height=new Float32Array(area),runoff=new Float32Array(area)
  const at=(x:number,y:number)=>(x&mask)+n*(y&mask)
  const cell=(x:number,y:number)=>{
    const i=8*((x&mask)+base.width*(y&mask)),k=i+4*base.width
    return (base.data[i]+base.data[i+4]+base.data[k]+base.data[k+4])/1020
  }
  // Distinct projections keep the broad folds of the base tile from
  // funnelling most of the runoff down the same rows and columns.
  const a=Math.floor(n*.367),b=Math.floor(n*.179)
  for(let j=0;j<area;j++){
    const x=j&mask,y=Math.floor(j/n)
    height[j]=.73*cell(x+a,y+b)+.48*cell(y-a,b-x)
  }
  // Remove the fine stone texture before tracing the flow. Small pits
  // otherwise trap most water where it lands instead of feeding a basin.
  const smooth=new Float32Array(area)
  for(const spacing of [1,1,2]){
    for(let i=0;i<area;i++){
      const x=i&mask,y=Math.floor(i/n)
      smooth[i]=.5*height[i]+.25*(height[at(x+spacing,y)]+height[at(x-spacing,y)])
    }
    for(let i=0;i<area;i++){
      const x=i&mask,y=Math.floor(i/n)
      height[i]=.5*smooth[i]+.25*(smooth[at(x,y+spacing)]+smooth[at(x,y-spacing)])
    }
  }
  // Work in texels. Interpolate the slope of each cell and keep a little
  // momentum so a channel can cross a shallow saddle without a grid bias.
  for(let j=0;j<area*.41;j++){
    let x=rng()*n,y=rng()*n,vx=0,vy=0,sediment=0
    for(let pass=0;pass<55;pass++){
      const u=Math.floor(x),v=Math.floor(y),a=x-u,b=y-v
      const i=at(u,v),s=at(u+1,v),t=at(u,v+1),z=at(u+1,v+1)
      const dx=(height[i]-height[s])*(1-b)+(height[t]-height[z])*b
      const dy=(height[i]-height[t])*(1-a)+(height[s]-height[z])*a
      vx=.012*vx+dx;vy=.012*vy+dy
      const speed=Math.sqrt(vx*vx+vy*vy)
      if(speed<.00004)break
      vx/=speed;vy/=speed
      const drop=vx*dx+vy*dy,water=1-pass/55
      const capacity=.29*water*Math.min(.061,Math.max(0,drop))
      const flux=(capacity-sediment)*(capacity>sediment ? .37:.51)
      const amount=(1+.31*pass)*water
      const w=(1-a)*(1-b),e=a*(1-b),f=(1-a)*b,g=a*b
      height[i]-=flux*w;height[s]-=flux*e;height[t]-=flux*f;height[z]-=flux*g
      runoff[i]+=amount*w;runoff[s]+=amount*e;runoff[t]+=amount*f;runoff[z]+=amount*g
      sediment+=flux
      if(drop<-.003&&pass>3)break
      x+=vx*.86;y+=vy*.86
    }
  }
  const data=new Uint8Array(area*4)
  for(let j=0;j<area;j++){
    const x=j&mask,y=Math.floor(j/n)
    const a=height[at(x-1,y)],b=height[at(x+1,y)]
    const c=height[at(x,y-1)],d=height[at(x,y+1)]
    const banks=height[at(x-3,y)]+height[at(x+3,y)]+height[at(x,y-3)]+height[at(x,y+3)]
    const rise=height[j]-.125*(a+b+c+d+banks)
    data[4*j]=Math.round(255*clamp(.5+8.14*rise))
    data[4*j+1]=Math.round(255*runoff[j]/(runoff[j]+143))
    data[4*j+2]=Math.round(255*clamp(128/255+4.21*(b-a)))
    data[4*j+3]=Math.round(255*clamp(128/255+4.21*(d-c)))
  }
  return {width:n,data}
}
