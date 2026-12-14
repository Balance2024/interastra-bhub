import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {flightMiddleware} from '../verification/local.mjs'

async function call(handle,{url='/_flight/time',method='POST',host='localhost:5173',origin='http://'+host,remoteAddress='::1',size=2}={}){
  const request=Object.assign(Readable.from(Buffer.from('{}')),{
    url,method,socket:{remoteAddress,localPort:5173},
    headers:{host,origin,'content-type':'application/json','content-length':String(size),
      'sec-fetch-site':'same-origin',cookie:'private','cf-connecting-ip':'untrusted'}
  })
  const result={headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v},end(body){this.body=body}}
  await handle(request,result,()=>{result.passed=true})
  return result
}

test('Vite maps same-origin loopback routes to a local Worker with a per-server key',async()=>{
  const keys=[]
  const load=async()=>({default:{async fetch(req,env){
    keys.push(env.FLIGHT_SECRET)
    assert.equal(req.url,'https://interastra.online/_flight/time')
    assert.equal(req.headers.get('origin'),'https://interastra.online')
    assert.equal(req.headers.get('cookie'),null)
    assert.equal(req.headers.get('cf-connecting-ip'),'::1')
    assert.equal(await req.text(),'{}')
    return Response.json({now:20})
  }}})
  const first=flightMiddleware(load)
  for(const [handler,host] of [[first,'localhost:5173'],[first,'[::1]:5173'],[flightMiddleware(load),'127.0.0.1:5173']]){
    const result=await call(handler,{host})
    assert.equal(result.statusCode,200)
    assert.equal(result.headers['cache-control'],'no-store')
    assert.deepEqual(JSON.parse(result.body),{now:20})
  }
  assert.match(keys[0],/^[a-f0-9]{64}$/)
  assert.equal(keys[0],keys[1])
  assert.notEqual(keys[1],keys[2])
})

test('Vite leaves the game alone and rejects remote or malformed requests before loading the Worker',async()=>{
  let loads=0
  const handle=flightMiddleware(()=>{loads++})
  assert.equal((await call(handle,{url:'/play/'})).passed,true)
  for(const [options,status] of [
    [{method:'GET'},405],[{remoteAddress:'192.0.2.1'},403],[{origin:'http://localhost:4000'},403],
    [{host:'example.org:5173'},403],[{host:'127.0.0.1:5000'},403],[{url:'/_flight/../play'},404],
    [{url:'/_flight/time?x=1'},404],[{size:4097},413],[{size:3},400]
  ])assert.equal((await call(handle,options)).statusCode,status)
  assert.equal(loads,0)
})
