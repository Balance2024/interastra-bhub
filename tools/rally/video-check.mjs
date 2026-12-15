import {chromium} from 'playwright'
import {writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
const label=process.argv[2]??'film'
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
const browser=await chromium.launch()
try{
  const page=await browser.newPage({viewport:{width:960,height:540}})
  await page.setContent('<style>body{margin:0;background:black}video{width:100vw;height:100vh;object-fit:contain}input{display:none}</style><input type=file><video muted playsinline></video>')
  await page.setInputFiles('input',out+(process.argv[3]==='moonshot'?'Moonshot':process.argv[3]==='circuit'?'Earthlight Circuit':'Earthlight Drop')+'.mp4')
  const report=await page.evaluate(async()=>{
    const video=document.querySelector('video'),file=document.querySelector('input').files[0]
    video.src=URL.createObjectURL(file)
    const sound=await new OfflineAudioContext(2,48000,48000).decodeAudioData(await file.arrayBuffer())
    const levels=[]
    for(let channel=0;channel<sound.numberOfChannels;channel++){
      const data=sound.getChannelData(channel)
      let peak=0,total=0
      for(const v of data){peak=Math.max(Math.abs(v),peak);total+=v*v}
      levels.push({peak,rms:Math.sqrt(total/data.length)})
    }
    await video.play()
    return {duration:video.duration,width:video.videoWidth,height:video.videoHeight,bytes:file.size,levels,audio:sound.duration}
  })
  const moments=process.argv[3]==='moonshot'?[1,3,6,10,13,17.4,18.7,20.55,22.5,26,32,37,43,48,53,55]:report.duration>88?[2,6,11,18,25,33,44,56,62,72,84,95,106,report.duration-2]:report.duration>36?[3,9,20,27,33.71,38,43]:[3,9,14,20.55,22]
  for(const moment of moments){
    await page.waitForFunction(t=>document.querySelector('video').currentTime>t,moment,{timeout:22000})
    await page.screenshot({type:'jpeg',quality:93,path:out+'decoded-'+moment+'.jpg'})
  }
  await page.waitForFunction(()=>document.querySelector('video').ended)
  Object.assign(report,await page.evaluate(()=>{
    const v=document.querySelector('video'),stats=v.getVideoPlaybackQuality()
    return {end:v.currentTime,frames:stats.totalVideoFrames,dropped:stats.droppedVideoFrames}
  }))
  console.log(report)
  await writeFile(out+'video.json',JSON.stringify(report,null,2))
  assert.ok(report.end>21)
  assert.ok(Math.abs(report.audio-report.end)<1)
  assert.ok(report.levels.length===2&&report.levels.every(v=>v.rms>.001))
  assert.ok(report.frames>report.end*23)
}finally{
  await browser.close()
}
