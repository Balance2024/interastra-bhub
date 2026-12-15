// Exercise the phone preview lifecycle on loopback. Nothing listens on Wi-Fi.
import {chromium} from 'playwright'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
const dir='../artifacts/saturn-run/'+(process.argv[2]||'phone')
await mkdir(dir,{recursive:true})
const child=spawn(process.execPath,['tools/run/phone.mjs','--test-local'],{stdio:['ignore','pipe','inherit']})
const opened=await Promise.race([once(child.stdout,'data'),once(child,'exit')])
assert.ok(String(opened[0]).includes('127.0.0.1:4644'))
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
try{
  const page=await browser.newPage({viewport:{width:950,height:880}})
  await page.goto('http://127.0.0.1:4644/')
  page.on('response',r=>{if(r.status()>=400)console.error(r.request().method(),r.status())})
  await page.click('button')
  await page.waitForLoadState()
  if(!await page.locator('code').count())console.log((await page.locator('body').innerText()).slice(0,200))
  await page.waitForSelector('code',{timeout:35000})
  const url=await page.textContent('code')
  assert.ok(url.startsWith('http://127.0.0.1:4645/'))
  await page.waitForSelector('img',{timeout:5000})
  await page.screenshot({path:dir+'/pair.png'})
  const report={}
  const phone=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true})
  const requests=[],errors=[]
  phone.on('response',r=>requests.push([r.status(),r.url().slice(url.length)]))
  phone.on('pageerror',e=>errors.push(e.message))
  await phone.goto(url)
  await phone.waitForSelector('body[data-state="title"]',{timeout:7000})
  await phone.tap('#start');await phone.waitForTimeout(2110)
  await phone.screenshot({path:dir+'/linked.jpg',scale:'css'})
  assert.ok(requests.every(([status])=>status===200))
  assert.deepEqual(errors,[])
  for(const resource of ['/','/play/','/saturn-run/',url+'play/',url+'maps/hyg41.bin']){
    const res=await fetch(new URL(resource,url))
    assert.equal(res.status,404)
  }
  await page.click('button')
  await page.waitForSelector('code',{state:'hidden'})
  await assert.rejects(fetch(url))
  report.loaded=requests
  report.stopped=true
  console.log(report)
  await writeFile(dir+'/report.json',JSON.stringify(report,null,2))
}finally{
  await browser.close()
  child.kill()
}
