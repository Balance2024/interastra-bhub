import test from 'node:test'
import assert from 'node:assert/strict'
import {raster,FrameBudget,modes,quality,cloudBudget,weatherDetail,exteriorWeather} from '../src/resolution.ts'
test('Raster sizing respects device density, edge limits and the instrument floor',()=>{
  assert.equal(quality({}),'auto')
  assert.deepEqual(raster('auto',0,1440,900,2),{width:1517,height:948,samples:10})
  assert.deepEqual(raster('standard',0,1440,900,2),{width:1440,height:900,samples:10})
  assert.deepEqual(raster('fine',0,1440,900,1),{width:2160,height:1350,samples:10})
  for(const m of modes)for(const [w,h] of [[0,0],[1366,768],[1920,1080],[5120,2880],[8192,1300]]){
    let last=Infinity
    for(let i=0;i<=7;i++){
      const r=raster(m,i,w,h,2,4096)
      assert.ok(r.width>0&&r.height>0&&r.width<=4096&&r.height<=4096)
      assert.ok(r.width*r.height<=4096*2304)
      assert.ok(r.width<=last)
      last=r.width
      if(m==='auto'){assert.ok(r.width*r.height<=1600*900);if(w===1366)assert.ok(r.width>=768)}
    }
  }
})
test('Storm detail never increases while the automatic profile is trying to recover',()=>{
  for(const [width,height] of [[1440,900],[2560,1440],[2880,1800],[3840,2160]]){
    let previous=12
    for(let tier=0;tier<=7;tier++){
      const r=raster('auto',tier,width,height,1),detail=weatherDetail('auto',tier,r.width*r.height)
      assert.ok(r.samples+detail<=24&&detail<=previous)
      if(width===3840||tier>0)assert.equal(detail,0)
      previous=detail
    }
    assert.equal(weatherDetail('fine',0,width*height),12)
    assert.equal(weatherDetail('economy',0,width*height),0)
  }
})
test('Exterior weather preserves the flight deck grid, quality overrides and adaptive reductions',()=>{
  assert.deepEqual(exteriorWeather('auto',1920*1080,12,12),{steps:12,extra:12})
  assert.deepEqual(exteriorWeather('auto',2560*1440,12,12),{steps:12,extra:4})
  assert.deepEqual(exteriorWeather('auto',3840*2160,12,0),{steps:10,extra:0})
  assert.deepEqual(exteriorWeather('auto',2560*1440,9,0),{steps:9,extra:0})
  for(const mode of ['standard','fine','economy'])for(const count of [0,6,12]){
    assert.deepEqual(exteriorWeather(mode,3840*2160,12,count),{steps:12,extra:count})
  }
})
test('Sustained slow frames reduce cost and sustained headroom restores detail',()=>{
  let t=0
  const budget=new FrameBudget()
  const sample=(n,dt,hide=false)=>{for(let i=0;i<n;i++)budget.observe(t+=dt,hide)}
  budget.reset(t)
  sample(600,16.67);sample(2,230);sample(5,33.33);sample(300,33.33,true)
  assert.equal(budget.tier,0)
  // Stop on the actual transition instead of relying on a particular phase
  // relationship between the synthetic rAF clock and the sample window.
  const change=(dt,maxSeconds,scene=0)=>{
    const start=t
    while(t-start<maxSeconds*1000)if(budget.observe(t+=dt,false,scene))return (t-start)/1000
    throw Error('No change within '+maxSeconds+' s')
  }
  assert.ok(change(40,6)>3)
  assert.equal(budget.tier,1)
  change(40,6)
  assert.equal(budget.tier,2)
  assert.ok(change(16.66,55)>43)
  assert.equal(budget.tier,1)
  change(40,6)
  assert.equal(budget.tier,2)
  sample(12000,16.66)
  assert.equal(budget.tier,2)
  change(16.66,18,1)
  assert.equal(budget.tier,1)
  change(16.66,18,1)
  assert.equal(budget.tier,0)
})

test('Alternating frame intervals around display refresh can recover a full-resolution scene',()=>{
  function run(pattern){
    const b=new FrameBudget()
    let t=0
    b.reset(t)
    for(let n=0;n<155;n++)b.observe(t+=40,false,0)
    assert.equal(b.tier,1)
    for(let n=0;n<1250;n++)b.observe(t+=pattern[n%pattern.length],false,16)
    return b.tier
  }
  assert.equal(run([33,33,34,33,33,34]),0)
  assert.equal(run([38,29,33,35,31,34]),0)
  assert.equal(run([49,29,30,29,29,30]),1)
  assert.equal(run([36,35,35,35]),1)
})

test('Auto and Economy request a separate cloud grid',()=>{
  let previous=Infinity
  assert.equal(cloudBudget('auto',0),663552)
  for(let tier=1;tier<=8;tier++){
    assert.equal(cloudBudget('fine',tier),0)
    assert.equal(cloudBudget('standard',tier),0)
    const area=cloudBudget('auto',tier)
    assert.ok(area>0&&area<=previous&&area<1920*1080)
    previous=area
  }
  assert.equal(cloudBudget('auto',8),cloudBudget('auto',7))
  assert.ok(cloudBudget('economy',0)>=previous)
  assert.ok(cloudBudget('economy',0)<=cloudBudget('auto',4))
})
