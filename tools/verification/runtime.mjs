// Optional local integration check, with a separate Miniflare install.
// Run from the web checkout. All writes and requests stay local.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {Flight,light} from '../../src/flight.ts'
const {Miniflare,convertV4MiniflareOptions}=createRequire(new URL('../../.flight-worker/runtime/package.json',import.meta.url))('miniflare')
const mf=new Miniflare(convertV4MiniflareOptions({
  compatibilityDate:'2026-12-01',modules:true,scriptPath:resolve('.flight-worker/worker.mjs'),
  host:'127.0.0.1',port:0,bindings:{FLIGHT_SECRET:randomBytes(32).toString('hex')},
  ratelimits:{RATE:{namespace_id:'945028',simple:{limit:60,period:60}}}
}))
const origin='https://interastra.online'
async function call(path,data){
  const response=await mf.dispatchFetch(origin+'/_flight/'+path,{
    method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(data)})
  assert.equal(response.status,200,path+' · '+response.status)
  return response.json()
}
try{
  const {now}=await call('time',{})
  assert(Math.abs(Date.now()-now)<2500)
  const f=new Flight()
  const limit=light,level='low'
  for(const body of [1,5,7,9,0]){
    const p=f.plan(body,limit,level)
    assert(p.valid)
    const timed=await call('depart',{from:f.anchor,body,level,limit,start:f.t,weatherT:f.weatherT})
    assert.equal(timed.due-timed.issued,Math.ceil(p.total*1000))
    const pending=await call('arrive',{ticket:timed.ticket})
    assert(!pending.receipt)
    console.log('Matched body',body,'duration',p.total.toFixed(3),'seconds. Early receipt withheld.')
    if(body===0){
      await new Promise(r=>setTimeout(r,timed.due-Date.now()+80))
      const arrived=await call('arrive',{ticket:timed.ticket})
      assert(arrived.receipt)
      const evidence=await call('verify',{receipt:arrived.receipt})
      assert.equal(evidence.id,timed.id)
      console.log('Receipt verified after the real wait.',evidence.now-evidence.issued,'ms')
    }
  }
}finally{await mf.dispose()}
