import {mix,random,ramp,type RGB} from './parameters.ts'

// A magnetic region has two opposite footpoints. Use the same sampled
// centres and separation for the baked photosphere and the 3-D loop arcs.
export function magneticRegions(seed:number){
  const rng=random(seed^0xf142be87)
  const start=rng()*Math.PI*2
  const count=7+Math.floor(5*rng())
  return Array.from({length:count},(_,i)=>{
    const phi=start+2.39996323*i+1.36*rng()
    const lat=(.073+.533*rng())*(rng()>.5?1:-1)
    const pitch=.81*(rng()-.5)+lat*.42
    const x=Math.cos(phi),z=-Math.sin(phi),y=Math.sin(lat)
    const r=Math.cos(lat),a=Math.cos(pitch),b=Math.sin(pitch)
    const n:[number,number,number]=[r*x,y,r*z]
    const e:[number,number,number]=[z*a-x*y*b,r*b,-x*a-z*y*b]
    const width=.023+rng()*.052
    const height=(.021+width*(.66+1.04*rng()))*(i%3===0?1:.27+.08*(i%3))
    const bend=(rng()-.5)*.69
    const radius=.006+.018*rng()
    const spots=[-1,1].map(sign=>{
      const d=sign*width,k=1/Math.sqrt(1+d*d)
      return {x:(n[0]+d*e[0])*k,y:(n[1]+d*e[1])*k,z:(n[2]+d*e[2])*k,
        radius:radius*(sign>0 ? .36+.42*rng():1)}
    })
    const across:[number,number,number]=[n[1]*e[2]-n[2]*e[1],n[2]*e[0]-n[0]*e[2],n[0]*e[1]-n[1]*e[0]]
    return {n,e,across,width,height,bend,spots}
  })
}

// A resolved star is seen through a filter. These three display-referred
// colours are shared by the chart, pilot's dial and photospheric shader.
// The bolometric irradiance and direct illumination are independent.
export function filteredSpectrum(color:RGB){
  const bias=color[0]-color[2]
  const red=ramp(.08,.53,bias),gold=ramp(-.044,.197,bias),blue=ramp(.006,.34,-bias)
  const tint=(cool:RGB,warm:RGB,white:RGB,hot:RGB):RGB=>white.map((c,k)=>
    mix(mix(c,mix(warm[k],cool[k],red),gold),hot[k],blue)) as RGB
  return {
    lane:tint([.37,.027,.004],[.49,.115,.006],[.29,.246,.19],[.049,.117,.372]),
    granule:tint([1.,.221,.021],[1.,.514,.105],[.952,.824,.638],[.31,.59,.994]),
    hot:tint([1.17,.75,.36],[1.11,.961,.683],[1.06,1.03,.995],[.921,.989,1.145])
  }
}
