// Exercise continuous real time, input events, actual GPU presentation cadence
// and the synthesized cockpit mix. All instrumentation stays in a test page.
import {chromium,webkit} from 'playwright'
import {line} from './line.mjs'
import {fieldCount} from '../../src/rally/basin.ts'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
const [label='live',engine='chromium',port=4681,size='1440x900',scenario='ride']=process.argv.slice(2)
const recovery=scenario==='recovery'
const circuit=scenario==='loop'||scenario==='circuit'||recovery
const moonshot=scenario==='moonshot'||scenario==='range'
const captureMovie=scenario==='movie'||scenario==='film'||scenario==='circuit'||scenario==='moonshot'
const title=moonshot?'Moonshot':circuit?'Earthlight Circuit':'Earthlight Drop'
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
const [width,height]=size.split('x').map(Number)
await mkdir(out,{recursive:true})
const apple=engine==='webkit'
const browser=await (apple?webkit:chromium).launch({args:apple?[]:['--use-gl=angle','--use-angle=metal']})
const report={scenario,engine,version:browser.version(),size,errors:[]}
try{
  const page=await browser.newPage({viewport:{width,height},hasTouch:scenario==='touch',isMobile:scenario==='touch',deviceScaleFactor:scenario==='touch'?2:1})
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text())})
  page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())})
  await page.addInitScript(movie=>{
    let measure
    const samples=new Float32Array(2048)
    const native=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(...params){
      const [destination]=params
      if(destination===this.context.destination&&this instanceof DynamicsCompressorNode){
        measure=this.context.createAnalyser()
        native.call(this,measure)
        if(movie){
          const capture=this.context.createMediaStreamDestination()
          native.call(this,capture)
          window.stream=capture.stream
        }
      }
      return native.apply(this,params)
    }
    window.intervals=[]
    let origin,last,prev='',state=''
    function sample(t){
      const next=document.body?.dataset.state
      if(next==='driving'){
        if(!origin)origin=t
        let rms=0
        if(measure){
          measure.getFloatTimeDomainData(samples)
          rms=Math.sqrt(samples.reduce((s,x)=>s+x*x,0)/samples.length)
        }
        const phase=document.getElementById('phase').textContent
        const canvas=document.querySelector('canvas')
        if(last&&state===next)window.intervals.push({ms:t-origin,dt:t-last,rms,phase,w:canvas.width,h:canvas.height})
        last=t
        if(phase!==prev){console.log(phase,t-origin);prev=phase}
      }
      state=next
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  },captureMovie)
  const trial=scenario==='trial'||scenario==='film'||circuit
  const atTime=time=>page.waitForFunction(time=>parseFloat(document.querySelector('#clock').textContent)>=time||document.body.dataset.state==='result',time,{timeout:24000})
  const state=value=>page.locator('body[data-state="'+value+'"]').waitFor({timeout:35000})
  const snap=tag=>page.screenshot({path:out+tag+'.jpg',type:'jpeg',quality:95,scale:'css'})
  await page.goto('http://127.0.0.1:'+port+'/moon-rally/'+(moonshot?'?moonshot':circuit?'':'?sprint'))
  await state('title')
  report.renderer=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  console.log(report)
  await page.waitForTimeout(710)
  await snap('title')
  await page.keyboard.press('m')
  assert.equal(await page.locator('#sound').getAttribute('aria-label'),'Enable sound')
  await page.keyboard.press('m')
  assert.equal(await page.locator('#sound').getAttribute('aria-label'),'Mute sound')
  if(moonshot){
    // Reproduce the same slalom on a real display clock. The simulation
    // receives normal key events and sees the renderer's actual frame times.
    await page.evaluate(paths=>{
      let commands,prev=0,power=false,start
      const key=s=>s<0?'KeyA':'KeyD'
      const send=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
      function play(now){
        if(document.body.dataset.state!=='driving'){
          if(!start)requestAnimationFrame(play)
          return
        }
        if(!commands){
          const field=Number(document.getElementById('note').textContent.match(/\d+/)?.[0])
          if(!field){requestAnimationFrame(play);return}
          commands=paths[field-1]
        }
        start??=now
        while(commands.length&&now-start>=commands[0].time){
          const {steer,boost}=commands.shift()
          if(steer!==prev){
            if(prev)send(key(prev),false)
            if(steer)send(key(steer),true)
            prev=steer
          }
          if(boost!==power){send('Space',boost);power=boost}
        }
        if(commands.length)requestAnimationFrame(play)
      }
      requestAnimationFrame(play)
    },Array.from({length:fieldCount},(_,layout)=>line({layout}).events))
  }
  const start=Date.now()
  if(circuit||moonshot)await page.locator('#start').click()
  else if(trial)await page.keyboard.down('ArrowUp')
  else if(scenario==='touch')await page.tap('#quick')
  else {await page.keyboard.press('j');await page.keyboard.down('w')}
  await state('driving')
  if(captureMovie){
    await page.waitForFunction(()=>document.getElementById('range').textContent!=='')
    await page.evaluate(title=>{
      const mimeType='video/mp4;codecs=avc1.42E01F,mp4a.40.2'
      const source=document.querySelector('canvas')
      const stream=source.captureStream(30)
      for(const track of window.stream.getAudioTracks())stream.addTrack(track.clone())
      const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:Math.max(10500000,Math.round(source.width*source.height*9.6))})
      const blocks=[]
      recorder.ondataavailable=e=>{if(e.data.size)blocks.push(e.data)}
      window.saveMovie=()=>new Promise(resolve=>{
        recorder.onstop=()=>{
          const a=document.createElement('a')
          a.href=URL.createObjectURL(new Blob(blocks,{type:'video/mp4'}));a.download=title+'.mp4'
          document.body.append(a);a.click();resolve()
        }
        recorder.stop()
      })
      recorder.start()
    },title)
  }
  if(scenario==='ride'){
    await page.waitForTimeout(1920)
    await page.keyboard.down('d')
    await page.waitForTimeout(187)
    await page.keyboard.up('d')
  }
  if(circuit){
    // A test-only keyboard driver reads the same diamond the player sees.
    await page.evaluate(()=>{
      let held='KeyD',slide=true,i=0
      const send=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
      // A deliberate right-hand slide on entry, then follow the diamond.
      send(held,true);send('ShiftLeft',true)
      const origin=performance.now()
      const interval=setInterval(()=>{
        if(document.body.dataset.state!=='driving'||document.body.dataset.wreck==='true'){
          clearInterval(interval)
          if(held)send(held,false)
          send('ShiftLeft',false)
          return
        }
        const elapsed=performance.now()-origin
        if(elapsed<795)return
        const cue=document.getElementById('line')
        const direction=cue.hidden?'center':cue.dataset.cue
        const key=direction==='left'?'KeyA':direction==='right'?'KeyD':null
        if(held!==key){
          if(held)send(held,false)
          if(key)send(key,true)
          held=key
        }
        const drift=elapsed>1550&&!cue.hidden&&(i++%16)<13
        if(drift!==slide){send('ShiftLeft',drift);slide=drift}
      },292)
    })
  }else if(trial){
    await atTime(2.01);await page.keyboard.down('ArrowRight')
    await atTime(4.16);await page.keyboard.up('ArrowRight')
    await atTime(7.55);await page.keyboard.down('ArrowLeft')
    await atTime(11.56);await page.keyboard.up('ArrowLeft')
  }
  if(recovery){
    await page.waitForFunction(()=>Number(document.querySelector('#range').textContent)<52)
    await page.keyboard.press('Space')
    await page.waitForFunction(()=>document.querySelector('#turbo').dataset.state==='active')
    await page.waitForTimeout(620)
    await snap('turbo')
  }
  await page.waitForFunction(()=>document.querySelector('#phase').textContent==='Jump distance',null,{timeout:30000})
  report.liftOff=(Date.now()-start)/1000
  await page.keyboard.up(trial?'ArrowUp':'w')
  if(scenario==='ride'){
    await page.waitForTimeout(1400)
    await page.keyboard.down('w');await page.waitForTimeout(200);await page.keyboard.up('w')
    await page.waitForTimeout(2300)
    await page.keyboard.down('s');await page.waitForTimeout(190);await page.keyboard.up('s')
  }
  const touchdown=trial&&!circuit?'To finish':'Touchdown'
  await page.waitForFunction(phase=>document.querySelector('#phase').textContent===phase,touchdown,{timeout:moonshot?55000:24000})
  report.touchdown=(Date.now()-start)/1000
  if(recovery){
    await page.waitForFunction(()=>!document.getElementById('returning').hidden,null,{timeout:2000})
    report.reason=await page.locator('#returnReason').textContent()
    report.jump=Number(await page.locator('#range').textContent())
    assert.equal(report.reason,'Jump too long')
    assert.ok(report.jump>837)
    await snap('long')
    await page.waitForFunction(()=>document.getElementById('returning').hidden)
    report.rejoin=(Date.now()-start)/1000
    await snap('rejoin')
    assert.ok(Math.abs(report.rejoin-report.touchdown-3)<.25)
    assert.equal(await page.locator('#turbo').getAttribute('data-state'),'spent')
  }
  if(trial&&!circuit){
    await page.keyboard.down('ArrowUp')
    await atTime(35.33);await page.keyboard.down('ArrowLeft')
    await atTime(43.37);await page.keyboard.up('ArrowLeft')
    await page.keyboard.up('ArrowUp')
  }
  if(circuit)await page.locator('body[data-state="result"]').waitFor({timeout:132000})
  else await state('result')
  report.complete=(Date.now()-start)/1000
  if(captureMovie){
    await page.waitForTimeout(820)
    const download=page.waitForEvent('download')
    await page.evaluate(()=>window.saveMovie())
    await (await download).saveAs(out+title+'.mp4')
  }
  report.result=await page.locator('#heading').innerText()
  report.score=await page.locator('#stats').innerText()
  await snap('result')
  const series=await page.evaluate(()=>window.intervals)
  const stats=series=>{
    const dt=series.map(x=>x.dt).sort((a,b)=>a-b),n=dt.length
    return {frames:n,fps:1000*n/dt.reduce((s,x)=>s+x,0),p50:dt[Math.floor(n*.5)],p95:dt[Math.floor(n*.95)],max:dt[n-1],slow:dt.filter(x=>x>34).length,
      avgRms:series.reduce((s,x)=>s+x.rms,0)/n,peakRms:Math.max(...series.map(x=>x.rms))}
  }
  report.timing=stats(series)
  report.resolutions=[...new Set(series.map(o=>o.w+' x '+o.h))]
  report.phases=Object.fromEntries([...new Set(series.map(o=>o.phase))].map(phase=>[phase,stats(series.filter(o=>o.phase===phase))]))
  await writeFile(out+'timing.json',JSON.stringify(series))
  console.log(report)
  if(moonshot){
    report.summary=await page.locator('#summary').innerText()
    assert.match(report.result,/^[\d,]+ m$/)
    assert.ok(parseInt(report.result.replace(',',''))>2900,report.result)
    assert.match(report.summary,/Clean approach/)
  }else if(trial){
    report.summary=await page.locator('#summary').innerText()
    if(recovery)assert.match(report.summary,/3 s off track/)
    report.standings=await page.locator('#standings').innerText()
    assert.match(report.result,/^(1st|2nd|3rd|4th) place$/)
    assert.match(report.standings,/Jim Lovell/)
    assert.match(report.standings,/Neil Armstrong/)
    assert.match(report.standings,/Buzz Aldrin/)
  }
  else assert.equal(report.result,'Clean landing')
  assert.ok(report.timing.avgRms>.001)
  assert.ok(report.phases['To takeoff'].avgRms>report.phases['Jump distance'].avgRms)
  assert.ok(report.phases[touchdown].peakRms>report.phases['Jump distance'].avgRms*2)
  assert.deepEqual(report.errors,[])
}finally{
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  await browser.close()
}
