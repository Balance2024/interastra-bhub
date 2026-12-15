import './orbitMenu.css'

interface Controls {
  release:()=>void
  switchView:()=>void
  exterior:()=>void
  worlds:()=>void
}

export function orbitMenu({release,switchView,exterior,worlds}:Controls){
  document.body.classList.add('orbit-home')
  const tools=document.createElement('div')
  tools.id='flight-tools'
  const camera=document.createElement('button')
  camera.id='switch-view'
  camera.type='button'
  camera.hidden=true
  camera.setAttribute('aria-keyshortcuts','C')
  camera.innerHTML=`<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4">
    <path d="M2 7V3h4M14 3h4v4M18 13v4h-4M6 17H2v-4"/><circle cx="10" cy="10" r="3.2"/>
  </svg><span></span>`
  const label=camera.querySelector('span')!
  const trigger=document.createElement('button')
  trigger.id='orbit-menu-trigger'
  trigger.type='button'
  trigger.textContent='MENU'
  trigger.setAttribute('aria-haspopup','dialog')
  trigger.setAttribute('aria-expanded','false')
  trigger.setAttribute('aria-controls','orbit-menu')

  const menu=document.createElement('dialog')
  menu.id='orbit-menu'
  menu.setAttribute('aria-label','Main menu')
  menu.innerHTML=`
    <button type="button" id="orbit-menu-close" aria-label="Close menu">×</button>
    <nav aria-label="Destinations">
      <button type="button" id="orbit-menu-flight" aria-current="page">FLIGHT</button>
      <button type="button" id="orbit-menu-worlds">WORLDS</button>
      <a href="/saturn-run/">SATURN RUN</a>
      <a href="/creator/">CREATOR</a>
    </nav>`
  tools.append(camera,trigger)
  document.body.append(tools,menu)

  camera.onclick=event=>{
    if(event.detail)camera.blur()
    switchView()
  }
  trigger.onclick=event=>{
    if(menu.open)return
    release()
    if(event.detail)trigger.blur()
    menu.showModal()
    trigger.setAttribute('aria-expanded','true')
  }
  menu.onclose=()=>{
    trigger.setAttribute('aria-expanded','false')
  }
  menu.querySelector<HTMLButtonElement>('#orbit-menu-close')!.onclick=()=>menu.close()
  menu.querySelector<HTMLButtonElement>('#orbit-menu-flight')!.onclick=()=>{
    menu.close()
    exterior()
  }
  menu.querySelector<HTMLButtonElement>('#orbit-menu-worlds')!.onclick=()=>{
    menu.close()
    worlds()
  }
  menu.onclick=event=>{if(event.target===menu)menu.close()}
  return {
    menu,tools,
    update(started:boolean,inside:boolean){
      camera.hidden=!started
      label.textContent=inside?'Exterior':'Cockpit'
      const action=inside?'Switch to exterior view':'Enter cockpit'
      camera.setAttribute('aria-label',action)
      camera.title=action+'  ·  C'
    }
  }
}
