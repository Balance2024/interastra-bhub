import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import {readPackage} from '../src/packages/archive.ts'
import entries from '../src/catalogue.json' with {type:'json'}

const get=name=>readFile(new URL('../public/'+name,import.meta.url))
const hash=data=>createHash('sha256').update(data).digest('hex')

test('The gallery contains exactly one entry per packaged world and uses local paths',async()=>{
  assert.equal(new Set(entries.map(w=>w.id)).size,entries.length)
  assert.deepEqual((await readdir(new URL('../public/worlds/',import.meta.url))).sort(),entries.map(w=>w.file).sort())
  for(const w of entries){
    assert.match(w.id,/^[a-z][a-z0-9-]{0,39}$/)
    assert.equal(w.file,w.id+'-'+w.version+'.interastra')
    assert.equal((await get('views/'+w.id+'.jpg')).readUInt16BE(),0xffd8)
  }
})
for(const item of entries)test('Installable gallery revision · '+item.name,async()=>{
  const bytes=await get('worlds/'+item.file)
  assert.equal(bytes.length,item.bytes)
  assert.equal(hash(bytes),item.archiveSha256)
  const {world,digest}=await readPackage(new Blob([bytes]))
  assert.equal(world.id,item.id)
  assert.equal(world.name,item.name)
  assert.equal(world.version,item.version)
  assert.equal(world.creator,item.by)
  assert.equal(world.classification,item.mode)
  assert.equal(world.bodies.length,item.bodies)
  assert.equal(digest,item.digest)
})
test('Reject an incomplete package',async()=>{
  const data=await get('worlds/'+entries[0].file)
  await assert.rejects(readPackage(new Blob([data.subarray(0,data.length-16)])))
})
test('Creator downloads match the release checksums',async()=>{
  const sums=(await get('downloads/ARCHIVES.sha256')).toString().trim().split(/\r?\n/)
  assert.equal(sums.length,5)
  for(const line of sums){
    const [digest,name]=line.split(/\s+/)
    assert.match(name,/^interastra-creator[-.\w]+\.zip$/)
    assert.equal(hash(await get('downloads/'+name)),digest)
  }
})
