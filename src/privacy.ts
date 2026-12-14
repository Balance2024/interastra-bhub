const preference='interastra.analytics.off'
const state=document.querySelector<HTMLOutputElement>('#state')!
const button=document.querySelector<HTMLButtonElement>('#choice')!
function refresh(){
  button.hidden=true
  if(navigator.doNotTrack==='1'||(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl){
    state.value='Analytics are off because of your browser’s privacy settings.'
    return
  }
  try{
    const off=localStorage.getItem(preference)==='1'
    state.value='Analytics are '+(off?'off':'on')+' in this browser.'
    button.textContent=off?'Turn on analytics':'Turn off analytics'
    button.hidden=button.disabled=false
    button.onclick=()=>{
      try{
        if(off)localStorage.removeItem(preference)
        else localStorage.setItem(preference,'1')
        refresh()
      }catch{state.value='Could not save your choice. You can also use Do Not Track or Global Privacy Control.'}
    }
  }catch{state.value='Analytics are off because browser storage is unavailable.'}
}
addEventListener('pageshow',refresh)
addEventListener('storage',refresh)
refresh()
