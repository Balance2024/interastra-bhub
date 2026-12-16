import atlas from '../../creator/destinations.json' with {type:'json'}
import {searchKey} from '../universe/lexicon.ts'
import {resolveDestination,type Listing} from './destinations.ts'
import type {PlanetarySystem} from '../universe/registry.ts'

type Place={id:string,name:string,type:string,description?:string}
type Result={row:Listing,object?:Place}
const gallery:Record<string,{places:Place[]}>=atlas
const kind=(type:string)=>type==='rocky'?'rocky planet':type.replaceAll('-',' ')

// This index supplies labels only. A hit always goes back through the
// normal package inspector and the qualified-ID lookup on the route sheet.
export function matches(rows:Listing[],cache:Map<Listing,Place[]>,query:string){
  const exact:Result[]=[],partial:Result[]=[]
  const key=searchKey(query)
  if(!key)return []
  for(const row of rows){
    const title=searchKey(row.name)
    if(title.includes(key)||searchKey(row.id).includes(key))(title===key?exact:partial).push({row})
    const places=row.source==='gallery'?gallery[row.id]?.places:cache.get(row)
    for(const object of places??[]){
      const name=searchKey(object.name),category=kind(object.type)
      if(name.includes(key)||category.includes(key)||searchKey(row.id+' '+object.id)===key)
        (name===key?exact:partial).push({row,object})
    }
  }
  return exact.concat(partial)
}

export function destinationSearch(root:HTMLElement,rows:()=>Listing[],choose:(row:Listing,id:string|undefined,keyboard:boolean)=>void){
  const field=root.querySelector<HTMLInputElement>('#find-world')!
  const toggle=root.querySelector<HTMLButtonElement>('#find-button')!
  const results=root.querySelector<HTMLElement>('#found-places')!
  const card=root.querySelector<HTMLElement>('#match-preview')!
  const image=card.querySelector<HTMLImageElement>('#match-image')!
  const pick=card.querySelector<HTMLButtonElement>('#match-select')!
  const plan=root.querySelector<HTMLElement>('#gate-plan')!
  const cache=new Map<Listing,Place[]>()
  let job:AbortController|undefined,delay=0,scanning=false
  function remember(row:Listing,model:PlanetarySystem){
    if(row.source!=='gallery')cache.set(row,model.bodies.map(b=>({name:b.name,id:b.id.slice(row.id.length+1),type:b.type})))
  }
  function clear(){
    clearTimeout(delay)
    job?.abort()
    job=undefined
    scanning=false
    field.value=''
    root.classList.remove('searching','filtering')
    toggle.setAttribute('aria-expanded','false')
    results.replaceChildren()
    results.hidden=true
    card.hidden=true
    pick.onclick=null
    plan.inert=false
  }
  function show(){
    const filtering=!!field.value.trim()
    root.classList.toggle('filtering',filtering)
    results.hidden=!filtering
    card.hidden=!filtering
    plan.inert=filtering
    const focused=results.contains(document.activeElement)?(document.activeElement as HTMLButtonElement).dataset.place:undefined
    results.replaceChildren()
    if(!filtering)return
    const found=matches(rows(),cache,field.value)
    const display=(name:string,location:string,description:string)=>{
      card.querySelector('#match-place')!.textContent=location
      card.querySelector('#match-title')!.textContent=name
      card.querySelector('#match-description')!.textContent=description
    }
    if(!found.length){
      image.hidden=pick.hidden=true
      display(scanning?'Checking local worlds…':'No matches','Destination search','Try a system, a world name or a type such as “black hole”.')
    }
    for(const {row,object} of found){
      const item=document.createElement('button')
      item.type='button'
      const label=document.createElement('span'),sub=document.createElement('small')
      const id=object&&row.id+'.'+object.id
      item.dataset.place=id??row.id
      const detail=row.source==='installed'?row.name+' · Installed':row.name
      sub.textContent=object?detail+' · '+kind(object.type):'System · '+row.classification
      const art=object&&row.source==='gallery'?'/portraits/'+row.id+'/'+object.id+'.webp':
        !object||row.source==='solar'&&object.id==='earth'?row.cover:undefined
      const icon=document.createElement('span')
      icon.className='system-icon'
      if(art)icon.style.backgroundImage='url("'+art+'")'
      label.append(object?.name??row.name,sub)
      item.append(icon,label)
      item.onclick=e=>{clear();choose(row,id,e.detail===0)}
      const preview=()=>{
        results.querySelector('[aria-current]')?.removeAttribute('aria-current')
        item.setAttribute('aria-current','true')
        display(object?.name??row.name,sub.textContent!,object?.description??row.summary)
        image.hidden=!art
        if(art)image.src=art
        pick.hidden=false
        pick.onclick=()=>item.click()
      }
      item.onfocus=preview
      item.onpointerenter=e=>{if(e.pointerType==='mouse')preview()}
      results.append(item)
      if(item===results.firstChild)preview()
      if(focused===item.dataset.place)item.focus({preventScroll:true})
    }
    if(!found.length||scanning){
      const status=document.createElement('p')
      status.textContent=scanning?'Checking local worlds…':'No matches outside this system.'
      results.append(status)
    }
  }
  // Older installations have no object labels in their summary. Read at
  // most one at a time after an explicit search and keep only small labels.
  async function scan(signal:AbortSignal){
    for(const row of rows()){
      if(signal.aborted)return
      if(row.source==='gallery'||cache.has(row))continue
      try{
        const target=await resolveDestination(row,signal)
        if(!signal.aborted)remember(row,target.model)
        if(!target.model.solar)target.model.dispose()
      }catch{if(!signal.aborted)cache.set(row,[])}
    }
    if(!signal.aborted){scanning=false;show()}
  }
  function refresh(){
    if(!field.value.trim()){
      job?.abort();clearTimeout(delay);scanning=false
    }else if(!scanning&&rows().some(r=>r.source!=='gallery'&&!cache.has(r))){
      const {signal}=job=new AbortController()
      scanning=true
      delay=window.setTimeout(()=>void scan(signal),180)
    }
    show()
  }
  function focus(){
    root.classList.add('searching')
    toggle.setAttribute('aria-expanded','true')
    field.focus()
  }
  toggle.onclick=focus
  root.querySelector<HTMLButtonElement>('#end-search')!.onclick=()=>{clear();toggle.focus()}
  field.oninput=refresh
  field.onkeydown=e=>{
    if(e.code==='Tab')return
    if(e.code==='Escape'&&!field.value&&toggle.offsetWidth===0)return
    e.stopPropagation()
    if(e.code==='Escape'){
      e.preventDefault()
      if(field.value||root.classList.contains('searching'))clear()
      else field.blur()
    }else if(e.code==='Enter'||e.code==='NumpadEnter'){
      e.preventDefault()
      if(!e.repeat&&!e.isComposing)results.querySelector('button')?.click()
    }else if(e.code==='ArrowDown'){
      e.preventDefault()
      if(field.value.trim())results.querySelector('button')?.focus()
      else if(toggle.offsetWidth){
        clear()
        root.querySelector<HTMLSelectElement>('#system-picker')?.focus()
      }else root.querySelector<HTMLButtonElement>('#systems-list button')?.focus()
    }
  }
  results.onkeydown=e=>{
    if(!(e.target instanceof HTMLButtonElement))return
    const next=e.code==='ArrowDown'?e.target.nextElementSibling:e.code==='ArrowUp'?e.target.previousElementSibling:null
    if(e.code==='ArrowUp'&&!next)field.focus()
    if(next instanceof HTMLButtonElement)next.focus()
    if(e.code==='Escape'){
      e.stopPropagation()
      clear()
      if(field.offsetWidth)field.focus()
      else toggle.focus()
    }
    if(e.code.startsWith('Arrow'))e.preventDefault()
  }
  return {clear,remember,refresh,focus,reset(){clear();cache.clear()},disable(busy:boolean){
    field.disabled=toggle.disabled=busy
  }}
}
