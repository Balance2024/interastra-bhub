import {chooseVoice,narrate} from './narration.ts'

// Device voices bypass Web Audio. Never rely on a potentially remote default.
export function voiceTrack(){
  let current:{automatic:boolean,priority:boolean,line:SpeechSynthesisUtterance}|undefined
  let watchdog=0
  function stop(manualOnly=false){
    if(!current||manualOnly&&current.automatic)return
    current=undefined
    clearTimeout(watchdog)
    try{speechSynthesis.cancel()}catch{}
  }
  function speak(text:string,automatic:boolean,voice:string,level:number){
    if(!automatic&&current?.priority)return false
    const installed=chooseVoice(voice)
    if(!installed||!text.trim()||level<=0)return false
    stop()
    try{
      const line=new SpeechSynthesisUtterance(narrate(text))
      line.lang=installed.lang
      line.voice=installed
      line.volume=Math.min(level,1)
      current={automatic,priority:automatic&&!text.startsWith('Welcome aboard'),line}
      line.onend=line.onerror=()=>{
        if(current?.line===line){clearTimeout(watchdog);current=undefined}
      }
      watchdog=window.setTimeout(()=>{if(current?.line===line)stop()},8000+line.text.length*180)
      speechSynthesis.speak(line)
      return true
    }catch{stop();return false}
  }
  return {speak,stop,get active(){return !!current},get announcing(){return !!current?.priority},get automatic(){return !!current?.automatic},get reading(){return current?.automatic===false}}
}
