import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import worker,{validate} from '../analytics/worker.mjs'
import catalog from '../src/catalogue.json' with {type:'json'}

const host='https://interastra.online'
function post(row,options={}){
  const body=JSON.stringify(row)
  const request=new Request(host+'/_metrics/event',{method:'POST',body,headers:{
    origin:host,'content-type':'application/json','content-length':String(body.length),'sec-fetch-site':'same-origin',
    'user-agent':'Mozilla/5.0 (iPhone) Mobile Safari/605.1.15','cf-connecting-ip':'192.0.2.1',...options}})
  request.cf={country:'AE'}
  return request
}
const bind=out=>({EVENTS:{writeDataPoint(point){out.push(point)}},RATE:{limit(){return {success:true}}}})

test('Only fixed event shapes and published worlds are accepted',()=>{
  for(const world of catalog)assert(validate(['world',world.id]))
  for(const row of [['arrival','Moon','first'],['arrival','Other system','repeat'],['usage','solar',60000,1800],['ready','preview',50],['page','creator','GitHub']])assert(validate(row))
  for(const row of [null,{},[],['__proto__',''],[{},'home'],['page','home','secret.example'],['page','play','Search','id'],
    ['usage','solar',100,501],['usage','solar',-1,9],['ready','preview',Infinity],['creator','private path'],['world','my-world'],['arrival','my planet'],['failure','Error at URL']])assert(!validate(row))
})
test('The collector stores coarse categories and keeps test traffic separate',async()=>{
  const out=[]
  for(const headers of [{},{'x-interastra-check':'1'}])assert.equal((await worker.fetch(post(['page','play','Search'],headers),bind(out))).status,204)
  assert.deepEqual(out[0],{indexes:['page'],blobs:['page','play','Mobile','live','AE','Search','Safari','iOS'],doubles:[0,0,0]})
  assert.equal(out[1].blobs[3],'check')
  assert.equal((await worker.fetch(post(['usage','solar',10000,300]),bind(out))).status,204)
  assert.deepEqual(out[2].doubles,[10000,300,0])
  assert.deepEqual(out[2].blobs.slice(4),['','','',''])
  await worker.fetch(post(['usage','solar',800,23],{'user-agent':'Browser InterastraQA/1'}),bind(out))
  assert.equal(out[3].blobs[3],'check')
  await worker.fetch(post(['arrival','Moon','first']),bind(out))
  assert.deepEqual(out[4].doubles,[0,0,1])
})
test('Opt out, cross-site, malformed, oversized and throttled requests never write',async()=>{
  const out=[],env=bind(out)
  for(const [headers,status] of [[{dnt:'1'},204],[{'sec-gpc':'1'},204],[{origin:'null'},403],[{'sec-fetch-site':'cross-site'},403],[{'content-length':'2048'},400],[{'content-type':'text/plain'},400]]){
    assert.equal((await worker.fetch(post(['cockpit','new'],headers),env)).status,status)
  }
  assert.equal((await worker.fetch(post(['arrival','secret']),env)).status,400)
  env.RATE.limit=()=>({success:false})
  assert.equal((await worker.fetch(post(['cockpit','new']),env)).status,429)
  assert.equal(out.length,0)
})
test('Report access requires a current signature covering the selected stream',async()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const calls=[]
  const env={VERIFY:publicKey.export({format:'jwk'}),REPORTS:{query(q){calls.push(q);return {data:[]}}}}
  const read=(authorization,origin='null')=>worker.fetch(new Request(host+'/_metrics/report',{headers:{origin,authorization}}),env)
  function signed(time){
    const msg='Report '+time+'.live'
    return msg+'.'+sign('sha256',Buffer.from(msg),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')
  }
  const token=signed(Date.now())
  assert.equal((await read('',host)).status,403)
  for(const invalid of ['',signed(Date.now()-100000),token.replace('live','check'),token.replace('live','unexpected')])assert.equal((await read(invalid)).status,401)
  assert.equal(calls.length,0)
  const res=await read(token)
  assert.equal(res.status,200)
  assert.match(res.headers.get('cache-control'),/no-store/)
  assert.equal(calls[0].params.mode,'live')
  assert.match(calls[0].query,/events\.analyticsEngine\.interastra_events/)
})
test('Private signing material is excluded from the dashboard template',async()=>{
  const template=await readFile(new URL('../analytics/dashboard.html',import.meta.url),'utf8')
  assert.match(template,/const key=\/\*PRIVATE_KEY\*\/null/)
  assert.doesNotMatch(template,/BEGIN PRIVATE KEY|<script src=/)
})
