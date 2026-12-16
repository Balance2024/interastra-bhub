import catalogue from './catalogue.json'
import {inspectPackage,directoryFiles} from './packages/workerClient.ts'
import {getWorld,installWorld,listWorlds,removeWorld,sameArchive,type LibraryItem,type WorldSummary} from './packages/catalogue.ts'
import {PackageError} from './packages/limits.ts'
import type {PackageData} from './packages/archive.ts'
import {journeyKey,previewPrefix} from './universe/session.ts'
import './library.css'

const dialog=document.createElement('dialog')
dialog.id='library'
dialog.setAttribute('aria-label','Local world library')
// All world-supplied strings are assigned to textContent. No imported
// string becomes HTML, a CSS value, a URL, a handler or a filesystem path.
function element<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
  const node=document.createElement(tag)
  if(text)node.textContent=text
  if(cls)node.className=cls
  return node
}
const title=element('h1','Worlds'),byline=element('p','','lib-byline')
const header=element('header'),content=element('section')
const status=element('p','','lib-status')
status.setAttribute('role','status')
const bar=element('div','','lib-actions')
const close=button('×',()=>dialog.close(),'lib-close')
close.setAttribute('aria-label','Close library')
const heading=element('div')
heading.append(title,byline)
header.append(heading,close)
dialog.append(header,bar,status,content)
document.body.append(dialog)
const input=element('input'),folder=element('input')
for(const picker of [input,folder]){
  picker.type='file';picker.hidden=true
  dialog.append(picker)
  picker.onchange=()=>{
    const files=Array.from(picker.files??[])
    picker.value=''
    if(files.length)void inspect(picker===input?files[0]:files)
  }
}
input.accept='.interastra'
folder.setAttribute('webkitdirectory','')
let previewUrl:string|undefined
let running:AbortController|undefined
let writing=false
const bytes=(n:number)=>n<1024?n+' bytes':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'
function button(label:string,callback:()=>void,cls=''){
  const b=element('button',label,cls)
  b.type='button';b.onclick=callback
  return b
}
function clear(){
  running?.abort()
  running=undefined
  if(previewUrl)URL.revokeObjectURL(previewUrl)
  previewUrl=undefined
  byline.replaceChildren()
  content.replaceChildren()
  bar.replaceChildren()
  status.textContent=''
  status.classList.remove('lib-error')
  dialog.scrollTop=0
}
dialog.oncancel=e=>{if(writing)e.preventDefault()}
// A close event can arrive after a same-turn reopen. Keep the new inspection.
dialog.onclose=()=>{if(!writing&&!dialog.open){
  clear()
  if(new URLSearchParams(location.search).has('worlds'))location.assign('/creator/#worlds')
}}

function stage(heading:string,message=''){
  clear()
  title.textContent=heading
  status.textContent=message
  const controller=new AbortController()
  running=controller
  return controller.signal
}
function failure(reason:unknown){
  const errors=reason instanceof PackageError?reason.errors:['The library could not read this world. Select the original package and try again.']
  status.classList.add('lib-error')
  status.textContent=errors.slice(0,5).join('\n')+(errors.length>5?'\nUse world:validate to see all errors.':'')
}
function back(){
  bar.append(button('Back to Worlds',()=>void showList()))
}
function row(name:string,sub:string){
  const line=element('div','','lib-row')
  const info=element('div')
  info.append(element('strong',name),element('p',sub))
  line.append(info)
  return line
}
function revision(item:LibraryItem){
  if(item.damaged)return 'Library entry damaged. Check the stored copy or choose the original package.'
  return item.id+'  /  v'+item.version+'  ·  '+item.classification+'  ·  '+item.creator
}
function preview(item:WorldSummary){
  const action=element('a','Development preview','lib-preview')
  action.rel='noopener noreferrer'
  action.target='_blank'
  action.href='/play/?preview='+encodeURIComponent(item.id)+'&content='+encodeURIComponent(item.digest)
  try{
    if(localStorage.getItem(journeyKey(item.id,item.digest))!==null)action.textContent='Resume preview'
  }catch{}
  return action
}
function recovery(worlds:LibraryItem[]){
  const kept=element('details')
  let count=0
  try{
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i)
      if(!key?.startsWith(previewPrefix))continue
      const [id,digest,extra]=key.slice(previewPrefix.length).split('.')
      if(extra!==undefined||!/^[a-z][a-z0-9-]{0,39}$/.test(id)||!/^[a-f0-9]{64}$/.test(digest))continue
      if(worlds.some(w=>!w.damaged&&w.id===id&&w.digest===digest))continue
      const line=row(id,'Required content  ·  '+digest.slice(0,16))
      line.title=digest
      kept.append(line)
      count++
    }
  }catch{return}
  if(count){
    kept.prepend(element('summary','Saved previews awaiting a package  ·  '+count),
      element('p','These journeys are still saved. Reinstall the matching original folder or package, then choose Resume preview. Opening a different revision starts a separate flight.'))
    content.append(kept)
  }
}

async function showList(message='',recent?:string){
  const signal=stage('Worlds',message)
  const choose=button('Choose package',()=>input.click(),'lib-primary')
  choose.id='select-package'
  const directory=button('Choose folder',()=>folder.click())
  directory.id='select-folder'
  const gallery=element('a','Browse gallery','lib-gallery')
  gallery.href='/creator/#worlds'
  gallery.target='_blank'
  gallery.rel='noopener noreferrer'
  bar.append(choose,directory,gallery)
  content.append(element('p','Install a local .interastra file or world folder. To fly there, open Navigation (N) in your cockpit and choose Wormholes. Development previews have a separate tab and saved journey.'))
  const builtin=row('Solar System','Built in  ·  Scientific  ·  JPL DE440s')
  builtin.append(element('span','Standard flight','lib-tag'))
  content.append(builtin)
  try{
    const {items:worlds,unreadable}=await listWorlds()
    if(signal.aborted)return
    for(const item of worlds.sort((a,b)=>Number(b.id===recent)-Number(a.id===recent)||a.name.localeCompare(b.name))){
      const line=row(item.name,revision(item))
      line.dataset.id=item.id
      if(item.damaged)line.append(button('Check package',()=>void inspect(item)))
      else line.append(button('Details',()=>void inspect(item)),preview(item))
      content.append(line)
    }
    if(unreadable)content.append(element('p','Some local records have no usable world ID. You can still choose the original files and check the other worlds.','lib-warning'))
    if(!worlds.length&&!unreadable)content.append(element('p','No additional worlds installed yet.','lib-empty'))
    recovery(worlds)
    content.append(element('p','Stored in this browser on this site. Keep an exported copy before clearing site data.','lib-note'))
  }catch(error){if(!signal.aborted)failure(error)}
}
async function mutate(action:()=>Promise<unknown>,message:string,recent?:string){
  if(writing)return
  writing=true
  for(const b of dialog.querySelectorAll('button'))b.disabled=true
  try{
    await action()
    if(dialog.open)await showList(message,recent)
  }catch(error){if(dialog.open)failure(error)}
  finally{
    writing=false
    for(const b of dialog.querySelectorAll('button'))b.disabled=false
    if(!dialog.open)clear()
  }
}
function confirmRemoval(item:LibraryItem){
  stage('Remove '+item.name+'?')
  content.append(element('p',revision(item)),element('p','This removes the installed package and keeps your saved flights. Any flight using this revision needs the same package to resume. Keep a copy before removing it.'))
  bar.append(button('Cancel',()=>void showList()),button('Remove package',()=>void mutate(
    ()=>removeWorld(item.id,item.digest),'Removed '+item.name+'. Saved previews are unchanged.'),'lib-danger'))
}
function exportPackage(data:PackageData){
  const url=URL.createObjectURL(data.packed)
  const link=element('a')
  link.href=url
  const name=data.world.id
  link.download=(/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(name)?'world-':'')+name+'.interastra'
  dialog.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function showDetail(data:PackageData,current?:LibraryItem,repair?:'index'|'archive'){
  const {world:w,digest,packed,warnings,files}=data
  stage(w.name)
  byline.append(element('strong',w.classification[0].toUpperCase()+w.classification.slice(1)),
    '  ·  v'+w.version+'  ·  By ',element('bdi',w.creator))
  back()
  const installed=current?.digest===digest
  if(repair&&current){
    bar.append(button('Repair installation',()=>void mutate(()=>installWorld(data,current.digest),
      'Repaired '+w.name+'  ·  v'+w.version),'lib-primary'))
    if(repair==='index'){
      bar.append(button('Export',()=>exportPackage(data)))
      status.textContent='Package verified'
      content.append(element('p','The library entry is damaged. Repair rebuilds it from this verified package. Saved flights stay separate and require the matching content ID.','lib-warning'))
    }else{
      status.textContent='Original revision verified'
      content.append(element('p','The stored copy is missing or damaged. This file matches the revision in your library. Repair replaces only the installed package and keeps your saved flight.','lib-warning'))
    }
  }else if(current&&!current.damaged&&installed){
    bar.append(preview(current),button('Export',()=>exportPackage(data)),
      button('Remove',()=>confirmRemoval(current),'lib-danger'))
    status.textContent='Installed and verified'
  }else{
    const save=()=>void mutate(()=>installWorld(data,current?.digest),
      (current?'Updated ':'Installed ')+w.name+'  ·  v'+w.version+'   ·   Find it under Wormholes on the cockpit map.',w.id)
    bar.append(button(current?'Replace installed version':'Install world',save,'lib-primary'))
    status.textContent='Validation passed'
    if(current?.damaged){
      content.append(element('p','This ID has a damaged library entry. Replacing it installs the selected package and keeps all saved flights. Only a matching revision resumes an existing flight.','lib-warning'))
    }else if(current){
      content.append(element('p','This ID is already installed as '+current.name+' v'+current.version+' by '+current.creator+'. Replacing it keeps the old journey separately. Export the old package first if you need a copy.','lib-warning'))
    }
  }
  if(warnings.length){
    const notices=element('details','','lib-notices')
    notices.append(element('summary',warnings.length===1?'1 warning':warnings.length+' warnings'))
    for(const issue of warnings)notices.append(element('p',issue,'lib-warning'))
    if(warnings.length===1)notices.open=true
    content.append(notices)
  }
  if(w.preview){
    const img=element('img')
    previewUrl=URL.createObjectURL(files.get(w.preview)!)
    img.alt='Preview supplied by the world author'
    img.src=previewUrl
    content.append(img)
  }
  content.append(element('p',w.description,'lib-description'))
  const details=element('dl')
  const pairs=[
    ['System ID',w.id],
    ['Contents',(w.bodies.length===1?'1 body':w.bodies.length+' bodies')+'  ·  '+bytes(packed.size)+'  ·  format '+w.format],
    ['Entry',w.bodies.find(b=>b.id===w.entry.body)!.name],
    ['License',w.license],['Content ID',digest]
  ]
  for(const [title,text] of pairs)details.append(element('dt',title),element('dd',text))
  content.append(details)
  const more=element('details')
  more.append(element('summary','Bodies, credits and references'),element('p',w.bodies.map(b=>b.name).join('  ·  ')))
  for(const line of [...w.credits,...w.references])more.append(element('p',line))
  content.append(more)
  close.focus({preventScroll:true})
}
async function inspect(source:File|File[]|LibraryItem){
  const signal=stage('Checking world','Checking the archive, images and orbits…')
  bar.append(button('Cancel',()=>void showList()))
  const installed=Array.isArray(source)||source instanceof File?undefined:source
  try{
    const bytes=Array.isArray(source)?directoryFiles(source):source instanceof File?source:await getWorld(source.id)
    if(signal.aborted)return
    if(!bytes)throw new PackageError('This package is no longer installed. Choose the original file again.')
    const data=await inspectPackage(bytes,signal)
    if(signal.aborted)return
    if(installed&&data.world.id!==installed.id)
      throw new PackageError('The stored package has a different system ID. Choose the original file to restore this entry.')
    const current=(await listWorlds()).items.find(w=>w.id===data.world.id)
    if(signal.aborted)return
    if(installed&&(current?.digest!==installed.digest||!!current?.damaged!==!!installed.damaged))throw new PackageError('Another tab changed the library. Refresh and review the current version.')
    // An inconsistent index must never yield a preview link. Offer the
    // fully validated bytes for export and explicit repair instead.
    if(current&&(installed||current.digest===data.digest)){
      const w=data.world
      if(current.damaged||current.digest!==data.digest||current.name!==w.name||current.version!==w.version||
         current.creator!==w.creator||current.classification!==w.classification){
        showDetail(data,current,'index')
        return
      }
      if(!installed&&!await sameArchive(await getWorld(w.id),data.packed,signal)){
        if(!signal.aborted)showDetail(data,current,'archive')
        return
      }
    }
    if(!signal.aborted)showDetail(data,current)
  }catch(error){
    if(signal.aborted)return
    stage('Cannot open world')
    back()
    if(installed)bar.append(button('Choose package',()=>input.click()),button('Choose folder',()=>folder.click()),
      button('Remove',()=>confirmRemoval(installed),'lib-danger'))
    failure(error)
  }
}
async function review(id:string){
  const signal=stage('Opening world','Checking the download…')
  back()
  const entry=catalogue.find(w=>w.id===id)
  if(!entry){status.textContent='This world is not in the gallery.';return}
  try{
    const response=await fetch('/worlds/'+entry.file,{signal,redirect:'error',credentials:'omit'})
    if(!response.ok)throw Error()
    const bytes=await response.arrayBuffer()
    if(bytes.byteLength!==entry.bytes)throw Error()
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
    if(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==entry.archiveSha256)throw Error()
    if(!signal.aborted)await inspect(new File([bytes],entry.file))
  }catch{
    if(!signal.aborted){
      status.textContent='Could not verify the download. Try again or choose a package from Worlds.'
      status.classList.add('lib-error')
    }
  }
}
export function showLibrary(pick?:string){
  if(!dialog.open)dialog.showModal()
  if(!writing)void (pick?review(pick):showList())
}
