import test from 'node:test'
import assert from 'node:assert/strict'
import {Run,Course,locate,clearance,extent,warning,forecast,sightRange,fullSizeRange,step,daySeed,survivalTime,freshPose,sector} from '../src/run/course.ts'
import {advance,launchSpeed,speedLimit,thrust,skimDuration} from '../src/run/motion.ts'
import {envelope,chip,shape,variety,spin,basis} from '../src/run/bodies.ts'
import {fragmentMeshes} from '../src/run/fragmentMesh.ts'
import {drag,keyboard,steeringRate} from '../src/run/steering.ts'
import {encode,decode,pace,FlightTape} from '../src/run/recorder.ts'
import {Replay} from '../src/run/replay.ts'
import {route} from '../tools/run/routes.mjs'

const seed=20261215
const straight={x:0,y:0}
const approx=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<tolerance,a+' differs from '+b)
function opening(aim=straight,day=seed){
  const run=new Run(day)
  while(!run.crashed&&run.pose.s<808)run.tick(run.pose.s<390?straight:aim)
  return run
}
test('Saturn Run changes courses at UTC midnight regardless of local time',()=>{
  assert.equal(daySeed(new Date('2026-12-16T03:59:59+04:00')),seed)
  assert.equal(daySeed(new Date('2026-12-16T04:00:00+04:00')),seed+1)
  assert.deepEqual(new Course(seed).ice,new Course(seed).ice)
  assert.notDeepEqual(new Course(seed).ice,new Course(seed+1).ice)
})
test('World cells repeat across long travel, negative coordinates and replay seeks',()=>{
  const a=new Course(seed),b=new Course(seed),origin=[...a.ice]
  for(let s=0;s<80000;s+=225){
    a.extend({x:-s*.81,y:s*.64,s})
    assert.ok(a.ice.length<2200&&a.nearby.length<250)
  }
  const end={x:-64711,y:51201,s:80000}
  a.extend(end);b.extend(end)
  assert.deepEqual(a.ice,b.ice)
  assert.ok(a.ice.some(b=>b.s>80600))
  a.extend({x:0,y:0,s:0})
  assert.deepEqual(a.ice,origin)
  assert.deepEqual([0,2401,5100,8900,11100,12000].map(sector),[0,1,2,3,4,0])
})
test('No seam drops a nearby moving rock from collision checks',()=>{
  const course=new Course(seed)
  for(const x of [-1152,-128,128,384,1280])for(const y of [-384,128,384])for(const s of [767,2560,12288]){
    const before={x:x-.1,y:y-.1,s:s-.1}
    course.extend(before)
    const close=course.ice.filter(b=>Math.abs(b.x-x)<110&&Math.abs(b.y-y)<110&&Math.abs(b.s-s)<85)
    assert.ok(close.length>0)
    course.extend({x:x+.1,y:y+.1,s:s+.1})
    for(const b of close)assert.ok(course.nearby.includes(b))
  }
})
test('The field mixes sizes, narrow splinters, thick blocks and different fracture profiles',()=>{
  const course=new Course(seed)
  const rocks=[]
  for(let s=0;s<12288;s+=512){
    course.extend({s,x:-s*.57,y:s*.2})
    rocks.push(...course.ice.filter(b=>b.s>=s&&b.s<s+512))
  }
  assert.equal(new Set(rocks.map(b=>shape(b.key).id)).size,variety)
  const ratio=rocks.map(({key})=>{
    const {x,y,z}=shape(key)
    return Math.max(x,y,z)/Math.min(x,y,z)
  })
  assert.ok(ratio.filter(d=>d>2.4).length>rocks.length*.12)
  assert.ok(ratio.filter(d=>d<1.3).length>rocks.length*.12)
  assert.ok(rocks.filter(b=>b.r<12).length>rocks.length*.25)
  assert.ok(rocks.filter(b=>b.r>37).length>rocks.length*.065)
  assert.ok(rocks.every(b=>extent(b)<=86.001))
})
test('A rotating slab clears the hull edge-on and warns before the broad side strikes',()=>{
  const b={x:26,y:0,s:90,r:25,key:17,dx:0,dy:0,ds:0,rate:0,epoch:0}
  for(const t of [3,24]){
    const p={...freshPose(),t}
    const glint=warning(p,b)
    const run=new Run(seed)
    run.pose.t=t
    run.course.nearby=[b]
    for(let i=0;i<200&&!run.crashed;i++)run.tick(straight)
    assert.equal(run.crashed,t===24)
    if(t===3){assert.equal(glint,0);assert.equal(run.skims,0)}
    else{
      assert.ok(glint>.85)
      assert.ok(clearance(run.pose,run.contact)<0)
    }
  }
})
test('The render atlas uses the collision envelope at all five mesh resolutions',()=>{
  const {atlas,geometry,rows}=fragmentMeshes()
  const points=geometry[0].attributes.position
  assert.deepEqual(geometry.map(g=>g.index.count/3),[20,80,320,1280,5120])
  const data=atlas.image.data
  for(let id=0;id<variety;id++){
    for(let i=0;i<points.count;i+=11){
      const x=points.getX(i),y=points.getY(i),z=points.getZ(i)
      const k=4*(atlas.image.width*rows*id+i)
      const h=envelope(id,x,y,z)
      approx(data[k+3],h+chip(id,x,y,z),1e-6)
      assert.ok(data[k+3]>0&&data[k+3]<=1.23)
      assert.ok(data[k]*x+data[k+1]*y+data[k+2]*z>0)
    }
  }
  for(let lod=1;lod<geometry.length;lod++){
    const {edgeA,edgeB}=geometry[lod].attributes
    const previous=new Set(geometry[lod-1].index.array)
    for(const vertex of new Set(geometry[lod].index.array)){
      if(previous.has(vertex)){assert.equal(edgeA.getW(vertex),-1);continue}
      assert.ok(previous.has(edgeA.getW(vertex))&&previous.has(edgeB.getW(vertex)))
    }
  }
  atlas.dispose()
  for(const g of geometry)g.dispose()
})
test('Tumbling preserves the three principal axes and repeats exactly during a replay',()=>{
  for(const key of [0,16,191,495391,787123]){
    const q=spin(basis(),key,28.73)
    assert.deepEqual(spin(basis(),key,28.73),q)
    assert.notDeepEqual(spin(basis(),key,31),q)
    for(const i of ['x','y','z'])for(const j of ['x','y','z']){
      approx(q[i+'x']*q[j+'x']+q[i+'y']*q[j+'y']+q[i+'z']*q[j+'z'],i===j?1:0)
    }
  }
})
test('Each ice trajectory is independent, repeatable and shared by physics and replay',()=>{
  const rocks=new Course(seed).ice
  const deltas=[]
  for(const b of rocks){
    const copy={...b},a=locate(b,3),c=locate(b,4)
    deltas.push(c.x-a.x)
    assert.deepEqual(locate(b,3),a)
    assert.deepEqual(b,copy)
  }
  assert.ok(Math.min(...deltas)<-4&&Math.max(...deltas)>4)
  const run=opening()
  assert.ok(run.crashed&&run.pose.t>6.7&&run.pose.t<7.1)
  const b=run.course.ice.find(b=>b.key===run.contact.key)
  for(const field of ['x','y','s'])approx(locate(b,run.pose.t)[field],run.contact[field])
  assert.ok(clearance(run.pose,run.contact)<0)
  assert.ok(clearance(run.pose,locate(b,run.pose.t-2))>0)
})
test('Forward speed builds gradually and a chain of skims cannot stack or snap the throttle',()=>{
  const p=freshPose()
  assert.equal(p.speed,84)
  for(let i=1;i<=180/step;i++){
    const last=p.speed
    advance(p)
    assert.ok(p.speed>=last&&p.speed-last<2*step)
    assert.equal(thrust(p),0)
    if(i===20/step)assert.ok(p.speed>112&&p.speed<120)
    if(i===60/step)assert.ok(p.speed>165&&p.speed<180)
  }
  assert.ok(p.speed>215&&p.speed<=218)
  for(let i=0;i<6/step;i++){
    if(i<3/step&&i%48===0)p.boost=skimDuration
    const last=p.speed
    advance(p)
    assert.ok(Math.abs(p.speed-last)<110*step)
    assert.ok(p.speed<=speedLimit)
    if(i===2/step)assert.ok(thrust(p)>.94)
  }
  assert.equal(thrust(p),0)
})

test('A moving obstacle warns before the nose arrives, including during a skim',()=>{
  for(const boost of [0,skimDuration]){
    const p=freshPose()
    for(let i=0;i<90/step;i++)advance(p)
    p.t=90;p.boost=boost
    const wall={key:5,r:52,s:p.s+470,x:0,y:0,ds:4,dx:42,dy:12,epoch:p.t+2,rate:.63}
    const predicted=forecast(p)
    assert.ok(warning(p,wall,predicted)<.5)
    let amber
    for(let tick=1;tick<predicted.length;tick++){
      advance(p);p.t+=step
      approx(p.s,predicted[tick])
      if(warning(p,wall)>=.5)amber??=p.t
      if(clearance(p,locate(wall,p.t))<0)break
    }
    assert.ok(clearance(p,locate(wall,p.t))<0)
    assert.ok(p.t-amber>1.55&&p.t-amber<1.8)
  }
})

test('The first amber cue leaves time to recognise it and dodge with any arrow',()=>{
  for(const key of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']){
    const run=new Run(seed),p=run.pose,target={...straight},keys=new Set([key])
    const rock=run.course.ice.find(b=>b.s===649)
    let amber
    while(!run.crashed&&p.s<808){
      if(amber===undefined&&warning(p,rock)>=.5)amber=p.t
      // Allow a full second to react, then steer for just over half a second.
      if(amber!==undefined&&p.t-amber>=1&&p.t-amber<1.55)keyboard(keys,target,step,p.speed)
      run.tick(target)
    }
    assert.ok(amber>5&&amber<5.4)
    assert.ok(!run.crashed)
  }
})

test('New forward cells are loaded beyond the visible field even under boost',()=>{
  assert.ok(fullSizeRange/speedLimit>2.5)
  const course=new Course(seed)
  for(let s=256;s<18000;s+=256){
    course.extend({x:0,y:0,s:s-.01})
    const loaded=new Set(course.ice)
    course.extend({x:0,y:0,s})
    for(const b of course.ice){
      if(!loaded.has(b))assert.ok(b.s-Math.abs(b.ds)>s+sightRange)
    }
  }
})

test('The opening can be flown left, right, over or under without any target',()=>{
  for(const day of [seed,seed+1])for(const aim of [{x:-43,y:0},{x:43,y:0},{x:0,y:39},{x:0,y:-39}]){
    const run=opening(aim,day)
    assert.equal(run.crashed,false)
    assert.equal(run.skims,0)
    assert.ok(run.pose.s>=808)
  }
})
test('Independent test pilots find different paths across every sector',()=>{
  for(const day of [seed,seed+1,seed+2]){
    const paths=[{margin:15,horizon:2},{margin:21,horizon:1.55},{margin:14,side:-1},{margin:19},{margin:16,side:-1}]
      .map(options=>route(day,12000,options)).filter(result=>!result.run.crashed)
    assert.ok(paths.length>=2)
    assert.notDeepEqual(paths[0].turns,paths[1].turns)
    for(const {run} of paths){
      assert.ok(run.pose.s>=12000&&run.topSpeed<=speedLimit)
      assert.ok(run.course.ice.length<2200)
    }
  }
})
test('Near misses give one boost per moving fragment after clearing its tail',()=>{
  const skim=opening({x:0,y:24}),clear=opening({x:0,y:39})
  assert.equal(skim.crashed,false)
  assert.equal(skim.skims,1)
  assert.ok(skim.pose.speed>clear.pose.speed+7&&skim.pose.speed<clear.pose.speed*1.12)
  assert.ok(skim.pose.boost>0)
  assert.ok(skim.pose.t<clear.pose.t)
})
test('An impact ends the run once and preserves contact and score',()=>{
  const r=opening(),p={...r.pose},rock={...r.contact}
  for(let i=0;i<400;i++)assert.equal(r.tick({x:4400,y:8500}),undefined)
  assert.deepEqual(r.pose,p)
  assert.deepEqual(r.contact,rock)
})
test('Aircraft controls keep climbing, diving and strafing until released',()=>{
  for(const key of ['KeyS','ArrowDown','ArrowUp','KeyW']){
    const p={...straight}
    keyboard(new Set([key,'KeyD']),p,step,launchSpeed)
    assert.ok(p.x>0)
    assert.equal(p.y>0,key==='KeyS'||key==='ArrowDown')
    approx(Math.hypot(p.x,p.y),steeringRate(launchSpeed)*step)
  }
  for(const key of ['KeyD','KeyA','KeyS','KeyW']){
    const run=new Run(seed),p={...straight},keys=new Set([key])
    while(!run.crashed&&run.pose.t<50){
      keyboard(keys,p,step,run.pose.speed)
      run.tick(p)
      assert.ok(Math.hypot(run.pose.vx,run.pose.vy)<=188.01)
    }
    assert.ok(Math.hypot(run.pose.x,run.pose.y)>200)
    assert.ok(run.crashed&&clearance(run.pose,run.contact)<0)
  }
  assert.equal(keyboard(new Set(['ArrowDown','KeyW']),{...straight},1,launchSpeed),false)
})
test('Held mouse and touch drags sustain travel across multiple cells',()=>{
  for(const [w,h,touch] of [[1440,900,false],[390,844,true],[844,390,true]]){
    const target={...straight},start={x:w*.74,y:h*.69}
    const stick=drag(w,h,touch,start,true)
    stick.move(start.x-186,start.y,target)
    const run=new Run(seed)
    while(!run.crashed&&run.pose.t<14){
      stick.tick(target,step,run.pose.speed)
      run.tick(target)
    }
    assert.ok(!run.crashed&&run.pose.x< -1050)
    const previous=target.x
    stick.move(start.x+38,start.y,target)
    stick.tick(target,step,run.pose.speed)
    assert.ok(target.x>previous)
  }
})
test('A drag starting near a bezel can steer at full speed and then level out',()=>{
  for(const [x,y,dx,dy] of [[24,500,-20,0],[372,300,15,0],[200,810,0,28],[21,21,-18,-18]]){
    const target={...straight},stick=drag(390,844,true,{x,y},true)
    stick.move(x+dx,y+dy,target)
    stick.tick(target,1,launchSpeed)
    approx(Math.hypot(target.x,target.y),steeringRate(launchSpeed))
    approx(target.x*dy+target.y*dx,0)
    const last={...target}
    stick.move(x,y,target)
    stick.tick(target,1,launchSpeed)
    assert.deepEqual(target,last)
  }
})
test('Hard turns at launch have room across different daily fields',()=>{
  for(let day=seed;day<seed+12;day++){
    for(const x of ['KeyA','KeyD',null])for(const y of ['KeyS','KeyW',null]){
      if(!x&&!y)continue
      const keys=new Set([x,y].filter(Boolean)),run=new Run(day),target={...straight}
      for(let i=0;i<4/step;i++){
        keyboard(keys,target,step,run.pose.speed)
        run.tick(target)
      }
      assert.equal(run.crashed,false)
      assert.ok(Math.hypot(run.pose.x,run.pose.y)>300)
    }
  }
})
test('A mouse at the edge can keep moving with no physical cursor travel',()=>{
  const target={...straight}
  const move=drag(1280,800,false,{x:50,y:290},false)
  move.move(0,290,target)
  for(let i=0;i<550;i++)move.tick(target,step,140)
  assert.ok(target.x< -440)
  move.move(25,290,target)
  const stop=target.x
  move.tick(target,2,140)
  approx(target.x,stop)
})
test('Survival time uses completed ticks, including minute and hour boundaries',()=>{
  assert.equal(survivalTime(0),'0:00.00')
  assert.equal(survivalTime(59.999),'0:59.99')
  assert.equal(survivalTime(60-step),'0:59.99')
  assert.equal(survivalTime(60),'1:00.00')
  assert.equal(survivalTime(3601.021),'1:00:01.02')
})
test('A small fragment cannot grant a skim twice while falling behind',()=>{
  const run=new Run(seed)
  // Place the tip of this rotating chip just beyond the starboard nacelle.
  const rock={x:20,y:0,s:35,r:10,key:0,dx:0,dy:0,ds:0,epoch:0,rate:1}
  run.course.nearby=[rock]
  for(let i=0;i<99;i++)run.tick(straight)
  assert.equal(run.crashed,false)
  assert.equal(run.skims,1)
})
test('The replay ring buffer wraps and interpolates the final five seconds',()=>{
  const tape=new FlightTape(),p=freshPose()
  for(let i=0;i<=2700;i++){
    p.t=i*step;p.s=p.t*230;p.vx=i;p.rush=i/2700;p.pan=-p.rush
    tape.record(p)
  }
  assert.equal(tape.duration,5)
  assert.equal(tape.points.length,338)
  for(const t of [0,.004,.997,2.5,4.997,5]){
    const frame=tape.sample(t)
    approx(frame.t,p.t-5+t)
    approx(frame.s,frame.t*230)
    approx(frame.pan,-frame.rush)
  }
  assert.deepEqual(tape.sample(5.8),p)
  assert.deepEqual(tape.sample(-1),tape.sample(0))
})
test('Ghost compression handles negative coordinates and long runs, and rejects corrupt data',()=>{
  const points=Array.from({length:26999},(_,i)=>({x:-i*8.545,y:i*6.606,s:i*16.098}))
  const data={seed,seconds:1800,points}
  const stored=encode(data)
  const saved=decode(stored,seed)
  assert.ok(saved)
  for(let i=0;i<points.length;i++){
    approx(saved.points[i].x,points[i].x,.051)
    approx(saved.points[i].y,points[i].y,.051)
    approx(saved.points[i].s,points[i].s,.0051)
  }
  approx(pace(saved,1/30).x,points[1].x/2,.05)
  assert.equal(pace(saved,1801),undefined)
  assert.equal(decode(stored,seed+1),undefined)
  for(const raw of ['broken','[]',JSON.stringify([seed,3,'abc']),encode({...data,points:[{x:145,y:0,s:1}]}),encode({...data,points:[...points].reverse()})])
    assert.equal(decode(raw,seed),undefined)
})
test('Replay repeats the impact once, without advancing the run or requiring a video encoder',async()=>{
  const r=new Run(seed),tape=new FlightTape(),events=[],heard=[]
  tape.record(r.pose)
  while(!r.crashed&&r.pose.t<12){
    const event=r.tick(straight)
    if(event)events.push({t:r.pose.t,event,chain:r.chain})
    tape.record(r.pose)
  }
  const final={...r.pose},audio={drive(){},cue(event){heard.push(event)}}
  const replay=new Replay(tape,events,{},audio,false)
  let frames=0
  while(!replay.paint()&&frames++<500)replay.advance(1/60,audio)
  assert.deepEqual(heard,['crash'])
  assert.deepEqual(replay.pose,final)
  assert.deepEqual(r.pose,final)
  assert.ok(frames>360&&frames<440)
  assert.equal(await replay.close(true),undefined)
})
