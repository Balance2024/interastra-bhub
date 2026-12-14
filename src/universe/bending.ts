// Static Schwarzschild observer. Lengths here are dimensionless multiples
// of Rs = 2 GM/c². The optical approximation is independent of flight.
export const critical=1.5*Math.sqrt(3)
export const farRay=128
export const rayColumns=1024
export const rayRows=960
export const raySweep=4*Math.PI
const step=raySweep/rayRows

// Give the region near the asymptote many more samples. Mirror this small
// change of coordinates in the compositor. Half a texel either side of
// bcrit is a separate half of the table (capture / escape).
export function impactAt(column:number){
  const q=2*(column+.5)/rayColumns-1
  return critical+(q<0?critical:farRay-critical)*q**3
}

// From infinity to the horizon or back to infinity. The first integral
// is (du/dφ)² = 1/b² - u²(1-u), u=Rs/r. Using the second derivative lets
// RK4 pass through a periapsis without a root solver or a sign switch.
// Return the excess angle for an escaped ray (saturate at three pi).
export function traceRay(impact:number,sample?:(row:number,u:number)=>void){
  let u=0,v=1/impact
  const accel=(x:number)=>x*(1.5*x-1)
  sample?.(0,0)
  for(let j=1;j<=rayRows;j++){
    const a=accel(u),v2=v+a*step*.5
    const a2=accel(u+v*step*.5),v3=v+a2*step*.5
    const a3=accel(u+v2*step*.5),v4=v+a3*step
    const a4=accel(u+v3*step)
    const next=u+step/6*(v+2*(v2+v3)+v4)
    v+=step/6*(a+2*(a2+a3)+a4)
    // Preserve the endpoint of a step crossing the horizon. The same
    // step may already have passed the emitting region on axial rays.
    sample?.(j,Math.max(0,next))
    if(next<=0)return (j-1+u/(u-next))*step-Math.PI
    // Clamp captured rays so interpolation cannot invent an outgoing
    // disk intersection across a discontinuous edge.
    if(next>=1){
      if(sample)for(let k=j+1;k<=rayRows;k++)sample(k,1)
      return null
    }
    u=next
  }
  return impact>critical?raySweep-Math.PI:null
}

// Pack 16-bit samples as RG8 so that bilinear interpolation
// works on every WebGL2 device without a float-texture extension. Row 0
// stores bending, 1..N+1 inverse radii. Empty samples mean no crossing.
// A thin luminous layer adds two rows, the incoming angles of the
// outer and inner edges. A ray turning in the disk stops at periapsis.
// An exactly edge-on observer can then see a finite column of gas.
export function rayTable(disk?:{innerRs:number,outerRs:number}){
  const data=new Uint8Array(rayColumns*(rayRows+(disk?4:2))*2)
  const store=(pixel:number,value:number)=>{
    const n=Math.round(value*65535)
    data[pixel*2]=n>>>8
    data[pixel*2+1]=n&255
  }
  for(let i=0;i<rayColumns;i++){
    const impact=impactAt(i)
    let previous=0,entry=0,exit=0
    const alpha=traceRay(impact,(j,u)=>{
      store((j+1)*rayColumns+i,Math.min(1,u))
      if(disk&&u>previous){
        if(!entry&&u>=1/disk.outerRs)entry=(j-1+(1/disk.outerRs-previous)/(u-previous))*step
        if(!exit&&u>=1/disk.innerRs)exit=(j-1+(1/disk.innerRs-previous)/(u-previous))*step
      }
      previous=u
    })
    if(disk){
      const turn=(Math.PI+(alpha??0))*.5
      store((rayRows+2)*rayColumns+i,(entry||turn)/Math.PI)
      store((rayRows+3)*rayColumns+i,(exit||turn)/Math.PI)
    }
    if(alpha!==null)store(i,Math.sqrt(alpha/(raySweep-Math.PI)))
  }
  return data
}
