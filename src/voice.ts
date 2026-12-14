// No network speech API or remote fallback. Even a prefixed implementation
// must implement and confirm a local English recognizer before we start it.
interface LocalRecognizer {
  processLocally:boolean
  lang:string
  continuous:boolean
  interimResults:boolean
  start():void
  abort():void
  onresult:((e:{results:{transcript:string}[][]})=>void)|null
  onend:(()=>void)|null
  onerror:((e:{error:string})=>void)|null
}
interface RecognitionClass{
  new():LocalRecognizer
  available?:(options:{langs:string[],processLocally:true})=>Promise<string>
}
export function dictation(write:(s:string)=>void,received:(s:string)=>void){
  let current:LocalRecognizer|undefined,token=0,active=false
  function stop(){
    token++;active=false
    try{current?.abort()}catch{}
    current=undefined
  }
  async function start(){
    if(active){stop();write('Listening stopped.');return}
    stop()
    const session=token
    active=true
    try{
      const win=window as Window&{SpeechRecognition?:RecognitionClass,webkitSpeechRecognition?:RecognitionClass}
      const Recognition=win.SpeechRecognition??win.webkitSpeechRecognition
      if(!Recognition?.available)throw Error()
      const local=new Recognition()
      if(!('processLocally' in local))throw Error()
      local.lang='en-US';local.processLocally=true
      if(!local.processLocally)throw Error()
      write('Checking on-device speech…')
      const mode=await Recognition.available({langs:['en-US'],processLocally:true})
      if(session!==token)return
      if(mode!=='available')throw Error()
      local.continuous=false;local.interimResults=false
      local.onresult=e=>{
        if(session!==token)return
        const text=e.results?.[0]?.[0]?.transcript
        stop()
        if(text){write('Heard “'+text+'”');received(text)}
        else write('I didn’t catch that. Type a request or try again.')
      }
      local.onerror=e=>{
        if(session!==token)return
        stop()
        write(/denied|not-allowed/.test(e.error)?'Microphone access denied. Type a request instead.':'Couldn’t hear a request. You can still type here.')
      }
      local.onend=()=>{
        if(session!==token)return
        active=false;current=undefined;write('Listening stopped.')
      }
      current=local
      write('Listening on this device…')
      local.start()
    }catch(e){
      if(session!==token)return
      stop()
      write(e instanceof Error&&e.name==='NotAllowedError'?'Microphone access denied. Type a request instead.':'On-device English speech is unavailable. Type a request instead.')
    }
  }
  return {start,stop}
}
