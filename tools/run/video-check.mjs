// Decode a saved replay separately, including both audio channels.
import {chromium} from 'playwright'
import {resolve,basename} from 'node:path'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
const folder='../artifacts/saturn-run/'
const dir=folder+(process.env.RUN_REPORT_DIR||'survival')+'/video'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch()
try{
  for(const relative of process.argv.slice(2)){
    const name=basename(relative)
    const path=resolve(folder,relative,'Saturn Run.mp4')
    const page=await browser.newPage({viewport:{width:960,height:600}})
    await page.setContent('<style>body{margin:0;background:black}video{width:100vw;height:100vh;object-fit:contain}input{display:none}</style><input type=file><video muted playsinline></video>')
    await page.setInputFiles('input',path)
    const data=await page.evaluate(async()=>{
      const f=document.querySelector('input').files[0]
      const video=document.querySelector('video')
      video.src=URL.createObjectURL(f)
      const sound=await new OfflineAudioContext(2,48000,48000).decodeAudioData(await f.arrayBuffer())
      const rms=[]
      for(let c=0;c<sound.numberOfChannels;c++){
        const samples=sound.getChannelData(c)
        rms.push(Math.sqrt(samples.reduce((v,x)=>v+x*x,0)/samples.length))
      }
      await video.play()
      return {seconds:video.duration,width:video.videoWidth,height:video.videoHeight,bytes:f.size,rms,audio:sound.duration}
    })
    await page.waitForFunction(()=>document.querySelector('video').currentTime>2.2)
    await page.screenshot({path:dir+'/'+name+'.jpg',type:'jpeg',quality:93})
    await page.waitForFunction(()=>document.querySelector('video').ended,null,{timeout:14000})
    data.end=await page.evaluate(()=>document.querySelector('video').currentTime)
    console.log(name,data)
    await writeFile(dir+'/'+name+'.json',JSON.stringify(data,null,2))
    assert.ok(data.end>5&&data.audio>5&&data.rms.length===2&&data.rms.every(v=>v>.001))
    await page.close()
  }
}finally{await browser.close()}
