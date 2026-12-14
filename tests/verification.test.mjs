import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate} from 'node:timers/promises'
import worker from '../verification/worker.mjs'
import {Flight,light} from '../src/flight.ts'
import {FlightClock,RouteTimer} from '../src/flightTiming.ts'
import {epoch} from '../src/universe/physics.ts'

const origin='https://interastra.online'
const env={RATE:{limit:()=>({success:true})},FLIGHT_SECRET:'a'.repeat(64)}
const initial=Date.UTC(2026,11,14,8,30)
const time=initial/1000-epoch
const flight=new Flight(time)
const input={start:time,weatherT:time,body:1,from:flight.anchor,limit:light,level:'low',pass:'earthrise'}
function call(path,data,bindings=env,headers={}){
  const body=JSON.stringify(data)
  return worker.fetch(new Request(origin+'/_flight/'+path,{method:'POST',body,
    headers:{origin,'content-type':'application/json','content-length':String(Buffer.byteLength(body)),...headers}
  }),bindings)
}
async function read(path,data){
  const res=await call(path,data)
  assert.equal(res.status,200,path)
  assert.match(res.headers.get('Cache-Control'),/no-store/)
  return res.json()
}

test('Departure signs an independent plan. Only a mature ticket can yield an idempotent arrival receipt',async t=>{
  let now=initial+2000
  t.mock.method(Date,'now',()=>now)
  const plan=flight.plan(1,light,'low','earthrise')
  assert.deepEqual(await read('time',{}),{now})
  const {ticket,issued,due,destination,id}=await read('depart',input)
  assert.deepEqual(destination,plan.destination)
  assert.equal(issued,now)
  assert.equal(due,now+Math.ceil(plan.total*1000))
  assert.notEqual((await read('depart',input)).id,id)
  now=due-1
  const early=await read('arrive',{ticket})
  assert.equal(early.receipt,undefined)
  assert.equal(early.due,due)
  assert.equal((await call('verify',{receipt:ticket})).status,403)
  now=due
  const {receipt}=await read('arrive',{ticket})
  assert.ok(receipt)
  now+=86400000
  assert.equal((await read('arrive',{ticket})).receipt,receipt)
  const verified=await read('verify',{receipt})
  assert.equal(verified.id,id)
  assert.equal(verified.due,due)
  assert.deepEqual(verified.from,input.from)
  assert.deepEqual(verified.destination,plan.destination)
  assert.equal((await call('arrive',{ticket:receipt})).status,403)
  for(const invalid of [ticket.slice(0,-5)+'ABCDE',ticket+'.extra',ticket.replace('flight1','arrival1'),'flight1.q.invalid',null]){
    assert.equal((await call('arrive',{ticket:invalid})).status,403)
  }
  assert.equal((await call('verify',{receipt},{...env,FLIGHT_SECRET:'b'.repeat(64)})).status,403)
  assert.equal((await call('arrive',{ticket,due:0})).status,400)
})

test('Timing requests reject unsafe shapes, unsupported speeds, forged durations, cross-origin traffic and missing bindings',async t=>{
  t.mock.method(Date,'now',()=>initial)
  for(const patch of [{from:null},{from:{...input.from,body:-1}},{from:{...input.from,radial:[1,1,1]}},
    {from:{...input.from,radius:1}},{from:{...input.from,extra:'data'}},{weatherT:time+1},
    {body:100},{body:'1'},{level:'nearly'},{pass:'other'},{limit:light+1},{limit:1},
    {start:time+11},{start:time-11,weatherT:time-12,from:{...input.from,start:time-12}},
    {due:0},{duration:1},{now:initial},{body:0,level:'standard',pass:undefined}]){
    assert.equal((await call('depart',{...input,...patch})).status,422,JSON.stringify(patch))
  }
  for(const [headers,status] of [[{origin:'null'},403],[{'sec-fetch-site':'cross-site'},403],
    [{'content-length':5000},400],[{'content-length':5},400],[{'content-type':'text/plain'},400],[{'content-encoding':'gzip'},400]]){
    assert.equal((await call('time',{},env,headers)).status,status)
  }
  assert.equal((await call('time',{},{})).status,503)
  assert.equal((await call('depart',input,{...env,RATE:{limit:()=>({success:false})}})).status,429)
  assert.equal((await call('time?test=1',{})).status,404)
  assert.equal((await call('bogus',{})).status,404)
  assert.equal((await worker.fetch(new Request(origin+'/_flight/time'),env)).status,405)
})

test('Height changes and different speed ceilings use the actual duration of each course',async t=>{
  t.mock.method(Date,'now',()=>initial)
  for(const [body,level,limit] of [[0,'high',light],[1,'standard',light*.001],[5,'high',light*.5],[7,'low',light]]){
    const plan=flight.plan(body,limit,level)
    assert(plan.valid)
    const response=await read('depart',{...input,body,level,limit,pass:undefined})
    assert.deepEqual(response.destination,plan.destination)
    assert.equal(response.due-response.issued,Math.ceil(plan.total*1000))
  }
})

test('Clock ignores wall changes and retries server catch-up after a suspended, offline wake',async t=>{
  let wall=initial,mono=0,now=initial,error=false,calls=0
  t.mock.method(Date,'now',()=>wall)
  t.mock.method(performance,'now',()=>mono)
  const clock=new FlightClock(true,async()=>{calls++;if(error)throw Error();return {now}})
  await clock.sync()
  wall+=21600000;mono+=8;now+=8
  assert.equal(clock.now(),initial+8)
  clock.checkSleep()
  await setImmediate()
  assert.equal(clock.now(),initial+8)
  now+=3600000;wall+=3600000;mono+=31000;error=true
  clock.checkSleep()
  await setImmediate()
  assert.equal(clock.now(),initial+31008)
  error=false
  clock.checkSleep()
  assert.equal(calls,3)
  mono+=31000
  clock.checkSleep()
  await setImmediate()
  assert.equal(clock.now(),now)
  assert.equal(calls,4)
})

test('Only a matching orbit can show verified status, including after sleep and offline reload',async t=>{
  let now=initial,mono=0
  t.mock.method(Date,'now',()=>now)
  t.mock.method(performance,'now',()=>mono)
  const clock=new FlightClock(true,read)
  await clock.sync()
  const f=new Flight(time),from=f.anchor
  assert(f.engage(f.plan(7,light)))
  let changed=Promise.withResolvers()
  const timer=new RouteTimer(clock,f,()=>changed.resolve())
  await timer.depart(from)
  const saved=structuredClone(timer.save)
  assert(saved.ticket)
  changed=Promise.withResolvers()
  timer.restore({...saved,due:0,receipt:'arrival1.a.'+'a'.repeat(43)})
  assert.notEqual(timer.status,'Travel time verified')
  await changed.promise
  assert.equal(timer.save.due,saved.due)
  assert.equal(timer.save.receipt,undefined)
  // The laptop sleeps through a long journey, performance.now barely moves.
  now=saved.due+1000
  mono+=500
  await clock.sync()
  f.step((clock.now()-initial)/1000)
  assert.equal(f.anchor.body,7)
  changed=Promise.withResolvers()
  timer.poll()
  await changed.promise
  assert.equal(timer.status,'Travel time verified')
  const verified=structuredClone(timer.save)
  const blocked=new FlightClock(true,async()=>{throw Error('offline')})
  blocked.useSavedTime(f.t)
  const unavailable=new RouteTimer(blocked,f,()=>{})
  unavailable.restore(verified)
  await setImmediate()
  assert.equal(unavailable.save.receipt,verified.receipt)
  assert.notEqual(unavailable.status,'Travel time verified')
  const other=new Flight(time)
  changed=Promise.withResolvers()
  const different=new RouteTimer(clock,other,()=>changed.resolve())
  different.restore(verified)
  await changed.promise
  assert.equal(different.save,undefined)
})

test('Late responses cannot reclaim manual control or a replacement trip. Local play needs no service',async()=>{
  const f=new Flight(time),from=f.anchor
  const pending=Promise.withResolvers()
  const clock=new FlightClock(true,()=>pending.promise)
  clock.observe(initial)
  const timer=new RouteTimer(clock,f,()=>assert.fail('Unexpected state change'))
  assert(f.engage(f.plan(1,light)))
  const result=timer.depart(from)
  timer.clear()
  f.takeOver()
  pending.resolve({})
  await result
  assert.equal(timer.save,undefined)
  assert.equal(timer.status,'')
  const local=new FlightClock(false,()=>assert.fail('Private world contacted the server'))
  await local.sync()
  const untimed=new RouteTimer(local,f,()=>assert.fail())
  assert(f.engage(f.plan(1,light)))
  await untimed.depart(from)
  assert.equal(untimed.save,undefined)
  assert.equal(untimed.status,'')
})
