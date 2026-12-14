import test from 'node:test'
import assert from 'node:assert/strict'
import {rayTable,traceRay,impactAt,rayColumns,rayRows,critical,raySweep,farRay} from '../src/universe/bending.ts'
import {schwarzschild,shadowAngle,light} from '../src/universe/physics.ts'

const near=(actual,exact,error=1e-8)=>assert.ok(Math.abs(actual-exact)<=error,actual+' versus '+exact)

// Independent quadrature of the first integral. Factor at the turning
// point U, then u = U (1 - s²) cancels the integrable singularity.
function quadrature(b,n=4096){
  let lo=0,hi=2/3
  for(let i=0;i<64;i++){
    const u=.5*(lo+hi)
    if(u*u*(1-u)<1/(b*b))lo=u
    else hi=u
  }
  let sum=0
  for(let i=0;i<n;i++){
    const z=1-((i+.5)/n)**2
    sum+=1/Math.sqrt(1+z-lo*(1+z+z*z))
  }
  return 4*sum/n-Math.PI
}

test('Static shadow, photon sphere and ISCO refer to distinct radii',()=>{
  const h=schwarzschild(132712440041.27942)
  near(h.horizon,2*132712440041.27942/light**2)
  near(h.horizon,2.95325,.0001)
  near(h.photonSphere/h.horizon,1.5)
  near(h.isco/h.horizon,3)
  near(h.shadow/h.horizon,Math.sqrt(27/4))
  near(shadowAngle(h.horizon,h.photonSphere),Math.PI/2,3e-8)
  for(const factor of [20,22,120,8192,1e7]){
    const a=shadowAngle(h.horizon,h.horizon*factor)
    assert.ok(a>Math.asin(1/factor))
    near(Math.sin(a)*factor/Math.sqrt(1-1/factor),critical)
  }
})

test('Rays that cross the horizon stay captured. Escaping rays agree with independent quadrature',()=>{
  for(const b of [.01,.2,1.31,2,2.5,critical-1e-4])assert.equal(traceRay(b),null)
  for(const b of [2.6,2.62,2.8,3,5,7,10,15,20,32,64,100,128])
    near(traceRay(b),quadrature(b),2e-6)
  assert.ok(traceRay(2.6)>2*Math.PI)
  near(traceRay(128),2/128+15*Math.PI/16/128**2,6e-6)
})

test('Packed optical table preserves turning points, multiple intersections and deflections',()=>{
  const data=rayTable()
  assert.equal(data.length,2*rayColumns*(rayRows+2))
  const read=(col,row)=>{
    const i=(col+row*rayColumns)*2
    return (data[i]*256+data[i+1])/65535
  }
  for(let j=1;j<rayColumns;j++)assert.ok(impactAt(j)>impactAt(j-1))
  for(let j=0;j<rayColumns/2;j+=8){
    assert.equal(read(j,0),0)
    for(let k=2;k<=rayRows;k+=3)assert.ok(read(j,k)>=read(j,k-1))
  }
  for(let j=550;j<rayColumns;j+=43)near((raySweep-Math.PI)*read(j,0)**2,quadrature(impactAt(j)),.00015)
  for(const b of [2.615,2.7,3,5,11,19,25,32,63,75,120]){
    const x=rayColumns*(.5+.5*Math.cbrt((b-critical)/(farRay-critical)))-.5
    const j=Math.floor(x),r=x-j,interp=k=>read(j,k)*(1-r)+read(j+1,k)*r
    near(interp(0)**2*(raySweep-Math.PI),quadrature(b),.0015)
    traceRay(b,(k,u)=>{if(u>.01)near(interp(k+1),u,.00065)})
  }
})


test('Inward gas column angles meet disk edges or stop at a turning point',()=>{
  function incoming(b,r){
    if(b>=r/Math.sqrt(1-1/r))return .5*(Math.PI+quadrature(b))
    const n=8192
    let angle=0
    for(let k=0;k<n;k++){
      const s=(k+.5)/n,u=(1-s*s)/r
      angle+=2*s/Math.sqrt(1-b*b*u*u*(1-u))
    }
    return angle*b/(n*r)
  }
  for(const [innerRs,outerRs] of [[3,8.6],[42,100]]){
    const data=rayTable({innerRs,outerRs})
    assert.equal(data.length,2*rayColumns*(rayRows+4))
    const angle=(i,offset)=>{
      const n=2*(i+(rayRows+offset)*rayColumns)
      return (data[n]*256+data[n+1])*Math.PI/65535
    }
    for(let i=0;i<rayColumns;i++){
      const b=impactAt(i),entry=angle(i,2),exit=angle(i,3)
      assert.ok(entry<=exit&&exit>0&&exit<Math.PI)
      if(b>=outerRs/Math.sqrt(1-1/outerRs))assert.equal(entry,exit)
      near(entry,incoming(b,outerRs),.0006)
      near(exit,incoming(b,innerRs),.0006)
    }
  }
})
