import catalog from '../src/catalogue.json'
import destinations from './destinations.json'
import groups from './ideas.json'
import studies from './comparisons.json'
import {website} from '../src/analytics.ts'
website(catalog,'creator')

const book={groups,worlds:catalog.map(entry=>{
  const more=destinations[entry.id]
  const places=more.places.map(b=>({...b,photo:'/portraits/'+entry.id+'/'+b.id+'.webp'}))
  return {...entry,...more,places,line:entry.title}
})}
const $=selector=>document.querySelector(selector)
function el(tag,attrs={},...kids){
  const node=document.createElement(tag)
  for(const [key,value] of Object.entries(attrs)){
    if(value===undefined||value===null)continue
    if(key.startsWith('on'))node.addEventListener(key.slice(2),value)
    else node.setAttribute(key,String(value))
  }
  node.append(...kids.filter(v=>v!==undefined&&v!==null))
  return node
}
function icon(name){
  const xml='http://www.w3.org/2000/svg',svg=document.createElementNS(xml,'svg'),use=document.createElementNS(xml,'use')
  svg.setAttribute('aria-hidden','true')
  use.setAttribute('href','#'+name)
  svg.append(use)
  return svg
}
const label=t=>el('div',{class:'eyebrow'},t)
const para=(t,c)=>el('p',{class:c},t)
const link=(t,href,download=false)=>el('a',{href,...(download?{download:''}:{target:'_blank',rel:'noreferrer noopener'})},t)
const switchBtn=(name,state,onclick)=>el('button',{'aria-pressed':state,onclick},name)
const upper=s=>s[0].toUpperCase()+s.slice(1)
const lengthLabel=n=>n<60?Math.round(n*10)/10+' s':(n>=3600?Math.floor(n/3600)+' h ':'')+Math.floor(n%3600/60)+' min '+Math.floor(n%60)+' s'
const uri=w=>'#world/'+w.id
const world=id=>book.worlds.find(w=>w.id===id)
const photo=(src,alt,now=false)=>el('img',{src,width:1600,height:900,loading:now?'eager':'lazy',decoding:'async',alt})
const gallery=$('#gallery'),log=$('#log')
const byName=s=>s.normalize('NFKD').replace(/\p{Mark}/gu,'').toLowerCase().trim()
const count=(n,s)=>n+' '+s+(n===1?'':'s')
const feedback=new WeakMap()
async function copyText(node,t=$('.toast'),what='Prompt',v=node.textContent){
  let msg=what+' copied'
  try{
    await navigator.clipboard.writeText(v)
  }catch{
    if(!node.isConnected)return
    const input=node instanceof HTMLTextAreaElement
    const sel=getSelection()
    if(input){
      // Leave the full request selected if manual copying is needed.
      const previous=node.value
      node.value=v
      node.select()
      const restore=()=>{if(node.value===v)node.value=previous}
      node.addEventListener('blur',restore,{once:true})
    }else{
      const range=document.createRange()
      range.selectNodeContents(node)
      sel.removeAllRanges()
      sel.addRange(range)
    }
    let ok=false
    try{ok=document.execCommand('copy')}catch{}
    if(!ok)msg=what+' selected. Press ⌘C or Ctrl+C to copy.'
    else if(input)node.blur()
    else sel.removeAllRanges()
  }
  clearTimeout(feedback.get(t))
  t.textContent=msg
  feedback.set(t,setTimeout(()=>{t.textContent=''},3200))
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-copy]')
  if(b)copyText(document.getElementById(b.dataset.copy))
})
function tile(w,i,title,subtitle,body,meta=null){
  const href=uri(w)+'/places/'+body.id
  const desc=body.name===title?'':body.name
  return el('a',{class:'tile',href},
    photo(i,desc),
    el('div',{class:'inline'},el('div',{},meta?el('div',{class:'index'},meta):null,el('h3',{},title)),icon('arrow')),
    el('span',{},subtitle))
}
for(const id of ['still-measure','caleta']){
  const w=world(id)
  const b=w.places.find(b=>b.id===w.cover)
  $('#twins').append(tile(w,b.photo,w.name,w.line,b))
}
const sets=$('#sets'),box=$('#filter')
let which='collection'
function refresh(){
  const query=byName(box.value),atlas=which==='atlas'
  const rows=[]
  for(const w of book.worlds){
    if(which==='showcase'&&w.group!=='showcase')continue
    const info=[w.name,w.id,w.mode,w.line,w.description]
    if(atlas){
      for(const b of w.places){
        const type=b.type==='rocky'?'rocky planet':b.type.replaceAll('-',' ')
        if(!query||byName([w.name,w.mode,type,b.name,b.description].join(' ')).includes(query)){
          rows.push(tile(w,b.photo,b.name,w.name,b,type))
        }
      }
    }else{
      if(query&&!byName([...info,...w.places.flatMap(b=>[b.type.replaceAll('-',' '),b.name,b.description])].join(' ')).includes(query))continue
      const cover=w.places.find(b=>b.id===w.cover)
      rows.push(tile(w,cover.photo,w.name,w.line,cover))
    }
  }
  for(const btn of sets.querySelectorAll('button'))btn.setAttribute('aria-pressed',btn.dataset.set===which)
  gallery.className='tiles'+(atlas?' stars':which==='showcase'&&rows.length===5?' featured':'')
  $('#matches').textContent=query?(rows.length?count(rows.length,atlas?'destination':'world')+' found':'No matches here. Try a shorter name or a different collection.'):''
  $('#expand').hidden=which!=='showcase'
  gallery.replaceChildren(...rows)
}
sets.addEventListener('click',e=>{
  const t=e.target.closest('button')
  if(t){which=t.dataset.set;refresh()}
})
box.addEventListener('input',()=>{
  if(which==='showcase'&&box.value.trim().length)which='collection'
  refresh()
})
$('#expand').addEventListener('click',()=>{
  which='collection'
  refresh()
  $('#worlds').scrollIntoView({block:'start'})
  sets.querySelector('[aria-pressed=true]').focus({preventScroll:true})
})
refresh()
// The illustrations link to installed examples, never a live preview of an edit.
const inspirations=[
  ['still-measure/lilt','White islands','coda'],['last-tide/indigo','Two moons','skerry'],
  ['trappist-1/d','Desert coast'],['the-long-supper/saffron','Volcanic night'],
  ['corona-noctis/brina','Frozen planet'],['glass-sea/cobalt','Three stops'],
  ['caleta/nacar','Lost harbour','tinta'],['lacemakers/tulle','Icy moons'],
  ['lacemakers/purl','Crater mystery'],['pale-wake/sivra','Starless ice'],
  ['kiln-sound/faience','Two suns','shard'],['iridal/calyx','Black hole'],
  ['trappist-1/e','TRAPPIST-1'],['proxima-flint/b','Proxima b'],
  ['glass-sea/opal','Two climates','flint'],['salt-loom/nacre','Long sunrise'],
  ['lacemakers/merlet','Deeper oceans'],['salt-loom/orison','Add a moon'],
  ['lacemakers/carmine','Split the rings'],['lacemakers/indigo','Copper storms'],
  ['corona-noctis/scoria','Volcanic basins'],['glass-sea/opal','Change the clouds','flint'],
  ['still-measure-answering-seas/lilt','Paint a map','coda'],['lacemakers/merlet','Rewrite the story'],
  ['trappist-1/g','Check orbits'],['iridal/frit','Face a giant'],
  ['lacemakers/purl','Tilt a moon'],['the-long-supper/tavola','Change speed'],
  ['kiln-sound/faience','Back up a project'],['pale-wake/sivra','Repair a draft'],
  ['caleta/nacar','Recover a project','tinta'],
  ['glass-sea/opal','Pilot’s guide','flint'],['kiln-sound/shard','Six-minute trip'],
  ['the-long-supper/tavola','Ring tour'],['caleta/tinta','Slow flight'],
  ['still-measure/coda','Crater shadows'],['last-tide/indigo','Blue eclipse','skerry'],
  ['last-tide/skerry','Double sunset'],['lacemakers/merlet','Cockpit questions'],
  ['glass-sea/flint','Planet watching'],['trappist-1/e','Update the guide'],
  ['salt-loom/nacre','Invite a friend'],['last-tide/indigo','Two time zones','skerry'],
  ['iridal/calyx','Share a copy'],['glass-sea/flint','Gift a flight'],['lacemakers/carmine','Photo album']
]
const modes=[
  ['Create a','world','Edit a prompt, then paste it into Codex to build a playable world.'],
  ['Change a','world','Paste your changes into Codex with your world file or project.'],
  ['Plan a','flight','Give Codex a world file and ask for a route or a guide.'],
  ['Share a','world','Ask Codex to prepare your world for a friend. Attach the world file.']
]
const presets=[[11,12,3,4],[18,19,22,23],[34,36,38,39],[43,44,45,46]]
const drafts=new Map(),remembered=book.groups.map(g=>g.items[0])
const editor=$('#words'),library=$('#library'),query=$('#prompt-search')
const allIdeas=book.groups.flatMap(g=>g.items)
const example=p=>{
  const [path,title,satellite]=inspirations[p.n-1]
  const [system,id]=path.split('/'),w=world(system)
  return {w,title,body:w.places.find(b=>b.id===id),moon:w.places.find(b=>b.id===satellite)}
}
const clean=p=>upper(p.brief.replace(/^Use \$interastra-creator to /,''))
let activeIdea
function syncEditor(){
  const edited=editor.value!==clean(activeIdea)
  $('#restart').textContent=edited?'Reset prompt':'Start blank'
  $('#take').disabled=!editor.value.trim()
  if(edited)drafts.set(activeIdea.n,editor.value)
  else drafts.delete(activeIdea.n)
  editor.style.height='auto'
  editor.style.height=editor.scrollHeight+2+'px'
}
function chooseIdea(p){
  const i=book.groups.findIndex(g=>g.items.includes(p)),g=book.groups[i]
  const [verb,noun,help]=modes[i]
  activeIdea=remembered[i]=p
  $('.toast').textContent=''
  Array.from($('.chapters').children).forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
  $('#lead').replaceChildren(verb+' ',el('em',{},noun+'.'))
  $('.book-intro').textContent=help
  const {w,title,body,moon}=example(p)
  $('#idea-name').textContent=title
  $('#position').textContent=(g.items.indexOf(p)+1)+' / '+g.items.length
  editor.value=drafts.get(p.n)??clean(p)
  syncEditor()
  const tips=[
    ['First time? ','Set up the Creator skill','#setup'],
    ['','Compare example edits','#studies'],
    ['','Choose a world to explore','#worlds'],
    ['','Share the .interastra file and its credits. An invitation adds a suggested route.','#setup']
  ]
  const [note,caption,href]=tips[i]
  $('#tip').replaceChildren(note,i===3?caption:el('a',{href},caption))
  $('.constellation').href=uri(w)+'/places/'+body.id
  $('#example-name').textContent=w.name
  $('.globe').src=body.photo
  $('.sky').classList.toggle('wide',/giant|black-hole/.test(body.type)&&body.id!=='indigo')
  $('.orbit').hidden=!moon
  if(moon)$('.companion').src=moon.photo
  const suggest=[...new Set([...presets[i].map(n=>allIdeas[n-1]),...g.items])].filter(x=>x!==p).slice(0,4)
  $('#suggestions').replaceChildren(...suggest.map(item=>{
    const {body,title}=example(item)
    return el('button',{onclick:()=>pickIdea(item)},photo(body.photo,''),el('span',{},title),icon('arrow'))
  }))
}
function pickIdea(item){
  if(library.open)library.close()
  chooseIdea(item)
  window.scrollTo(0,0)
  editor.focus({preventScroll:true})
  editor.setSelectionRange(0,0)
}
book.groups.forEach((g,i)=>$('.chapters').append(switchBtn(g.title,false,()=>chooseIdea(remembered[i]))))
function cycleIdea(delta){
  const {items}=book.groups.find(g=>g.items.includes(activeIdea))
  chooseIdea(items[(items.indexOf(activeIdea)+delta+items.length)%items.length])
}
$('#prev-idea').onclick=()=>cycleIdea(-1)
$('#next-idea').onclick=()=>cycleIdea(1)
editor.addEventListener('input',syncEditor)
$('#restart').onclick=()=>{
  editor.value=editor.value===clean(activeIdea)?'':clean(activeIdea)
  syncEditor()
  editor.focus()
}
$('#take').onclick=()=>{
  const value=editor.value.trim()
  if(!value)return
  const text=value===clean(activeIdea)?activeIdea.brief:value
  const request=text.includes('$interastra-creator')?text:'Use $interastra-creator. '+text
  copyText(editor,$('.toast'),'Prompt',request)
}
function listIdeas(){
  const filter=byName(query.value)
  const sections=[]
  for(const g of book.groups){
    const hits=g.items.filter(p=>byName([g.title,p.name,example(p).title,p.brief].join(' ')).includes(filter))
    if(!hits.length)continue
    sections.push(el('section',{},el('h3',{},g.title),el('div',{},...hits.map(p=>{
      const {title,body}=example(p)
      return el('button',{'data-idea':p.n,title:clean(p),onclick:()=>pickIdea(p)},photo(body.photo,''),title)
    }))))
  }
  $('#results').replaceChildren(...(sections.length?sections:[para('No matches. Try a planet, a moon or a shorter phrase.')]))
}
$('#browse').onclick=()=>{query.value='';listIdeas();library.showModal();library.scrollTop=0}
$('#library .close').onclick=()=>library.close()
library.addEventListener('click',e=>{if(e.target===library)library.close()})
query.addEventListener('input',listIdeas)
query.addEventListener('keydown',e=>{
  if(e.key==='Enter'){e.preventDefault();$('#results button')?.click()}
})
chooseIdea(remembered[0])

// The two frames use the same lighting and camera. Only the named setting varies.
const kind=s=>['cloud','air','sky'].includes(s.id)?'Atmosphere':
  ['division','transmission'].includes(s.id)?'Rings':'Surface'
const choice=$('#study'),slider=$('#split'),pair=$('.pair')
const enlarged=$('#comparison-pop'),compare=$('#compare'),slot=compare.parentNode
const kinds=[...new Set(studies.map(kind))]
const ordered=kinds.flatMap(k=>studies.filter(s=>kind(s)===k))
const studyLink=s=>'#study/'+s.id
const placeLink=(w,id=w.cover)=>uri(w)+'/places/'+id
for(const k of kinds){
  const entries=ordered.filter(s=>kind(s)===k)
  $('#kinds').append(switchBtn(k,false,()=>{location.hash=studyLink(entries[0])}))
  choice.append(el('optgroup',{label:k},...entries.map(s=>el('option',{value:s.id},s.title+' · '+s.subject))))
}
choice.onchange=()=>{location.hash='#study/'+choice.value}
function stepStudy(n){
  location.hash=studyLink(ordered[(choice.selectedIndex+n+ordered.length)%ordered.length])
}
$('#previous-study').onclick=()=>stepStudy(-1)
$('#next-study').onclick=()=>stepStudy(1)
function split(value){
  slider.value=value
  pair.style.setProperty('--cut',value+'%')
  $('#divider').hidden=value===0||value===100
  Array.from($('#pair-controls').children).forEach((b,i)=>b.setAttribute('aria-pressed',value===[100,50,0][i]))
}
slider.oninput=()=>split(slider.valueAsNumber)
function showStudy(s){
  choice.value=s.id
  Array.from($('#kinds').children).forEach((b,i)=>b.setAttribute('aria-pressed',kind(s)===kinds[i]))
  for(const [i,side] of ['left','right'].entries()){
    const frame=$('.pair .'+side)
    frame.src='/comparisons/'+s.id+'-'+i+'.webp'
    frame.alt=s.subject+' · '+s.labels[i]
  }
  $('#pair-controls').replaceChildren(...[s.labels[0],'Split',s.labels[1]].map((name,i)=>
    switchBtn(name,false,()=>split([100,50,0][i]))))
  split(50)
  const w=world(s.system)
  $('#pop-name').textContent=s.subject+' · '+s.title
  const quote=el('blockquote',{},'Use $interastra-creator to edit '+s.subject+' in '+w.name+'. '+s.prompt)
  $('#case-title').replaceChildren(label(s.subject),el('h3',{},s.title),quote)
  $('#use-change').replaceChildren(el('button',{class:'action primary',onclick:()=>copyText(quote)},icon('copy'),'Copy edit prompt'))
  $('#case-links').replaceChildren(el('a',{href:placeLink(w,s.body)},'Explore '+w.name),
    el('details',{},el('summary',{},'Setting'),el('code',{},s.property+' · '+s.values.join(' → '))))
}
$('#enlarge').onclick=()=>{enlarged.append(compare);enlarged.showModal()}
$('#comparison-pop .close').onclick=()=>enlarged.close()
enlarged.onclose=()=>slot.prepend(compare)

const player=$('video'),playlist=$('#list')
const filmLink=w=>'#film/'+(book.worlds.indexOf(w)+1)
for(const [i,w] of book.worlds.entries()){
  playlist.append(el('button',{class:'track',onclick:()=>{location.hash=filmLink(w)}},
    el('span',{class:'counter'},String(i+1).padStart(2,'0')),
    el('div',{},el('b',{},w.name),el('span',{},'From '+w.start))))
}
function showFilm(w){
  Array.from(playlist.children).forEach((b,i)=>b.setAttribute('aria-pressed',book.worlds[i]===w))
  const active=playlist.querySelector('[aria-pressed=true]')
  playlist.scrollTop+=active.getBoundingClientRect().top-playlist.getBoundingClientRect().top
  if(player.dataset.world===w.id)return
  player.dataset.world=w.id
  player.poster='/views/'+w.id+'.jpg'
  player.src='/flights/'+w.id+'.webm'
  player.setAttribute('aria-label',w.name+' flight from '+w.start)
  $('#player-message').replaceChildren()
  $('#now').replaceChildren(el('div',{class:'inline'},el('h3',{},w.name),
    el('a',{href:placeLink(w)},'View destinations →')),para(w.description))
}
player.onerror=()=>$('#player-message').replaceChildren('Playback unavailable. ',link('Download this flight',player.src,true))
document.addEventListener('visibilitychange',()=>{if(document.hidden)player.pause()})

let returnLocation='#worlds',currentWorld,currentPlace
function selectPlace(i){
  const w=currentWorld
  const body=w.places[(i+w.places.length)%w.places.length]
  history.replaceState(null,'',placeLink(w,body.id))
  displayPlace(w,body)
}
function displayPlace(w,body){
  currentPlace=w.places.indexOf(body)
  $('#plate').href=body.photo
  $('#plate img').src=body.photo
  $('#plate img').alt=body.name
  $('#place-name').textContent=body.name+' · '+(body.type==='rocky'?'rocky planet':body.type.replaceAll('-',' '))
  $('#place-info').textContent=body.description
  $('#place-no').textContent=(currentPlace+1)+' / '+w.places.length
  const thumbs=$('#thumbnails')
  Array.from(thumbs.children).forEach((b,i)=>b.setAttribute('aria-pressed',i===currentPlace))
  const btn=thumbs.children[currentPlace]
  thumbs.scrollLeft+=btn.getBoundingClientRect().left-thumbs.getBoundingClientRect().left-(thumbs.clientWidth-btn.clientWidth)/2
}
function showWorld(w,id){
  player.pause()
  currentWorld=w
  const many=w.places.length>1
  const go=(name,step)=>el('button',{class:'icon','aria-label':name,onclick:()=>selectPlace(currentPlace+step)},icon('arrow'))
  $('#world-no').textContent=(book.worlds.indexOf(w)+1)+' / '+book.worlds.length
  $('#image-block').replaceChildren(el('figure',{},
    el('a',{id:'plate',target:'_blank',rel:'noopener'},el('img'),el('span',{},'Full size ↗')),
    el('figcaption',{},el('div',{'aria-live':'polite'},el('b',{id:'place-name'}),el('div',{class:'facts',id:'place-info'})),
      el('div',{class:'steer',hidden:many?null:''},go('Previous destination',-1),el('span',{id:'place-no'}),go('Next destination',1)))))
  $('#thumbnails').hidden=!many
  $('#thumbnails').replaceChildren(...w.places.map((b,i)=>
    el('button',{onclick:()=>selectPlace(i),title:b.name},photo(b.photo,b.name))))
  $('#pilot').replaceChildren(label(w.mode+' · '+count(w.places.length,'destination')),
    el('h2',{id:'world-name'},w.name),para(w.description),
    el('div',{class:'actions'},el('a',{class:'action primary',href:'/play/?worlds='+w.id},'Review & install',icon('arrow')),
      el('a',{href:'/worlds/'+w.file,download:''},'Download world')),
    el('div',{class:'module'},el('h3',{},'First flight'),
      para(w.start+' ('+w.startLevel+' orbit) → '+w.target+' ('+w.level+' orbit)'),
      para('About '+lengthLabel(w.seconds)+' at the reference time','hint'),
      el('div',{class:'downloads'},el('a',{href:filmLink(w)},'Watch preview'),el('a',{href:'#install'},'How to fly'))),
    el('details',{},el('summary',{},'Credits'),para(w.by+' · '+w.license,'hint')))
  if(!log.open)log.showModal()
  displayPlace(w,w.places.find(b=>b.id===id)??w.places.find(b=>b.id===w.cover))
  log.scrollTop=0
}
function leaveWorld(){
  log.close()
  history.replaceState(null,'',returnLocation)
}
log.oncancel=e=>{e.preventDefault();leaveWorld()}
log.onclick=e=>{if(e.target===log)leaveWorld()}
$('#log .close').onclick=leaveWorld
log.onkeydown=e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return
  e.preventDefault()
  selectPlace(currentPlace+(e.key==='ArrowLeft'?-1:1))
}
// Keep one task visible, including on direct links and browser back/forward.
const sections=Array.from(document.querySelectorAll('main > .frame > section'))
function showPage(key){
  const page=sections.find(s=>s.id===key)??$('#prompts')
  if(page.id!=='films')player.pause()
  for(const s of sections)s.hidden=s!==page
  for(const a of document.querySelectorAll('.mast nav a')){
    if(a.hash==='#'+(page.id==='first'?'studies':page.id))a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  if(page.id==='prompts')syncEditor()
  $('.toast').textContent=''
  document.title='Interastra Creator · '+(page.id==='prompts'?'Prompts':page.querySelector('h2').textContent)
  window.scrollTo(0,0)
}
function route(){
  const [type,id,key,slug]=location.hash.slice(1).split('/')
  if(enlarged.open)enlarged.close()
  if(library.open)library.close()
  if(type==='main'&&sections.some(s=>!s.hidden))return
  if(type==='world'&&world(id)){
    if(!sections.some(s=>!s.hidden))showPage('worlds')
    showWorld(world(id),key==='places'?slug:null)
    return
  }
  if(log.open)log.close()
  const dest=({study:'studies',film:'films',install:'setup',kits:'setup',downloads:'setup'})[type]??type
  showPage(dest)
  if(['kits','downloads','install'].includes(type)){
    if(type!=='install')$('#downloads').open=true
    document.getElementById(type).scrollIntoView({block:'start'})
  }
  if(dest==='studies')showStudy(ordered.find(s=>s.id===(id||choice.value))??ordered[0])
  if(dest==='films')showFilm(book.worlds[Number(id)-1]??world(player.dataset.world)??book.worlds[0])
  returnLocation=location.hash||'#prompts'
}
window.addEventListener('hashchange',route)
window.addEventListener('resize',()=>{if(!$('#prompts').hidden)syncEditor()})
$('.mast').addEventListener('click',e=>{
  if(e.target.closest('a[href^="#"]')?.hash===location.hash)window.scrollTo(0,0)
})
route()
